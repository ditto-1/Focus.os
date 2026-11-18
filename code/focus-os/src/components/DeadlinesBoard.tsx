import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  List as ListIcon,
  Plus,
  Check,
  Trash2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Briefcase,
  Play,
  Clock,
  X,
} from 'lucide-react';
import { MilestoneDeadline, MilestoneKind, TaskItem } from '../types';
import { playMechanicalClick, playQuestComplete } from '../utils/audio';
import { formatDeadlineDisplay } from '../utils/archive';
import {
  MILESTONE_KIND_META,
  extractWorkDeadlines,
  formatLocalDateKey,
  formatTime24ToDisplay,
  getCountdownBadge,
  getMilestoneTimestamp,
} from '../utils/deadlines';

interface DeadlinesBoardProps {
  tasks: TaskItem[];
  milestones: MilestoneDeadline[];
  onAddMilestone: (params: {
    title: string;
    kind: MilestoneKind;
    date: string;
    time?: string;
    courseOrNote?: string;
  }) => void;
  onToggleMilestone: (id: string) => void;
  onDeleteMilestone: (id: string) => void;
  onStartFocusOnTask: (task: TaskItem) => void;
  soundEnabled: boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DeadlinesBoard: React.FC<DeadlinesBoardProps> = ({
  tasks,
  milestones,
  onAddMilestone,
  onToggleMilestone,
  onDeleteMilestone,
  onStartFocusOnTask,
  soundEnabled,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'milestones' | 'work'>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add Milestone form state
  const [newTitle, setNewTitle] = useState('');
  const [newKind, setNewKind] = useState<MilestoneKind>('exam');
  const [newDate, setNewDate] = useState(() => formatLocalDateKey(new Date()));
  const [newTime, setNewTime] = useState('');
  const [newCourse, setNewCourse] = useState('');

  // Calendar state
  const today = new Date();
  const todayKey = formatLocalDateKey(today);
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);

  // Sort active & completed milestones chronologically
  const sortedMilestones = useMemo(() => {
    return [...milestones].sort((a, b) => {
      if (Boolean(a.completed) !== Boolean(b.completed)) {
        return a.completed ? 1 : -1;
      }
      return getMilestoneTimestamp(a) - getMilestoneTimestamp(b);
    });
  }, [milestones]);

  const activeMilestonesCount = useMemo(
    () => milestones.filter((m) => !m.completed).length,
    [milestones]
  );

  // Work deadlines from active tasks
  const workDeadlines = useMemo(() => extractWorkDeadlines(tasks), [tasks]);

  // Group events by YYYY-MM-DD for Calendar view
  const eventsByDate = useMemo(() => {
    const map: Record<
      string,
      {
        milestones: MilestoneDeadline[];
        work: ReturnType<typeof extractWorkDeadlines>;
      }
    > = {};

    const ensure = (key: string) => {
      if (!map[key]) map[key] = { milestones: [], work: [] };
      return map[key];
    };

    for (const ms of sortedMilestones) {
      if (ms.date) {
        ensure(ms.date).milestones.push(ms);
      }
    }

    for (const w of workDeadlines) {
      if (w.dateKey) {
        ensure(w.dateKey).work.push(w);
      }
    }

    return map;
  }, [sortedMilestones, workDeadlines]);

  // Build calendar cells
  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: { dateKey: string | null; dayNum: number | null }[] = [];

    for (let i = 0; i < firstDayOfMonth; i++) {
      cells.push({ dateKey: null, dayNum: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ dateKey: key, dayNum: day });
    }
    return cells;
  }, [calYear, calMonth]);

  const monthHeaderLabel = new Date(calYear, calMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const selectedDayEvents = eventsByDate[selectedDateKey] || { milestones: [], work: [] };

  const selectedDateDisplay = useMemo(() => {
    const [y, m, d] = selectedDateKey.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }, [selectedDateKey]);

  const handleSubmitNewMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDate) return;
    playMechanicalClick(soundEnabled);
    onAddMilestone({
      title: newTitle.trim(),
      kind: newKind,
      date: newDate,
      time: newTime || undefined,
      courseOrNote: newCourse.trim() || undefined,
    });
    setNewTitle('');
    setNewTime('');
    setNewCourse('');
    setShowAddForm(false);
  };

  const shiftMonth = (delta: number) => {
    playMechanicalClick(soundEnabled);
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const renderBadgeTone = (tone: 'overdue' | 'today' | 'soon' | 'upcoming' | 'none') => {
    if (tone === 'overdue') return 'bg-[#ffdad6] text-[#93000a] border-[#93000a]';
    if (tone === 'today') return 'bg-[#F4A261] text-[#2D3142] border-[#2D3142]';
    if (tone === 'soon') return 'bg-[#F8C390] text-[#2D3142] border-[#2D3142]';
    if (tone === 'upcoming') return 'bg-[#EBF3EC] text-[#35693F] border-[#35693F]/50';
    return 'bg-[#F2EFE9] text-[#2D3142]/70 border-[#2D3142]/30';
  };

  return (
    <div id="deadlines-board" className="bg-[#FAF8F5] border-2 border-[#2D3142] p-3.5 sm:p-5 pixel-shadow space-y-3">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b-2 border-[#2D3142] pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <CalendarIcon className="w-4 h-4 text-[#E07A5F]" />
            <span className="font-mono text-xs sm:text-sm font-bold text-[#2D3142]">
              Deadlines Radar
            </span>
          </div>
          <span className="font-mono text-[10px] font-bold px-2 py-0.5 bg-[#ffdad6] border border-[#2D3142] text-[#93000a] rounded-xs">
            🎓 {activeMilestonesCount} Exams/Evals
          </span>
          <span className="font-mono text-[10px] font-bold px-2 py-0.5 bg-[#CADBFB] border border-[#2D3142] text-[#2D3142] rounded-xs">
            🛠️ {workDeadlines.length} Work Due
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* List vs Calendar Switcher */}
          <div className="flex items-center bg-[#F2EFE9] border-2 border-[#2D3142] p-0.5 rounded-xs">
            <button
              type="button"
              id="deadlines-view-list-btn"
              onClick={() => {
                playMechanicalClick(soundEnabled);
                setViewMode('list');
              }}
              className={`px-2.5 py-1 font-mono text-[10px] font-bold rounded-xs flex items-center gap-1 transition-colors ${
                viewMode === 'list' ? 'bg-[#7FB685] text-[#2D3142]' : 'text-[#2D3142]/70 hover:text-[#2D3142]'
              }`}
            >
              <ListIcon className="w-3 h-3" />
              <span>List</span>
            </button>
            <button
              type="button"
              id="deadlines-view-calendar-btn"
              onClick={() => {
                playMechanicalClick(soundEnabled);
                setViewMode('calendar');
              }}
              className={`px-2.5 py-1 font-mono text-[10px] font-bold rounded-xs flex items-center gap-1 transition-colors ${
                viewMode === 'calendar' ? 'bg-[#7FB685] text-[#2D3142]' : 'text-[#2D3142]/70 hover:text-[#2D3142]'
              }`}
            >
              <CalendarIcon className="w-3 h-3" />
              <span>Calendar</span>
            </button>
          </div>

          <button
            type="button"
            id="deadlines-add-milestone-toggle-btn"
            onClick={() => {
              playMechanicalClick(soundEnabled);
              setShowAddForm((prev) => !prev);
            }}
            className="pixel-btn px-2.5 py-1.5 bg-[#F8C390] hover:bg-[#F4A261] border-2 border-[#2D3142] font-mono text-[10px] font-bold text-[#2D3142] rounded-xs flex items-center gap-1"
          >
            {showAddForm ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
            <span>{showAddForm ? 'Close' : '+ Exam / Quiz / Eval'}</span>
          </button>
        </div>
      </div>

      {/* Add Exam / Lab Eval / Quiz Form */}
      {showAddForm && (
        <form
          onSubmit={handleSubmitNewMilestone}
          className="bg-[#FFF7ED] border-2 border-[#2D3142] p-3 rounded-xs space-y-2.5"
        >
          <div className="font-mono text-[11px] font-bold text-[#2D3142] flex items-center gap-1.5">
            <GraduationCap className="w-4 h-4 text-[#93000a]" />
            <span>Add Fixed Deadline (Exam, Lab Eval, Quiz, or Demo)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="sm:col-span-2">
              <label className="block font-mono text-[10px] font-bold text-[#2D3142] mb-1">
                Event Title:
              </label>
              <input
                id="milestone-title-input"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. DBMS Midterm Exam or OS Lab Eval #2"
                className="w-full min-h-[36px] px-2.5 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-sans text-xs text-[#2D3142]"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] font-bold text-[#2D3142] mb-1">
                Type:
              </label>
              <select
                id="milestone-kind-select"
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as MilestoneKind)}
                className="w-full min-h-[36px] px-2 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142]"
              >
                <option value="exam">Exam</option>
                <option value="lab_eval">Lab Eval</option>
                <option value="quiz">Quiz</option>
                <option value="submission">Submission / Demo</option>
                <option value="other">Other Event</option>
              </select>
            </div>

            <div>
              <label className="block font-mono text-[10px] font-bold text-[#2D3142] mb-1">
                Course / Room (Optional):
              </label>
              <input
                id="milestone-course-input"
                type="text"
                value={newCourse}
                onChange={(e) => setNewCourse(e.target.value)}
                placeholder="e.g. CS301 • Hall B"
                className="w-full min-h-[36px] px-2.5 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-sans text-xs text-[#2D3142]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
            <div>
              <label className="block font-mono text-[10px] font-bold text-[#2D3142] mb-1">
                Date:
              </label>
              <input
                id="milestone-date-input"
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full min-h-[36px] px-2 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-mono text-xs text-[#2D3142]"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] font-bold text-[#2D3142] mb-1">
                Time (Optional):
              </label>
              <input
                id="milestone-time-input"
                type="time"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="w-full min-h-[36px] px-2 py-1 bg-[#FAF8F5] border-2 border-[#2D3142] font-mono text-xs text-[#2D3142]"
              />
            </div>
            <button
              type="submit"
              id="milestone-save-btn"
              className="pixel-btn min-h-[38px] px-4 py-1.5 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] rounded-xs"
            >
              Save Deadline
            </button>
          </div>
        </form>
      )}

      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: 'All Deadlines' },
            { id: 'milestones' as const, label: '🎓 Exams / Lab Evals / Quizzes' },
            { id: 'work' as const, label: '🛠️ Completing Work Deadlines' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              id={`deadlines-filter-${tab.id}`}
              onClick={() => {
                playMechanicalClick(soundEnabled);
                setCategoryFilter(tab.id);
              }}
              className={`pixel-btn px-2.5 py-1 border border-[#2D3142] font-mono text-[10px] font-bold rounded-xs ${
                categoryFilter === tab.id
                  ? 'bg-[#2D3142] text-[#FAF8F5]'
                  : 'bg-[#F2EFE9] text-[#2D3142]/80 hover:bg-[#CADBFB]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="font-sans text-[11px] text-[#2D3142]/65">
          Test dates & evals kept separate from your daily work deadlines
        </span>
      </div>

      {/* VIEW 1: LIST VIEW */}
      {viewMode === 'list' && (
        <div
          className={`grid gap-3 ${
            categoryFilter === 'all' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {/* Left / Section A: Fixed Academic & Milestone Deadlines */}
          {(categoryFilter === 'all' || categoryFilter === 'milestones') && (
            <div className="bg-[#FFFDF9] border-2 border-[#2D3142] p-3 rounded-xs space-y-2">
              <div className="flex items-center justify-between border-b border-[#2D3142]/20 pb-1.5">
                <span className="font-mono text-[11px] font-bold text-[#93000a] flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>EXAMS, LAB EVALS &amp; QUIZZES</span>
                </span>
                <span className="font-mono text-[10px] text-[#2D3142]/65">
                  {sortedMilestones.length} tracked
                </span>
              </div>

              {sortedMilestones.length === 0 ? (
                <div className="p-4 text-center bg-[#F2EFE9]/60 border border-dashed border-[#2D3142]/30 rounded-xs space-y-1.5">
                  <p className="font-mono text-[11px] font-bold text-[#2D3142]/75">
                    No exams, lab evals, or quizzes added yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddForm(true)}
                    className="font-mono text-[10px] font-bold underline text-[#35693F]"
                  >
                    + Add your first exam or quiz date
                  </button>
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                  {sortedMilestones.map((ms) => {
                    const meta = MILESTONE_KIND_META[ms.kind] || MILESTONE_KIND_META.other;
                    const ts = getMilestoneTimestamp(ms);
                    const badge = getCountdownBadge(ms.date, ts);
                    const dateFormatted = formatDeadlineDisplay(ms.time ? `${ms.date} ${ms.time}` : ms.date);

                    return (
                      <div
                        key={ms.id}
                        className={`p-2.5 border border-[#2D3142] rounded-xs flex items-start justify-between gap-2 transition-colors ${
                          ms.completed ? 'bg-[#E4DFD5]/60 opacity-70' : 'bg-[#FAF8F5]'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (!ms.completed) playQuestComplete(soundEnabled);
                              else playMechanicalClick(soundEnabled);
                              onToggleMilestone(ms.id);
                            }}
                            aria-label={`Mark ${ms.title} done`}
                            className="w-4 h-4 mt-0.5 border border-[#2D3142] bg-[#FAF8F5] rounded-xs flex items-center justify-center shrink-0"
                          >
                            {ms.completed && <Check className="w-3 h-3 text-[#35693F] stroke-[3]" />}
                          </button>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-mono text-[9px] font-bold px-1.5 py-0.2 border border-[#2D3142] rounded-2xs ${meta.badgeBg} ${meta.badgeText}`}
                              >
                                {meta.shortLabel}
                              </span>
                              {!ms.completed && (
                                <span
                                  className={`font-mono text-[9px] font-bold px-1.5 py-0.2 border rounded-2xs ${renderBadgeTone(
                                    badge.tone
                                  )}`}
                                >
                                  {badge.label}
                                </span>
                              )}
                            </div>
                            <p
                              className={`font-mono text-xs font-bold text-[#2D3142] break-words ${
                                ms.completed ? 'line-through text-[#2D3142]/60' : ''
                              }`}
                            >
                              {ms.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 font-sans text-[10px] text-[#2D3142]/75">
                              <span className="flex items-center gap-1 font-mono">
                                <Clock className="w-2.5 h-2.5" />
                                {dateFormatted}
                              </span>
                              {ms.courseOrNote && <span>· {ms.courseOrNote}</span>}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            playMechanicalClick(soundEnabled);
                            onDeleteMilestone(ms.id);
                          }}
                          title="Delete event deadline"
                          className="p-1 text-[#2D3142]/45 hover:text-[#BA1A1A] shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Right / Section B: Completing Work Deadlines (Active Tasks) */}
          {(categoryFilter === 'all' || categoryFilter === 'work') && (
            <div className="bg-[#F5F8FE] border-2 border-[#2D3142] p-3 rounded-xs space-y-2">
              <div className="flex items-center justify-between border-b border-[#2D3142]/20 pb-1.5">
                <span className="font-mono text-[11px] font-bold text-[#2D3142] flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-[#35693F]" />
                  <span>&quot;COMPLETING WORK&quot; DEADLINES</span>
                </span>
                <span className="font-mono text-[10px] text-[#2D3142]/65">
                  {workDeadlines.length} active tasks
                </span>
              </div>

              {workDeadlines.length === 0 ? (
                <div className="p-4 text-center bg-[#FAF8F5]/80 border border-dashed border-[#2D3142]/30 rounded-xs">
                  <p className="font-mono text-[11px] font-bold text-[#2D3142]/75">
                    No pending work deadlines right now.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                  {workDeadlines.map(({ task, dateKey, timestamp }) => {
                    const badge = getCountdownBadge(dateKey, timestamp);
                    const minsLeft = task.remainingMinutes ?? task.estimatedMinutes;
                    return (
                      <div
                        key={task.id}
                        className="p-2.5 bg-[#FAF8F5] border border-[#2D3142] rounded-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.2 bg-[#CADBFB] border border-[#2D3142] rounded-2xs text-[#2D3142]">
                              WORK · {task.priority}
                            </span>
                            <span
                              className={`font-mono text-[9px] font-bold px-1.5 py-0.2 border rounded-2xs ${renderBadgeTone(
                                badge.tone
                              )}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <p className="font-mono text-xs font-bold text-[#2D3142] break-words">
                            {task.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 font-sans text-[10px] text-[#2D3142]/75">
                            <span className="font-mono flex items-center gap-1">
                              <Clock className="w-2.5 h-2.5" />
                              {formatDeadlineDisplay(task.deadline)}
                            </span>
                            <span>· ~{minsLeft}m</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            playMechanicalClick(soundEnabled);
                            onStartFocusOnTask(task);
                          }}
                          className="pixel-btn px-2.5 py-1.5 bg-[#7FB685] hover:bg-[#A3CFAB] border border-[#2D3142] font-mono text-[10px] font-bold text-[#2D3142] rounded-xs flex items-center gap-1 shrink-0"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Focus</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: MONTHLY CALENDAR VIEW */}
      {viewMode === 'calendar' && (
        <div className="space-y-3">
          {/* Calendar Toolbar */}
          <div className="flex items-center justify-between bg-[#F2EFE9] border-2 border-[#2D3142] px-3 py-2 rounded-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="pixel-btn p-1 bg-[#FAF8F5] border border-[#2D3142] rounded-xs"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono text-xs sm:text-sm font-bold text-[#2D3142] px-2">
                {monthHeaderLabel}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="pixel-btn p-1 bg-[#FAF8F5] border border-[#2D3142] rounded-xs"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden sm:inline font-mono text-[10px] text-[#93000a]">
                ● Exam/Eval
              </span>
              <span className="hidden sm:inline font-mono text-[10px] text-[#2D3142]">
                ■ Work Due
              </span>
              <button
                type="button"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  setCalYear(today.getFullYear());
                  setCalMonth(today.getMonth());
                  setSelectedDateKey(todayKey);
                }}
                className="pixel-btn px-2 py-0.5 bg-[#FAF8F5] hover:bg-[#CADBFB] border border-[#2D3142] font-mono text-[10px] font-bold rounded-xs"
              >
                Today
              </button>
            </div>
          </div>

          {/* Weekday Headers + Grid */}
          <div className="grid grid-cols-7 gap-1 text-center font-mono text-[10px] font-bold text-[#2D3142]/70">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell.dateKey || !cell.dayNum) {
                return <div key={`empty-${idx}`} className="min-h-[54px] sm:min-h-[64px] bg-[#F2EFE9]/40 rounded-xs" />;
              }

              const dayData = eventsByDate[cell.dateKey];
              const msItems = categoryFilter === 'work' ? [] : (dayData?.milestones || []).filter((m) => !m.completed);
              const workItems = categoryFilter === 'milestones' ? [] : (dayData?.work || []);
              const isSelected = selectedDateKey === cell.dateKey;
              const isToday = todayKey === cell.dateKey;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setSelectedDateKey(cell.dateKey!);
                  }}
                  className={`min-h-[54px] sm:min-h-[64px] p-1 border rounded-xs text-left flex flex-col justify-between transition-colors ${
                    isSelected
                      ? 'bg-[#CADBFB] border-2 border-[#2D3142] pixel-shadow-sm'
                      : isToday
                      ? 'bg-[#EBF3EC] border-2 border-[#35693F]'
                      : 'bg-[#FAF8F5] border-[#2D3142]/30 hover:bg-[#F2EFE9]'
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] font-bold ${
                      isToday ? 'text-[#35693F]' : 'text-[#2D3142]'
                    }`}
                  >
                    {cell.dayNum}
                  </span>

                  <div className="flex flex-col gap-0.5 w-full overflow-hidden">
                    {msItems.length > 0 && (
                      <span className="block truncate font-mono text-[8px] sm:text-[9px] font-bold px-1 bg-[#ffdad6] text-[#93000a] border border-[#93000a]/40 rounded-2xs">
                        🎓 {msItems.length === 1 ? msItems[0].title : `${msItems.length} evals`}
                      </span>
                    )}
                    {workItems.length > 0 && (
                      <span className="block truncate font-mono text-[8px] sm:text-[9px] font-bold px-1 bg-[#CADBFB] text-[#2D3142] border border-[#2D3142]/30 rounded-2xs">
                        🛠️ {workItems.length === 1 ? workItems[0].task.title : `${workItems.length} work`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Date Breakdown Panel */}
          <div className="bg-[#F2EFE9] border-2 border-[#2D3142] p-3 rounded-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2D3142]/20 pb-1.5">
              <span className="font-mono text-xs font-bold text-[#2D3142]">
                Selected Date: {selectedDateDisplay}
              </span>
              <button
                type="button"
                onClick={() => {
                  setNewDate(selectedDateKey);
                  setShowAddForm(true);
                }}
                className="font-mono text-[10px] font-bold text-[#35693F] hover:underline"
              >
                + Add Exam/Quiz on {selectedDateDisplay}
              </button>
            </div>

            {selectedDayEvents.milestones.length === 0 && selectedDayEvents.work.length === 0 ? (
              <p className="font-sans text-xs text-[#2D3142]/70 py-1">
                No exams, lab evals, quizzes, or work deadlines scheduled on this day.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {selectedDayEvents.milestones.map((ms) => {
                  const meta = MILESTONE_KIND_META[ms.kind] || MILESTONE_KIND_META.other;
                  return (
                    <div
                      key={ms.id}
                      className="p-2 bg-[#FFFDF9] border border-[#2D3142] rounded-xs flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span
                          className={`inline-block font-mono text-[9px] font-bold px-1 border border-[#2D3142] rounded-2xs ${meta.badgeBg} ${meta.badgeText}`}
                        >
                          {meta.shortLabel}
                        </span>
                        <p className="font-mono text-xs font-bold text-[#2D3142] mt-0.5 break-words">
                          {ms.title}
                        </p>
                        <p className="font-sans text-[10px] text-[#2D3142]/70">
                          {ms.time ? formatTime24ToDisplay(ms.time) : 'All day'}
                          {ms.courseOrNote ? ` · ${ms.courseOrNote}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleMilestone(ms.id)}
                        className="font-mono text-[10px] font-bold px-1.5 py-0.5 bg-[#FAF8F5] border border-[#2D3142] rounded-xs shrink-0"
                      >
                        {ms.completed ? 'Undo' : 'Done'}
                      </button>
                    </div>
                  );
                })}

                {selectedDayEvents.work.map(({ task, timeLabel }) => (
                  <div
                    key={task.id}
                    className="p-2 bg-[#FAF8F5] border border-[#2D3142] rounded-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="inline-block font-mono text-[9px] font-bold px-1 bg-[#CADBFB] border border-[#2D3142] rounded-2xs text-[#2D3142]">
                        COMPLETING WORK
                      </span>
                      <p className="font-mono text-xs font-bold text-[#2D3142] mt-0.5 break-words">
                        {task.title}
                      </p>
                      <p className="font-sans text-[10px] text-[#2D3142]/70">
                        {timeLabel || 'End of day'} · ~{task.remainingMinutes ?? task.estimatedMinutes}m
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartFocusOnTask(task)}
                      className="pixel-btn px-2 py-1 bg-[#7FB685] border border-[#2D3142] font-mono text-[10px] font-bold rounded-xs shrink-0"
                    >
                      Focus
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
