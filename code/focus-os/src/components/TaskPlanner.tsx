import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Check,
  Sparkles,
  Clock,
  Play,
  ChevronDown,
  ChevronUp,
  Loader2,
  FastForward,
  X,
  Calendar,
  Archive,
  MessageSquare,
} from 'lucide-react';
import { TaskItem, ArchiveRetention } from '../types';
import { playMechanicalClick, playQuestComplete, playChiptuneBeep } from '../utils/audio';
import { formatDeadlineDisplay, isTaskArchived } from '../utils/archive';

interface DraftSubtask {
  tempId: string;
  title: string;
  estimatedMinutes: number;
  staminaPoints: 1 | 2 | 3;
}

interface TaskPlannerProps {
  tasks: TaskItem[];
  onToggleTask: (id: string) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onAddSubtask?: (taskId: string, title: string, estimatedMinutes?: number) => void;
  onDeleteSubtask?: (taskId: string, subtaskId: string) => void;
  onAddTask: (
    title: string,
    priority: 'urgent' | 'high' | 'normal' | 'low',
    deadline: string,
    estimatedMinutes: number,
    staminaPoints: 1 | 2 | 3,
    category: 'academic' | 'project' | 'life' | 'wellness',
    initialSubtasks?: { title: string; estimatedMinutes?: number; staminaPoints?: 1 | 2 | 3 }[]
  ) => void;
  onDeleteTask: (id: string) => void;
  onBreakdownTask: (
    taskId: string,
    mode?: 'replace' | 'append',
    userPrompt?: string
  ) => Promise<{ ok: boolean; planSummary?: string }>;
  onStartFocusOnTask: (task: TaskItem) => void;
  onPostponeTask?: (taskId: string) => void;
  onInterruptTask?: (taskId: string, elapsedMinutes?: number, remainingMinutes?: number) => void;
  soundEnabled: boolean;
  isBreakingDownId: string | null;
  availableMinutes?: number;
  archiveRetention?: ArchiveRetention;
  onOpenArchiveSettings?: () => void;
}

