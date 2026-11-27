import React, { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Heart,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AuthUser } from '../types';
import {
  playMechanicalClick,
  playChiptuneBeep,
  playVictoryFanfare,
} from '../utils/audio';
import { authApi } from '../services/apiClient';

interface AuthScreenProps {
  onLoginSuccess: (user: AuthUser, isNewUser: boolean, token?: string) => void;
  soundEnabled: boolean;
  onToggleSound?: () => void;
  logoutNotice?: string | null;
  initialAuthMode?: 'login' | 'signup';
}

const STUDY_FIELDS: string[] = [
  'General Studies',
  'Computer Science',
  'Software Engineering',
  'Data Science & AI',
  'Cognitive Science',
  'Psychology',
  'Neuroscience',
  'Mathematics',
  'Statistics',
  'Physics',
  'Chemistry',
  'Biology',
  'Biomedical Engineering',
  'Electrical Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Design & UX',
  'Architecture',
  'Business & Management',
  'Economics',
  'Finance',
  'Accounting',
  'Marketing',
  'Law & Legal Studies',
  'Political Science',
  'International Relations',
  'Sociology',
  'History',
  'Philosophy',
  'Literature & Writing',
  'Linguistics',
  'Communications & Media',
  'Medicine & Pre-Med',
  'Nursing & Healthcare',
  'Public Health',
  'Education',
  'Environmental Science',
  'Fine Arts',
  'Music & Performing Arts',
];

const CLIENT_TYPO_SUGGESTIONS: Record<string, string> = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'iclod.com': 'icloud.com',
};