function getLocalDateISO(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function computeStaminaFromMinutes(minutes: number): 1 | 2 | 3 {
  if (minutes <= 15) return 1;
  if (minutes <= 40) return 2;
  return 3;
}

export const TaskPlanner: React.FC<TaskPlannerProps> = ({
  tasks,
  onToggleTask,
  onToggleSubtask,
  onAddSubtask,
  onDeleteSubtask,
  onAddTask,
  onDeleteTask,
  onBreakdownTask,
  onStartFocusOnTask,
  onPostponeTask,
  soundEnabled,
  isBreakingDownId,
  availableMinutes = 30,
  archiveRetention = 'week',
  onOpenArchiveSettings,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<'urgent' | 'high' | 'normal' | 'low'>('high');
  const [newDeadlineDate, setNewDeadlineDate] = useState<string>(() => getLocalDateISO(1));
  const [newDeadlineTime, setNewDeadlineTime] = useState<string>('');
  const [newMinutes, setNewMinutes] = useState<number>(30);
  const [newSP, setNewSP] = useState<1 | 2 | 3>(2);
  const [newCategory, setNewCategory] = useState<'academic' | 'project' | 'life' | 'wellness'>('academic');

  // Optional subtasks builder + Ask AI request inside New Task form
  const [draftSubtasks, setDraftSubtasks] = useState<DraftSubtask[]>([]);
  const [draftStepInput, setDraftStepInput] = useState('');
  const [showDraftAskAi, setShowDraftAskAi] = useState(false);
  const [draftAiPrompt, setDraftAiPrompt] = useState('');
  const [draftAiMode, setDraftAiMode] = useState<'append' | 'replace'>('append');
  const [draftPlanSummary, setDraftPlanSummary] = useState<string | null>(null);
  const [isSuggestingDraftSteps, setIsSuggestingDraftSteps] = useState(false);
  const [draftAiError, setDraftAiError] = useState<string | null>(null);

  // Per-task Ask AI Plan composer state
  const [askAiTaskId, setAskAiTaskId] = useState<string | null>(null);
  const [taskAiPrompts, setTaskAiPrompts] = useState<Record<string, string>>({});
  const [taskAiModes, setTaskAiModes] = useState<Record<string, 'append' | 'replace'>>({});
  const [taskPlanSummaries, setTaskPlanSummaries] = useState<Record<string, string>>({});
  const [taskAiErrors, setTaskAiErrors] = useState<Record<string, string>>({});

  const [filter, setFilter] = useState<'active' | 'completed' | 'all'>('active');
  const [expandedTasks, setExpandedTasks] = useState<Record<string, boolean>>({});
  const [showDetailsOnMobile, setShowDetailsOnMobile] = useState<boolean>(false);

  const toggleExpand = (taskId: string) => {
    playMechanicalClick(soundEnabled);
    setExpandedTasks((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const handleDurationChange = (rawMins: number) => {
    const clamped = Math.max(1, Math.min(480, Math.round(rawMins) || 1));
    setNewMinutes(clamped);
    setNewSP(computeStaminaFromMinutes(clamped));
  };

  const handleAddDraftSubtask = () => {
    const clean = draftStepInput.trim();
    if (!clean) return;
    playMechanicalClick(soundEnabled);
    setDraftSubtasks((prev) => [
      ...prev,
      {
        tempId: `draft-sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: clean,
        estimatedMinutes: Math.max(2, Math.min(30, Math.round(newMinutes / Math.max(1, prev.length + 2)))),
        staminaPoints: 1,
      },
    ]);
    setDraftStepInput('');
  };

  const handleRemoveDraftSubtask = (tempId: string) => {
    playMechanicalClick(soundEnabled);
    setDraftSubtasks((prev) => prev.filter((s) => s.tempId !== tempId));
  };

  const handleAskDraftAiPlan = async () => {
    const question = draftAiPrompt.trim();
    if (!question) {
      setDraftAiError('Write what you want to break down or ask AI for a plan first.');
      return;
    }
    setDraftAiError(null);
    setIsSuggestingDraftSteps(true);
    playMechanicalClick(soundEnabled);
    try {
      const existingTitles = draftSubtasks.map((s) => s.title);
      const effectiveMode = existingTitles.length > 0 && draftAiMode === 'append' ? 'append' : 'replace';
      const res = await fetch('/api/breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskTitle: newTitle.trim() || undefined,
          userPrompt: question,
          totalMinutes: newMinutes,
          availableTime: availableMinutes,
          existingSubtasks: existingTitles,
          mode: effectiveMode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.subtasks) && data.subtasks.length > 0) {
        const added: DraftSubtask[] = data.subtasks.map((s: any, idx: number) => ({
          tempId: `draft-ai-${Date.now()}-${idx}`,
          title: String(s.title).trim(),
          estimatedMinutes: Number(s.estimatedMinutes) || 10,
          staminaPoints: (s.staminaPoints || 1) as 1 | 2 | 3,
        }));
        setDraftSubtasks((prev) => (effectiveMode === 'append' ? [...prev, ...added] : added));
        setDraftPlanSummary(typeof data.planSummary === 'string' ? data.planSummary : null);
        setDraftAiPrompt('');
        playChiptuneBeep(784, soundEnabled);
      } else {
        setDraftAiError(data?.error || 'Could not generate a plan right now. Please try again.');
      }
    } catch {
      setDraftAiError('Network error while asking AI for a plan.');
    } finally {
      setIsSuggestingDraftSteps(false);
    }
  };

  const handleSubmitTaskAiQuestion = async (task: TaskItem) => {
    const question = (taskAiPrompts[task.id] || '').trim();
    if (!question) {
      setTaskAiErrors((prev) => ({
        ...prev,
        [task.id]: 'Please write what you want to break down or ask AI for a plan.',
      }));
      return;
    }
    setTaskAiErrors((prev) => ({ ...prev, [task.id]: '' }));
    const mode = task.subtasks.length > 0 ? (taskAiModes[task.id] || 'append') : 'replace';
    const result = await onBreakdownTask(task.id, mode, question);
    if (result.ok) {
      setTaskAiPrompts((prev) => ({ ...prev, [task.id]: '' }));
      if (result.planSummary) {
        setTaskPlanSummaries((prev) => ({ ...prev, [task.id]: result.planSummary! }));
      }
      setAskAiTaskId(null);
      setExpandedTasks((prev) => ({ ...prev, [task.id]: true }));
    }
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    playMechanicalClick(soundEnabled);

    const formattedDeadline = newDeadlineDate
      ? newDeadlineTime
        ? `${newDeadlineDate} ${newDeadlineTime}`
        : newDeadlineDate
      : 'No deadline';

    const pendingTypedStep = draftStepInput.trim();
    const initialSubs = [
      ...draftSubtasks.map((s) => ({
        title: s.title,
        estimatedMinutes: s.estimatedMinutes,
        staminaPoints: s.staminaPoints,
      })),
      ...(pendingTypedStep
        ? [{ title: pendingTypedStep, estimatedMinutes: 10, staminaPoints: 1 as const }]
        : []),
    ];

    onAddTask(
      newTitle.trim(),
      newPriority,
      formattedDeadline,
      newMinutes,
      newSP,
      newCategory,
      initialSubs
    );

    setNewTitle('');
    setNewDeadlineTime('');
    setDraftSubtasks([]);
    setDraftStepInput('');
    setDraftAiPrompt('');
    setDraftPlanSummary(null);
    setShowDraftAskAi(false);
    setDraftAiError(null);
    playChiptuneBeep(659, soundEnabled);
  };

  const nowTs = Date.now();
  const archivedCount = tasks.filter((t) => isTaskArchived(t, archiveRetention, nowTs)).length;

  const filteredTasks = tasks.filter((t) => {
    const archived = isTaskArchived(t, archiveRetention, nowTs);
    if (filter === 'active') return !t.completed;
    if (filter === 'completed') return t.completed && !archived;
    return !t.completed || !archived;
  });

  return (
    <div className="w-full space-y-3 sm:space-y-4">
      {/* Quick Task Capture Form */}
      <div className="bg-[#FAF8F5] border-2 border-[#2D3142] p-3 sm:p-5 pixel-shadow">
        <div className="flex items-center justify-between border-b-2 border-[#2D3142] pb-2 mb-2.5">
          <span className="font-mono text-xs sm:text-sm font-bold uppercase text-[#2D3142]">
            ➕ NEW TASK
          </span>
          <button
            type="button"
            id="planner-toggle-options-btn"
            onClick={() => {
              playMechanicalClick(soundEnabled);
              setShowDetailsOnMobile((prev) => !prev);
            }}
            className="sm:hidden font-mono text-[10px] font-bold text-[#2D3142] px-1.5 py-0.5 bg-[#CADBFB] border border-[#2D3142] rounded-xs"
          >
            {showDetailsOnMobile ? 'LESS ▲' : 'OPTIONS ▾'}
          </button>
        </div>

        <form onSubmit={handleCreateTask} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="planner-new-task-input"
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Finish DBMS assignment or research notes"
              className="flex-1 min-h-[42px] px-3 py-2 bg-[#FAF8F5] border-2 border-[#2D3142] font-sans text-xs sm:text-sm text-[#2D3142] pixel-inset focus:outline-none"
            />
            <button
              type="submit"
              id="planner-add-task-btn"
              className="pixel-btn min-h-[42px] flex items-center justify-center gap-1.5 px-4 py-2 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] pixel-shadow-sm whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Task</span>
            </button>
          </div>

          {/* Details Grid: Priority, Category, Custom Duration, Calendar Deadline & Optional Time */}
          <div className={`${showDetailsOnMobile ? 'space-y-3' : 'hidden sm:block sm:space-y-3'} pt-1`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {/* Priority */}
              <div>
                <label className="block font-mono text-[10px] font-bold text-[#2D3142] mb-1">
                  Priority:
                </label>
                <select
                  id="task-priority-select"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as any)}
                  className="w-full min-h-[38px] px-2 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] pixel-inset-soft"
                >
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="normal">Normal</option>
                  <option value="low">Low</option>
                </select>
              </div>

              {/* Category */}
              <div>
                <label className="block font-mono text-[10px] font-bold text-[#2D3142] mb-1">
                  Category:
                </label>
                <select
                  id="task-category-select"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as any)}
                  className="w-full min-h-[38px] px-2 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] pixel-inset-soft"
                >
                  <option value="academic">Academic</option>
                  <option value="project">Project</option>
                  <option value="life">Life / Admin</option>
                  <option value="wellness">Wellness</option>
                </select>
              </div>

              {/* Calendar Date + Optional Time */}
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-mono text-[10px] font-bold text-[#2D3142] flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    <span>Deadline (Calendar + Optional Time):</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setNewDeadlineDate(getLocalDateISO(0))}
                      className="font-mono text-[9px] font-bold px-1.5 py-0.5 bg-[#F2EFE9] hover:bg-[#CADBFB] border border-[#2D3142]/50 rounded-xs"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewDeadlineDate(getLocalDateISO(1))}
                      className="font-mono text-[9px] font-bold px-1.5 py-0.5 bg-[#F2EFE9] hover:bg-[#CADBFB] border border-[#2D3142]/50 rounded-xs"
                    >
                      Tomorrow
                    </button>
                    {newDeadlineDate && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewDeadlineDate('');
                          setNewDeadlineTime('');
                        }}
                        className="font-mono text-[9px] font-bold px-1.5 py-0.5 bg-[#FAF8F5] hover:bg-[#ffdad6] border border-[#2D3142]/40 rounded-xs text-[#BA1A1A]"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    id="task-deadline-date"
                    type="date"
                    value={newDeadlineDate}
                    onChange={(e) => setNewDeadlineDate(e.target.value)}
                    aria-label="Deadline date"
                    className="w-full min-h-[38px] px-2 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-mono text-xs text-[#2D3142] pixel-inset-soft"
                  />
                  <input
                    id="task-deadline-time"
                    type="time"
                    value={newDeadlineTime}
                    onChange={(e) => setNewDeadlineTime(e.target.value)}
                    disabled={!newDeadlineDate}
                    aria-label="Optional deadline time"
                    title="Optional time"
                    className="w-full min-h-[38px] px-2 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-mono text-xs text-[#2D3142] pixel-inset-soft disabled:opacity-50"
                  />
                </div>
              </div>
            </div>

            {/* Custom Duration Row */}
            <div className="bg-[#F2EFE9] border border-[#2D3142]/40 p-2.5 rounded-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[10px] font-bold text-[#2D3142] mr-1">
                  Duration:
                </span>
                {[10, 20, 30, 45, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      playMechanicalClick(soundEnabled);
                      handleDurationChange(mins);
                    }}
                    className={`pixel-btn px-2 py-1 border border-[#2D3142] font-mono text-[10px] font-bold rounded-xs ${
                      newMinutes === mins
                        ? 'bg-[#7FB685] text-[#2D3142]'
                        : 'bg-[#FAF8F5] text-[#2D3142]/75 hover:bg-[#CADBFB]'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="task-custom-duration-input" className="font-mono text-[10px] font-bold text-[#2D3142]">
                  Custom:
                </label>
                <input
                  id="task-custom-duration-input"
                  type="number"
                  min={1}
                  max={480}
                  value={newMinutes}
                  onChange={(e) => handleDurationChange(Number(e.target.value))}
                  className="w-20 min-h-[34px] px-2 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-mono text-xs font-bold text-center text-[#2D3142] pixel-inset-soft"
                />
                <span className="font-mono text-[10px] font-bold text-[#2D3142]/80">
                  mins ({newSP} SP)
                </span>
              </div>
            </div>

            {/* Manual Subtasks + Ask AI Plan Request */}
            <div className="bg-[#F2EFE9] border border-[#2D3142]/40 p-2.5 rounded-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold text-[#2D3142]">
                  Steps / Plan ({draftSubtasks.length} added • Optional):
                </span>
                <button
                  type="button"
                  id="draft-ai-subtasks-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setShowDraftAskAi((prev) => !prev);
                    setDraftAiError(null);
                  }}
                  className={`pixel-btn px-2.5 py-1 border border-[#2D3142] font-mono text-[10px] font-bold text-[#2D3142] rounded-xs flex items-center gap-1 ${
                    showDraftAskAi ? 'bg-[#CADBFB]' : 'bg-[#FAF8F5] hover:bg-[#CADBFB]'
                  }`}
                >
                  <MessageSquare className="w-3 h-3 text-[#35693F]" />
                  <span>{showDraftAskAi ? 'Close AI Planner' : 'Ask AI to Plan'}</span>
                </button>
              </div>

              {showDraftAskAi && (
                <div className="bg-[#FAF8F5] border-2 border-[#2D3142] p-2.5 rounded-xs space-y-2">
                  <label htmlFor="draft-ai-question-input" className="block font-mono text-[10px] font-bold text-[#2D3142]">
                    What would you like AI to break down or plan?
                  </label>
                  <textarea
                    id="draft-ai-question-input"
                    rows={2}
                    value={draftAiPrompt}
                    onChange={(e) => {
                      setDraftAiPrompt(e.target.value);
                      if (draftAiError) setDraftAiError(null);
                    }}
                    placeholder="e.g. 'Break down B+ Tree split logic and SQL practice into 15-minute steps' or 'Make a low-stress starter plan for this'"
                    className="w-full px-2.5 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-sans text-xs text-[#2D3142] pixel-inset-soft focus:outline-none rounded-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {draftSubtasks.length > 0 ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDraftAiMode('append')}
                          className={`px-2 py-0.5 border border-[#2D3142] font-mono text-[10px] font-bold rounded-xs ${
                            draftAiMode === 'append' ? 'bg-[#7FB685] text-[#2D3142]' : 'bg-[#F2EFE9] text-[#2D3142]/70'
                          }`}
                        >
                          Add to steps
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftAiMode('replace')}
                          className={`px-2 py-0.5 border border-[#2D3142] font-mono text-[10px] font-bold rounded-xs ${
                            draftAiMode === 'replace' ? 'bg-[#CADBFB] text-[#2D3142]' : 'bg-[#F2EFE9] text-[#2D3142]/70'
                          }`}
                        >
                          Replace steps
                        </button>
                      </div>
                    ) : (
                      <span className="font-sans text-[10px] text-[#2D3142]/65">
                        AI will tailor steps directly to your question.
                      </span>
                    )}

                    <button
                      type="button"
                      id="draft-ai-submit-btn"
                      onClick={handleAskDraftAiPlan}
                      disabled={isSuggestingDraftSteps}
                      className="pixel-btn min-h-[32px] px-3 py-1 bg-[#7FB685] hover:bg-[#A3CFAB] border border-[#2D3142] font-mono text-[10px] font-bold text-[#2D3142] rounded-xs flex items-center gap-1.5 ml-auto"
                    >
                      {isSuggestingDraftSteps ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>{isSuggestingDraftSteps ? 'Planning...' : 'Generate Plan'}</span>
                    </button>
                  </div>
                </div>
              )}

              {draftAiError && (
                <p className="font-sans text-[11px] text-[#BA1A1A] bg-[#FFF1F0] border border-[#BA1A1A] px-2 py-1 rounded-xs">
                  {draftAiError}
                </p>
              )}

              {draftPlanSummary && (
                <div className="px-2.5 py-1.5 bg-[#EBF3EC] border border-[#35693F]/50 rounded-xs font-sans text-[11px] text-[#2D3142]">
                  <strong className="font-mono text-[10px] text-[#35693F]">AI Plan:</strong> {draftPlanSummary}
                </div>
              )}

              {draftSubtasks.length > 0 && (
                <div className="space-y-1">
                  {draftSubtasks.map((sub, idx) => (
                    <div
                      key={sub.tempId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#FAF8F5] border border-[#2D3142]/50 rounded-xs text-xs"
                    >
                      <span className="font-sans text-[#2D3142] truncate">
                        {idx + 1}. {sub.title}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[10px] text-[#2D3142]/65">
                          ~{sub.estimatedMinutes}m
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftSubtask(sub.tempId)}
                          aria-label="Remove draft subtask"
                          className="p-0.5 text-[#2D3142]/50 hover:text-[#BA1A1A]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  id="draft-subtask-input"
                  type="text"
                  value={draftStepInput}
                  onChange={(e) => setDraftStepInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddDraftSubtask();
                    }
                  }}
                  placeholder="+ Add a step manually (press + Add Step)"
                  className="flex-1 min-h-[34px] px-2.5 py-1 bg-[#FAF8F5] border border-[#2D3142] font-mono text-xs text-[#2D3142] placeholder-[#2D3142]/45 rounded-xs"
                />
                <button
                  type="button"
                  id="draft-add-subtask-btn"
                  onClick={handleAddDraftSubtask}
                  className="pixel-btn min-h-[34px] px-2.5 py-1 bg-[#CADBFB] hover:bg-[#B4C5E4] border border-[#2D3142] font-mono text-[11px] font-bold text-[#2D3142] rounded-xs shrink-0"
                >
                  + Add Step
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>

      {/* Task List Matrix */}
      <div className="bg-[#FAF8F5] border-2 border-[#2D3142] p-4 sm:p-5 pixel-shadow">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#2D3142] pb-3 mb-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs sm:text-sm font-bold text-[#2D3142]">
              Your Tasks ({filteredTasks.length})
            </span>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 select-none">
            {(['active', 'completed', 'all'] as const).map((f) => (
              <button
                key={f}
                id={`task-filter-pill-${f}`}
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  setFilter(f);
                }}
                className={`pixel-btn min-h-[32px] px-3 py-1 border-2 border-[#2D3142] font-mono text-[11px] font-bold capitalize rounded-xs ${
                  filter === f
                    ? 'bg-[#7FB685] text-[#2D3142] pixel-shadow-sm'
                    : 'bg-[#F2EFE9] text-[#2D3142]/70'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Auto-archive notice banner */}
        {(filter === 'completed' || archivedCount > 0) && (
          <div className="mb-3 px-3 py-2 bg-[#F2EFE9] border border-[#2D3142]/40 rounded-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-sans text-[11px] text-[#2D3142]/80">
              Completed tasks auto-archive after{' '}
              <strong className="font-mono">
                1 {archiveRetention === 'month' ? 'month' : 'week'}
              </strong>{' '}
              ({archivedCount} archived).
            </span>
            {onOpenArchiveSettings && (
              <button
                type="button"
                id="planner-open-archive-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  onOpenArchiveSettings();
                }}
                className="pixel-btn px-2.5 py-1 bg-[#FAF8F5] hover:bg-[#CADBFB] border border-[#2D3142] font-mono text-[10px] font-bold text-[#2D3142] rounded-xs flex items-center gap-1"
              >
                <Archive className="w-3 h-3" />
                <span>Open Archive</span>
              </button>
            )}
          </div>
        )}

        {/* Task Items */}
        {filteredTasks.length === 0 ? (
          <div className="p-8 text-center bg-[#F2EFE9] border-2 border-dashed border-[#2D3142]">
            <p className="font-mono text-xs font-bold text-[#2D3142]">
              {filter === 'completed'
                ? 'NO RECENTLY COMPLETED TASKS HERE.'
                : 'NO TASKS MATCH THIS FILTER.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTasks.map((task) => {
              const isExpanded = expandedTasks[task.id] ?? task.subtasks.length > 0;
              const isDecomposing = isBreakingDownId === task.id;
              const completedSubtasks = task.subtasks.filter((s) => s.completed).length;

              return (
                <div
                  key={task.id}
                  className={`border-2 border-[#2D3142] transition-colors ${
                    task.completed
                      ? 'bg-[#E4DFD5]/60 opacity-80'
                      : 'bg-[#F2EFE9] pixel-shadow-sm hover:bg-[#FAF8FF]'
                  }`}
                >
                  {/* Task Card Header Row */}
                  <div className="p-3 sm:p-4">
                    <div className="flex items-start gap-2.5">
                      {/* Checkbox */}
                      <button
                        id={`task-check-${task.id}`}
                        onClick={() => {
                          if (!task.completed) {
                            playQuestComplete(soundEnabled);
                          } else {
                            playMechanicalClick(soundEnabled);
                          }
                          onToggleTask(task.id);
                        }}
                        className="pixel-btn w-5 h-5 sm:w-6 sm:h-6 mt-0.5 border-2 border-[#2D3142] bg-[#FAF8F5] rounded-xs flex items-center justify-center shrink-0 pixel-shadow-sm"
                      >
                        {task.completed && <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#35693F] stroke-[3]" />}
                      </button>

                      <div className="flex-1 min-w-0">
                        <h3
                          className={`font-mono text-sm sm:text-base font-bold text-[#2D3142] leading-snug break-words ${
                            task.completed ? 'line-through text-[#2D3142]/60' : ''
                          }`}
                        >
                          {task.title}
                        </h3>

                        {/* Clean Metadata Row */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-sans text-[#2D3142]/80 mt-1.5">
                          <span
                            className={`font-mono text-[9px] font-bold px-1.5 py-0.2 border border-[#2D3142] uppercase rounded-2xs ${
                              task.priority === 'urgent'
                                ? 'bg-[#ffdad6] text-[#93000a]'
                                : task.priority === 'high'
                                ? 'bg-[#F4A261] text-[#2D3142]'
                                : 'bg-[#CADBFB] text-[#2D3142]'
                            }`}
                          >
                            {task.priority}
                          </span>

                          <span className="text-[#2D3142]/40" aria-hidden="true">·</span>
                          <span className="capitalize font-mono text-[10px] text-[#2D3142]/90">{task.category}</span>

                          <span className="text-[#2D3142]/40" aria-hidden="true">·</span>
                          <span className="font-mono text-[10px] text-[#2D3142]/80 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[#2D3142]/60 shrink-0" />
                            <span>{formatDeadlineDisplay(task.deadline)}</span>
                          </span>

                          <span className="text-[#2D3142]/40" aria-hidden="true">·</span>
                          <span className="font-mono text-[10px] text-[#2D3142]/80">
                            {task.remainingMinutes !== undefined
                              ? `~${task.remainingMinutes}m left (${task.estimatedMinutes}m est${
                                  task.actualMinutesSpent && task.actualMinutesSpent > 0
                                    ? ` · ${task.actualMinutesSpent}m done`
                                    : ''
                                })`
                              : task.actualMinutesSpent && task.actualMinutesSpent > 0
                              ? `~${task.estimatedMinutes}m (${task.actualMinutesSpent}m done)`
                              : `~${task.estimatedMinutes}m`}
                          </span>

                          <span className="text-[#2D3142]/40" aria-hidden="true">·</span>
                          <span className="font-mono text-[10px] text-[#2D3142]/80">+{task.staminaPoints} SP</span>

                          {task.status === 'interrupted' && (
                            <>
                              <span className="text-[#2D3142]/40" aria-hidden="true">·</span>
                              <span className="font-mono text-[9px] font-bold px-1.5 py-0.2 bg-[#F8C390] text-[#8E4E14] border border-[#2D3142] rounded-2xs">
                                ⏸ Interrupted
                              </span>
                            </>
                          )}

                          {task.postponeCount && task.postponeCount > 0 ? (
                            <>
                              <span className="text-[#2D3142]/40" aria-hidden="true">·</span>
                              <span className="font-mono text-[9px] font-bold px-1.5 py-0.2 bg-[#E4DFD5] text-[#2D3142]/80 border border-[#2D3142] rounded-2xs">
                                ⏭ Postponed ({task.postponeCount}x)
                              </span>
                            </>
                          ) : null}
                        </div>

                        {task.notes && (
                          <p className="font-sans text-xs text-[#2D3142]/85 mt-2 bg-[#FAF8F5] border border-[#2D3142]/20 p-2 rounded-xs leading-relaxed break-words">
                            {task.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Dedicated Actions Row */}
                    <div className="mt-3 pt-2.5 border-t border-[#2D3142]/15 flex flex-col xs:flex-row xs:items-center justify-between gap-2 select-none">
                      <div className="flex items-center justify-between xs:justify-start gap-1.5 sm:gap-2 w-full xs:w-auto">
                        <button
                          id={`expand-subtasks-${task.id}`}
                          onClick={() => toggleExpand(task.id)}
                          className={`pixel-btn min-h-[36px] flex items-center gap-1 px-2 sm:px-2.5 py-1 sm:py-1.5 border rounded-xs font-mono text-[11px] sm:text-xs font-bold ${
                            task.subtasks.length > 0
                              ? 'bg-[#FAF8F5] hover:bg-[#F2EFE9] border-[#2D3142] text-[#2D3142]'
                              : 'bg-[#FAF8F5]/80 hover:bg-[#F2EFE9] border-[#2D3142]/40 text-[#2D3142]/70'
                          }`}
                          title="Toggle subtasks checklist"
                        >
                          <span>
                            {task.subtasks.length > 0
                              ? `${completedSubtasks}/${task.subtasks.length} Steps`
                              : '+ Steps'}
                          </span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>

                        {onPostponeTask && !task.completed && (
                          <button
                            id={`postpone-task-${task.id}`}
                            onClick={() => {
                              playMechanicalClick(soundEnabled);
                              onPostponeTask(task.id);
                            }}
                            title="Postpone this task (deprioritizes in adaptive schedule)"
                            className="pixel-btn min-h-[36px] px-2 py-1 bg-[#FAF8F5] hover:bg-[#F8C390] text-[#2D3142] rounded-xs border border-[#2D3142]/40 font-mono text-[11px] font-bold flex items-center gap-1"
                          >
                            <FastForward className="w-3.5 h-3.5 text-[#E07A5F]" />
                            <span className="hidden sm:inline">Postpone</span>
                          </button>
                        )}

                        <button
                          id={`delete-task-${task.id}`}
                          onClick={() => {
                            playMechanicalClick(soundEnabled);
                            onDeleteTask(task.id);
                          }}
                          title="Delete task"
                          className="pixel-btn min-h-[36px] min-w-[36px] flex items-center justify-center p-1.5 text-[#2D3142]/60 hover:text-[#BA1A1A] hover:bg-[#FAF8F5] rounded-xs border border-transparent hover:border-[#2D3142] ml-auto xs:ml-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Right: Ask AI Plan & Focus Actions */}
                      <div className="flex items-center gap-1.5 w-full xs:w-auto justify-end">
                        {!task.completed && (
                          <button
                            id={`breakdown-task-${task.id}`}
                            type="button"
                            onClick={() => {
                              playMechanicalClick(soundEnabled);
                              const opening = askAiTaskId !== task.id;
                              setAskAiTaskId(opening ? task.id : null);
                              if (opening) {
                                setExpandedTasks((prev) => ({ ...prev, [task.id]: true }));
                                setTaskAiErrors((prev) => ({ ...prev, [task.id]: '' }));
                              }
                            }}
                            disabled={isDecomposing}
                            title="Ask AI what to break down or make a custom plan"
                            className={`pixel-btn flex-1 xs:flex-initial justify-center min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 py-1.5 border border-[#2D3142] rounded-xs font-mono text-[11px] sm:text-xs font-bold text-[#2D3142] flex items-center gap-1.5 whitespace-nowrap ${
                              askAiTaskId === task.id ? 'bg-[#CADBFB]' : 'bg-[#FAF8F5] hover:bg-[#CADBFB]'
                            }`}
                          >
                            {isDecomposing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7FB685]" />
                            ) : (
                              <MessageSquare className="w-3.5 h-3.5 text-[#35693F]" />
                            )}
                            <span>Ask AI Plan</span>
                          </button>
                        )}

                        {!task.completed && (
                          <button
                            id={`start-focus-task-${task.id}`}
                            onClick={() => {
                              playMechanicalClick(soundEnabled);
                              onStartFocusOnTask(task);
                            }}
                            title="Start Focus Quest on this task"
                            className="pixel-btn flex-1 xs:flex-initial justify-center min-h-[36px] sm:min-h-[38px] px-3 sm:px-3.5 py-1.5 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] rounded-xs font-mono text-[11px] sm:text-xs font-bold text-[#2D3142] flex items-center gap-1.5 pixel-shadow-sm whitespace-nowrap"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Quest</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Subtasks Accordion & Ask AI Plan Panel */}
                  {(isExpanded || askAiTaskId === task.id) && (
                    <div className="border-t-2 border-[#2D3142] bg-[#FAF8F5] p-3 space-y-2.5">
                      {/* Inline Ask AI Plan Request Box */}
                      {askAiTaskId === task.id && !task.completed && (
                        <div className="bg-[#F2EFE9] border-2 border-[#2D3142] p-3 rounded-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold text-[#2D3142] flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#F4A261]" />
                              <span>Ask AI to Plan or Break Down Steps</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setAskAiTaskId(null)}
                              className="p-0.5 text-[#2D3142]/60 hover:text-[#2D3142]"
                              aria-label="Close AI prompt"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <textarea
                            id={`task-ai-question-${task.id}`}
                            rows={2}
                            value={taskAiPrompts[task.id] || ''}
                            onChange={(e) => {
                              setTaskAiPrompts((prev) => ({ ...prev, [task.id]: e.target.value }));
                              if (taskAiErrors[task.id]) {
                                setTaskAiErrors((prev) => ({ ...prev, [task.id]: '' }));
                              }
                            }}
                            placeholder="Write your question or request (e.g. 'Focus only on the hardest derivation first', 'Make a 20m study plan', 'Add 2 review checks at the end')..."
                            className="w-full px-2.5 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-sans text-xs text-[#2D3142] pixel-inset-soft focus:outline-none rounded-xs"
                          />

                          {taskAiErrors[task.id] && (
                            <p className="font-sans text-[11px] text-[#BA1A1A]">
                              {taskAiErrors[task.id]}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {task.subtasks.length > 0 ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTaskAiModes((prev) => ({ ...prev, [task.id]: 'append' }))
                                  }
                                  className={`px-2 py-0.5 border border-[#2D3142] font-mono text-[10px] font-bold rounded-xs ${
                                    (taskAiModes[task.id] || 'append') === 'append'
                                      ? 'bg-[#7FB685] text-[#2D3142]'
                                      : 'bg-[#FAF8F5] text-[#2D3142]/70'
                                  }`}
                                >
                                  Add to Steps
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTaskAiModes((prev) => ({ ...prev, [task.id]: 'replace' }))
                                  }
                                  className={`px-2 py-0.5 border border-[#2D3142] font-mono text-[10px] font-bold rounded-xs ${
                                    taskAiModes[task.id] === 'replace'
                                      ? 'bg-[#CADBFB] text-[#2D3142]'
                                      : 'bg-[#FAF8F5] text-[#2D3142]/70'
                                  }`}
                                >
                                  Replace Steps
                                </button>
                              </div>
                            ) : (
                              <span className="font-sans text-[10px] text-[#2D3142]/70">
                                AI builds steps tailored to your question.
                              </span>
                            )}

                            <button
                              type="button"
                              id={`submit-task-ai-${task.id}`}
                              onClick={() => handleSubmitTaskAiQuestion(task)}
                              disabled={isDecomposing}
                              className="pixel-btn min-h-[34px] px-3 py-1 bg-[#7FB685] hover:bg-[#A3CFAB] border border-[#2D3142] font-mono text-[11px] font-bold text-[#2D3142] rounded-xs flex items-center gap-1.5 ml-auto"
                            >
                              {isDecomposing ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5" />
                              )}
                              <span>{isDecomposing ? 'Planning...' : 'Create Plan'}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {taskPlanSummaries[task.id] && (
                        <div className="px-2.5 py-1.5 bg-[#EBF3EC] border border-[#35693F]/50 rounded-xs font-sans text-[11px] text-[#2D3142]">
                          <strong className="font-mono text-[10px] text-[#35693F]">AI Plan:</strong>{' '}
                          {taskPlanSummaries[task.id]}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] font-bold text-[#2D3142]/80 mb-1">
                        <span>
                          Actionable Steps ({completedSubtasks}/{task.subtasks.length} done):
                        </span>
                        <span className="text-[10px] text-[#2D3142]/60 font-sans">Tap row to check</span>
                      </div>

                      {task.subtasks.length > 0 && (
                        <div className="w-full bg-[#E4DFD5] h-1.5 rounded-full overflow-hidden border border-[#2D3142]/30 mb-2">
                          <div
                            className="bg-[#7FB685] h-full transition-all duration-300"
                            style={{
                              width: `${Math.round((completedSubtasks / task.subtasks.length) * 100)}%`,
                            }}
                          />
                        </div>
                      )}

                      {task.subtasks.map((sub) => (
                        <div
                          key={sub.id}
                          id={`subtask-row-${sub.id}`}
                          onClick={() => {
                            if (!sub.completed) playQuestComplete(soundEnabled);
                            else playMechanicalClick(soundEnabled);
                            onToggleSubtask(task.id, sub.id);
                          }}
                          className={`cursor-pointer min-h-[44px] flex items-center justify-between gap-2.5 p-2.5 border border-[#2D3142] rounded-xs transition-colors select-none ${
                            sub.completed ? 'bg-[#E4DFD5]/50 text-[#2D3142]/60' : 'bg-[#FAF8F5] hover:bg-[#CADBFB]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 flex-1 min-w-0">
                            <button
                              type="button"
                              id={`subtask-check-${sub.id}`}
                              role="checkbox"
                              aria-checked={sub.completed}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!sub.completed) playQuestComplete(soundEnabled);
                                else playMechanicalClick(soundEnabled);
                                onToggleSubtask(task.id, sub.id);
                              }}
                              className={`w-5 h-5 rounded-xs border-2 border-[#2D3142] flex items-center justify-center shrink-0 transition-colors ${
                                sub.completed ? 'bg-[#7FB685] text-[#2D3142]' : 'bg-[#FAF8F5] hover:bg-[#F2EFE9]'
                              }`}
                            >
                              {sub.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </button>
                            <span
                              className={`font-sans text-xs text-[#2D3142] leading-snug break-words ${
                                sub.completed ? 'line-through text-[#2D3142]/60' : 'font-medium'
                              }`}
                            >
                              {sub.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[10px] text-[#2D3142]/70">
                              ~{sub.estimatedMinutes}m · {sub.staminaPoints} SP
                            </span>
                            {onDeleteSubtask && (
                              <button
                                type="button"
                                title="Delete step"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  playMechanicalClick(soundEnabled);
                                  onDeleteSubtask(task.id, sub.id);
                                }}
                                className="p-1 text-[#2D3142]/40 hover:text-[#BA1A1A] hover:bg-[#FAF8F5] rounded-xs"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}

                      {/* Inline Manual Add Step Form */}
                      {onAddSubtask && !task.completed && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const form = e.currentTarget;
                            const input = form.elements.namedItem(`new-step-${task.id}`) as HTMLInputElement;
                            if (input && input.value.trim()) {
                              playMechanicalClick(soundEnabled);
                              onAddSubtask(task.id, input.value.trim());
                              input.value = '';
                            }
                          }}
                          className="flex items-center gap-1.5 pt-1.5"
                        >
                          <input
                            type="text"
                            name={`new-step-${task.id}`}
                            placeholder="+ Add step (e.g. read intro, write outline)..."
                            className="flex-1 min-h-[36px] px-2.5 py-1 bg-[#FAF8F5] border border-[#2D3142] font-mono text-xs text-[#2D3142] placeholder-[#2D3142]/40 rounded-xs pixel-inset-soft"
                          />
                          <button
                            type="submit"
                            className="pixel-btn min-h-[36px] px-3 py-1 bg-[#7FB685] hover:bg-[#A3CFAB] border border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] rounded-xs shrink-0"
                          >
                            + Add Step
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