function checkClientEmailSyntax(rawEmail: string): {
  valid: boolean;
  suggestion?: string;
  error?: string;
} {
  const email = rawEmail.trim().toLowerCase();
  if (!email) {
    return { valid: false, error: 'Email address is required.' };
  }
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1] || !parts[1].includes('.')) {
    return { valid: false, error: 'Please enter a valid email address (e.g. name@domain.com).' };
  }
  const [local, domain] = parts;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) {
    return { valid: false, error: 'Email contains invalid characters.' };
  }
  const tld = domain.split('.').pop() || '';
  if (!/^[a-z]{2,24}$/.test(tld)) {
    return { valid: false, error: 'Please enter a valid email domain extension.' };
  }
  if (CLIENT_TYPO_SUGGESTIONS[domain]) {
    const suggested = `${local}@${CLIENT_TYPO_SUGGESTIONS[domain]}`;
    return {
      valid: false,
      suggestion: suggested,
      error: `Did you mean ${suggested}?`,
    };
  }
  return { valid: true };
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onLoginSuccess,
  soundEnabled,
  onToggleSound,
  logoutNotice,
  initialAuthMode = 'login',
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>(initialAuthMode);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Signup fields
  const [name, setName] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [email, setEmail] = useState('');
  const [studyMajor, setStudyMajor] = useState('');

  // Searchable Field of Study dropdown state
  const [isMajorDropdownOpen, setIsMajorDropdownOpen] = useState(false);
  const [highlightedMajorIdx, setHighlightedMajorIdx] = useState<number>(-1);
  const majorContainerRef = useRef<HTMLDivElement | null>(null);

  // Live availability checks
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    message?: string;
  }>({ checking: false });

  const [emailStatus, setEmailStatus] = useState<{
    checking: boolean;
    available?: boolean;
    suggestion?: string;
    message?: string;
  }>({ checking: false });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isBooting, setIsBooting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(logoutNotice || null);

  const [mascotPoked, setMascotPoked] = useState(false);
  const [mascotSpeech, setMascotSpeech] = useState<string>(
    logoutNotice
      ? 'Cartridge saved! Take your time, ready whenever you are.'
      : initialAuthMode === 'signup'
      ? 'Starting fresh at Level 0! Take your time.'
      : "Take a gentle breath. We start at Level 0 whenever you're ready."
  );

  useEffect(() => {
    setMode(initialAuthMode);
  }, [initialAuthMode]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (majorContainerRef.current && !majorContainerRef.current.contains(e.target as Node)) {
        setIsMajorDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Live debounced username availability check on Create Account tab
  useEffect(() => {
    if (mode !== 'signup') return;
    const clean = signupUsername.trim();
    if (!clean) {
      setUsernameStatus({ checking: false });
      return;
    }
    if (clean.length < 3) {
      setUsernameStatus({
        checking: false,
        available: false,
        message: 'Min 3 chars',
      });
      return;
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(clean)) {
      setUsernameStatus({
        checking: false,
        available: false,
        message: 'Letters, numbers, _ - only',
      });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ checking: true });
    const timer = setTimeout(async () => {
      const res = await authApi.checkUsername(clean);
      if (cancelled) return;
      setUsernameStatus({
        checking: false,
        available: res.valid && res.available,
        message: res.error || (res.available ? 'Available' : 'Taken'),
      });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [signupUsername, mode]);

  // Live debounced email DNS & availability check on Create Account tab
  useEffect(() => {
    if (mode !== 'signup') return;
    const clean = email.trim();
    if (!clean) {
      setEmailStatus({ checking: false });
      return;
    }

    const clientCheck = checkClientEmailSyntax(clean);
    if (!clientCheck.valid) {
      setEmailStatus({
        checking: false,
        available: false,
        suggestion: clientCheck.suggestion,
        message: clientCheck.error,
      });
      return;
    }

    let cancelled = false;
    setEmailStatus({ checking: true });
    const timer = setTimeout(async () => {
      const res = await authApi.checkEmail(clean);
      if (cancelled) return;
      setEmailStatus({
        checking: false,
        available: res.valid && res.available,
        suggestion: res.suggestion,
        message: res.error || (res.available ? 'Verified' : 'Already registered'),
      });
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email, mode]);

  const handleSwitchMode = (nextMode: 'login' | 'signup') => {
    if (nextMode === mode) return;
    playMechanicalClick(soundEnabled);
    setMode(nextMode);
    setErrorMessage(null);
    setStatusMessage(null);
    setMascotSpeech(
      nextMode === 'signup'
        ? 'Starting fresh at Level 0! Take your time.'
        : "Take a gentle breath. We start at Level 0 whenever you're ready."
    );
  };

  const handlePokeMascot = () => {
    playChiptuneBeep(659.25, soundEnabled);
    setMascotPoked(true);
    const peacefulReplies = [
      'Take a slow, deep breath with me...',
      'No rushing here. One small step at a time.',
      'Your quests and study room stay synced across sessions.',
      'Ready to keep you company while you study.',
    ];
    const pick = peacefulReplies[Math.floor(Math.random() * peacefulReplies.length)];
    setMascotSpeech(pick);
    setTimeout(() => setMascotPoked(false), 600);
  };

  const completeAuthTransition = (user: AuthUser, isNewUser: boolean, token?: string) => {
    setIsBooting(true);
    playVictoryFanfare(soundEnabled);
    setTimeout(() => {
      onLoginSuccess(user, isNewUser, token);
    }, 450);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    playMechanicalClick(soundEnabled);

    if (mode === 'login') {
      if (!identifier.trim() || !password) {
        setErrorMessage('Please enter both your username/email and password.');
        return;
      }
      setIsSubmitting(true);
      const res = await authApi.login(identifier.trim(), password);
      if (res.ok && res.data?.user) {
        completeAuthTransition(res.data.user, false, res.data.token);
      } else {
        setIsSubmitting(false);
        setErrorMessage(res.error || 'Invalid username/email or password.');
      }
      return;
    }

    if (!name.trim() || !signupUsername.trim() || !email.trim() || !password) {
      setErrorMessage('Please fill in your full name, username, password, and email address.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }

    setIsSubmitting(true);
    const res = await authApi.register({
      name: name.trim(),
      username: signupUsername.trim(),
      email: email.trim(),
      password,
      studyMajor: studyMajor.trim() || undefined,
    });

    if (res.ok && res.data?.user) {
      completeAuthTransition(res.data.user, true, res.data.token);
    } else {
      setIsSubmitting(false);
      if (res.suggestion) {
        setEmailStatus((prev) => ({
          ...prev,
          checking: false,
          available: false,
          suggestion: res.suggestion,
          message: res.error,
        }));
      }
      setErrorMessage(res.error || 'Unable to create your account.');
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsGoogleLoading(true);
    playMechanicalClick(soundEnabled);

    const res = await authApi.signInWithGoogle(
      mode === 'signup' && studyMajor.trim()
        ? { studyMajor: studyMajor.trim() }
        : undefined
    );

    if (res.ok && res.data?.user) {
      completeAuthTransition(res.data.user, false, res.data.token);
    } else {
      setIsGoogleLoading(false);
      setErrorMessage(res.error || 'Unable to sign in with Google.');
    }
  };

  const trimmedMajorQuery = studyMajor.trim().toLowerCase();
  const filteredStudyFields = trimmedMajorQuery
    ? STUDY_FIELDS.filter((field) => field.toLowerCase().includes(trimmedMajorQuery))
    : STUDY_FIELDS;

  const handleSelectMajor = (field: string) => {
    playMechanicalClick(soundEnabled);
    setStudyMajor(field);
    setIsMajorDropdownOpen(false);
    setHighlightedMajorIdx(-1);
  };

  const anyLoading = isSubmitting || isGoogleLoading;

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#2D3142] flex flex-col items-center justify-center p-4 sm:p-6 select-none font-sans">
      <div className="w-full max-w-md bg-[#FAF8F5] border-2 border-[#2D3142] pixel-shadow p-5 sm:p-6 relative flex flex-col">
        {/* Top Console Bar */}
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#2D3142]/20 gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#7FB685]" />
            <span className="font-mono text-xs font-bold text-[#2D3142] tracking-wider">
              focus.os
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onToggleSound && (
              <button
                type="button"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  onToggleSound();
                }}
                className="p-1 text-[#2D3142]/70 hover:text-[#2D3142] transition-colors"
                title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-[#7FB685]" />
                ) : (
                  <VolumeX className="w-4 h-4 text-[#2D3142]/40" />
                )}
              </button>
            )}
            <span className="font-mono text-[10px] text-[#2D3142]/70 px-2 py-0.5 bg-[#F2EFE9] border border-[#2D3142]/25 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-[#7FB685]" />
              SECURE AUTH
            </span>
          </div>
        </div>

        {/* Mascot Header */}
        <div className="flex items-center gap-3.5 bg-[#F2EFE9] border border-[#2D3142]/30 p-3 mb-5">
          <div
            onClick={handlePokeMascot}
            className={`cursor-pointer relative flex-shrink-0 flex items-center justify-center w-14 h-14 bg-[#FAF8F5] border border-[#2D3142] transition-transform ${
              mascotPoked ? 'scale-110' : 'hover:scale-105'
            }`}
            title="Tap Sprout"
          >
            {mascotPoked && (
              <div className="absolute -top-2 animate-bounce">
                <Heart className="w-3.5 h-3.5 fill-[#E76F51] text-[#E76F51]" />
              </div>
            )}

            <svg
              viewBox="0 0 24 24"
              className="w-10 h-10 filter drop-shadow-[1px_1px_0px_#2D3142]"
              style={{ shapeRendering: 'crispEdges' }}
            >
              <rect x="7" y="9" width="10" height="10" fill="#7FB685" />
              <rect x="8" y="8" width="8" height="1" fill="#7FB685" />
              <rect x="8" y="19" width="8" height="1" fill="#7FB685" />
              <rect x="6" y="13" width="2" height="2" fill="#F8C390" />
              <rect x="16" y="13" width="2" height="2" fill="#F8C390" />
              <rect x="8" y="12" width="3" height="1" fill="#2D3142" />
              <rect x="8" y="11" width="1" height="1" fill="#2D3142" />
              <rect x="13" y="12" width="3" height="1" fill="#2D3142" />
              <rect x="15" y="11" width="1" height="1" fill="#2D3142" />
              <rect x="11" y="5" width="2" height="3" fill="#35693F" />
              <rect x="8" y="4" width="4" height="2" fill="#7FB685" />
              <rect x="12" y="3" width="4" height="2" fill="#A3CFAB" />
              <rect x="10" y="3" width="2" height="1" fill="#7FB685" />
              <rect x="8" y="19" width="2" height="2" fill="#35693F" />
              <rect x="14" y="19" width="2" height="2" fill="#35693F" />
            </svg>
          </div>

          <div className="flex-1 min-w-0">
            <span className="block font-mono text-[9px] font-bold text-[#7FB685] uppercase tracking-wider mb-0.5">
              SPROUT • FOCUS COMPANION
            </span>
            <p className="font-sans text-xs text-[#2D3142] leading-relaxed">
              {mascotSpeech}
            </p>
          </div>
        </div>

        {/* Underline Tab Switcher */}
        <div className="flex border-b border-[#2D3142]/20 mb-4">
          <button
            type="button"
            id="auth-tab-login"
            onClick={() => handleSwitchMode('login')}
            className={`flex-1 pb-2.5 font-mono text-xs font-bold transition-colors border-b-2 -mb-px ${
              mode === 'login'
                ? 'border-[#7FB685] text-[#2D3142]'
                : 'border-transparent text-[#2D3142]/50 hover:text-[#2D3142]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            id="auth-tab-signup"
            onClick={() => handleSwitchMode('signup')}
            className={`flex-1 pb-2.5 font-mono text-xs font-bold transition-colors border-b-2 -mb-px ${
              mode === 'signup'
                ? 'border-[#7FB685] text-[#2D3142]'
                : 'border-transparent text-[#2D3142]/50 hover:text-[#2D3142]'
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Error Banner */}
        {errorMessage && (
          <div className="mb-4 p-2.5 bg-[#FDE8E8] border border-[#E76F51] flex items-start gap-2 text-xs font-mono text-[#E76F51]">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Status Banner */}
        {statusMessage && !errorMessage && (
          <div className="mb-4 p-2.5 bg-[#EAF7ED] border border-[#7FB685] flex items-center gap-2 text-xs font-mono text-[#2D3142]">
            <CheckCircle2 className="w-4 h-4 text-[#7FB685] flex-shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="space-y-3.5" noValidate>
          {mode === 'login' ? (
            <>
              <div>
                <label className="block font-mono text-[10px] font-bold text-[#2D3142]/80 uppercase mb-1">
                  USERNAME OR EMAIL
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#2D3142]/40" />
                  <input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="Enter your username or email"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    disabled={anyLoading}
                    className="w-full pl-8 pr-3 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-mono text-xs text-[#2D3142] focus:outline-none focus:border-[#7FB685]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono text-[10px] font-bold text-[#2D3142]/80 uppercase mb-1">
                  PASSWORD (MIN 8 CHARS)
                </label>
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#2D3142]/40" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={anyLoading}
                    className="w-full pl-8 pr-9 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-mono text-xs text-[#2D3142] focus:outline-none focus:border-[#7FB685]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 top-1.5 p-1 text-[#2D3142]/45 hover:text-[#2D3142]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block font-mono text-[10px] font-bold text-[#2D3142]/80 uppercase mb-1">
                  YOUR FULL NAME
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#2D3142]/40" />
                  <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Taylor Reed"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={anyLoading}
                    className="w-full pl-8 pr-3 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-sans text-xs text-[#2D3142] focus:outline-none focus:border-[#7FB685]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1 gap-1">
                    <label className="block font-mono text-[10px] font-bold text-[#2D3142]/80 uppercase truncate">
                      USERNAME (UNIQUE, 3-30)
                    </label>
                    {signupUsername.trim() && (
                      <span
                        className={`font-mono text-[9px] shrink-0 flex items-center gap-0.5 ${
                          usernameStatus.checking
                            ? 'text-[#2D3142]/60'
                            : usernameStatus.available
                            ? 'text-[#35693F]'
                            : 'text-[#E76F51]'
                        }`}
                      >
                        {usernameStatus.checking ? (
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        ) : usernameStatus.available ? (
                          <CheckCircle2 className="w-2.5 h-2.5" />
                        ) : (
                          usernameStatus.message
                        )}
                      </span>
                    )}
                  </div>
                  <input
                    id="signup-username"
                    type="text"
                    autoComplete="username"
                    placeholder="taylor_r"
                    value={signupUsername}
                    onChange={(e) => setSignupUsername(e.target.value)}
                    disabled={anyLoading}
                    className="w-full px-2.5 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-mono text-xs text-[#2D3142] focus:outline-none focus:border-[#7FB685]"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[10px] font-bold text-[#2D3142]/80 uppercase mb-1">
                    PASSWORD (MIN 8 CHARS)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#2D3142]/40" />
                    <input
                      id="signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={anyLoading}
                      className="w-full pl-8 pr-8 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-mono text-xs text-[#2D3142] focus:outline-none focus:border-[#7FB685]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-1.5 top-1.5 p-1 text-[#2D3142]/45 hover:text-[#2D3142]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-mono text-[10px] font-bold text-[#2D3142]/80 uppercase">
                    EMAIL ADDRESS (VERIFIED)
                  </label>
                  {email.trim() && (
                    <span
                      className={`font-mono text-[9px] flex items-center gap-1 ${
                        emailStatus.checking
                          ? 'text-[#2D3142]/60'
                          : emailStatus.available
                          ? 'text-[#35693F]'
                          : 'text-[#E76F51]'
                      }`}
                    >
                      {emailStatus.checking ? (
                        <>
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                          <span>Checking...</span>
                        </>
                      ) : emailStatus.available ? (
                        <>
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          <span>Verified</span>
                        </>
                      ) : (
                        <span>{emailStatus.message}</span>
                      )}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#2D3142]/40" />
                  <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    placeholder="taylor@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={anyLoading}
                    className="w-full pl-8 pr-3 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-mono text-xs text-[#2D3142] focus:outline-none focus:border-[#7FB685]"
                  />
                </div>
                {emailStatus.suggestion && (
                  <button
                    type="button"
                    onClick={() => {
                      playMechanicalClick(soundEnabled);
                      setEmail(emailStatus.suggestion!);
                    }}
                    className="mt-1 font-mono text-[10px] text-[#35693F] underline hover:text-[#2D3142]"
                  >
                    Use {emailStatus.suggestion} instead
                  </button>
                )}
              </div>

              {/* Field of Study (Optional) */}
              <div ref={majorContainerRef} className="relative">
                <label className="block font-mono text-[10px] font-bold text-[#2D3142]/80 uppercase mb-1">
                  FIELD OF STUDY (OPTIONAL)
                </label>
                <div className="relative">
                  <BookOpen className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#2D3142]/40" />
                  <input
                    type="text"
                    role="combobox"
                    aria-expanded={isMajorDropdownOpen}
                    aria-autocomplete="list"
                    placeholder="Type or browse fields (e.g. Computer Science)"
                    value={studyMajor}
                    disabled={anyLoading}
                    onFocus={() => {
                      setIsMajorDropdownOpen(true);
                      setHighlightedMajorIdx(-1);
                    }}
                    onChange={(e) => {
                      setStudyMajor(e.target.value);
                      setIsMajorDropdownOpen(true);
                      setHighlightedMajorIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setIsMajorDropdownOpen(true);
                        setHighlightedMajorIdx((prev) =>
                          filteredStudyFields.length === 0 ? -1 : (prev + 1) % filteredStudyFields.length
                        );
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setIsMajorDropdownOpen(true);
                        setHighlightedMajorIdx((prev) =>
                          filteredStudyFields.length === 0
                            ? -1
                            : (prev - 1 + filteredStudyFields.length) % filteredStudyFields.length
                        );
                      } else if (
                        e.key === 'Enter' &&
                        isMajorDropdownOpen &&
                        highlightedMajorIdx >= 0 &&
                        filteredStudyFields[highlightedMajorIdx]
                      ) {
                        e.preventDefault();
                        handleSelectMajor(filteredStudyFields[highlightedMajorIdx]);
                      } else if (e.key === 'Escape') {
                        setIsMajorDropdownOpen(false);
                      }
                    }}
                    className="w-full pl-8 pr-12 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-sans text-xs text-[#2D3142] focus:outline-none focus:border-[#7FB685]"
                  />
                  <div className="absolute right-1.5 top-1 flex items-center gap-0.5">
                    {studyMajor && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudyMajor('');
                          setIsMajorDropdownOpen(true);
                        }}
                        className="p-1 text-[#2D3142]/40 hover:text-[#2D3142]"
                        aria-label="Clear field of study"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        playMechanicalClick(soundEnabled);
                        setIsMajorDropdownOpen((prev) => !prev);
                      }}
                      className="p-1 text-[#2D3142]/50 hover:text-[#2D3142]"
                      aria-label="Toggle field of study list"
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          isMajorDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {isMajorDropdownOpen && (
                  <div className="absolute left-0 right-0 mt-1 max-h-40 overflow-y-auto bg-[#FAF8F5] border-2 border-[#2D3142] pixel-shadow-sm z-30">
                    {filteredStudyFields.length > 0 ? (
                      filteredStudyFields.map((field, idx) => {
                        const isSelected = field.toLowerCase() === trimmedMajorQuery;
                        const isHighlighted = idx === highlightedMajorIdx;
                        return (
                          <button
                            key={field}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectMajor(field);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 font-sans text-xs flex items-center justify-between border-b border-[#2D3142]/10 last:border-b-0 transition-colors ${
                              isHighlighted
                                ? 'bg-[#CADBFB] text-[#2D3142]'
                                : isSelected
                                ? 'bg-[#EAF7ED] text-[#2D3142] font-semibold'
                                : 'hover:bg-[#F2EFE9] text-[#2D3142]'
                            }`}
                          >
                            <span>{field}</span>
                            {isSelected && <CheckCircle2 className="w-3 h-3 text-[#7FB685] flex-shrink-0" />}
                          </button>
                        );
                      })
                    ) : (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setIsMajorDropdownOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-2 font-mono text-[10px] text-[#2D3142]/70 hover:bg-[#F2EFE9]"
                      >
                        Use custom field: &ldquo;{studyMajor.trim()}&rdquo;
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Primary Submit CTA matching original periwinkle Sign In / matcha Create Account */}
          <button
            id="auth-submit-btn"
            type="submit"
            disabled={anyLoading}
            className={`pixel-btn w-full py-2.5 px-4 border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] flex items-center justify-center gap-2 pixel-shadow-sm transition-colors disabled:opacity-60 ${
              mode === 'signup'
                ? 'bg-[#7FB685] hover:bg-[#6fa676]'
                : 'bg-[#CADBFB] hover:bg-[#B4C5E4]'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{mode === 'signup' ? 'Creating Cartridge...' : 'Signing In...'}</span>
              </>
            ) : mode === 'signup' ? (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Create Account &amp; Start Level 0</span>
              </>
            ) : (
              <>
                <ArrowRight className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </>
            )}
          </button>
        </form>

        {/* Subtle Continue with Google option */}
        <div className="mt-3 pt-3 border-t border-[#2D3142]/15">
          <button
            id="google-signin-btn"
            type="button"
            disabled={anyLoading}
            onClick={handleGoogleSignIn}
            className="w-full py-2 px-3 bg-[#FAF8F5] hover:bg-[#F2EFE9] disabled:opacity-60 border border-[#2D3142]/60 font-mono text-[11px] font-bold text-[#2D3142] flex items-center justify-center gap-2 transition-colors"
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{isGoogleLoading ? 'Connecting Google...' : 'Continue with Google'}</span>
          </button>
        </div>

        {/* Bottom Footer Row matching original layout */}
        <div className="mt-5 pt-3 border-t border-[#2D3142]/20 flex items-center justify-between text-[#2D3142]/55 font-mono text-[10px]">
          <span className="flex items-center gap-1.5">
            <Lock className="w-3 h-3 text-[#7FB685]" />
            <span>Encrypted account</span>
          </span>
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-[#7FB685]" />
            <span>Cloud synced</span>
          </span>
        </div>

        {/* Booting Overlay */}
        {isBooting && (
          <div className="absolute inset-0 bg-[#FAF8F5]/95 z-20 flex flex-col items-center justify-center p-6 transition-all">
            <div className="w-10 h-10 mb-2">
              <svg viewBox="0 0 24 24" className="w-full h-full" style={{ shapeRendering: 'crispEdges' }}>
                <rect x="7" y="9" width="10" height="10" fill="#7FB685" />
                <rect x="11" y="5" width="2" height="3" fill="#35693F" />
                <rect x="8" y="4" width="4" height="2" fill="#7FB685" />
                <rect x="8" y="12" width="3" height="1" fill="#2D3142" />
                <rect x="13" y="12" width="3" height="1" fill="#2D3142" />
              </svg>
            </div>
            <span className="font-mono text-xs font-bold text-[#2D3142]">
              Opening your cartridge...
            </span>
          </div>
        )}
      </div>

      <span className="mt-4 font-mono text-[10px] text-[#2D3142]/50 text-center">
        A calm, gentle space to focus with your pocket buddy
      </span>
    </div>
  );
};
