import { ArrowLeft, BookOpen, Briefcase, Eye, EyeOff, GraduationCap, Lock, ShieldCheck, ShieldHalf } from 'lucide-react';
import { useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type { UserSession } from '../shared/types.ts';
import { Logo } from './ui/Logo.tsx';

export type LoginVariant = 'student' | 'teacher' | 'staff' | 'warden' | 'office';

interface LoginPagesProps {
  variant: LoginVariant;
  needsSetup: boolean;
  schoolName: string;
  logoUrl?: string | null;
  onAuthenticated: (user: UserSession) => void;
  onNavigate: (path: string) => void;
}

export function LoginPages({
  variant,
  needsSetup,
  schoolName,
  logoUrl,
  onAuthenticated,
  onNavigate,
}: LoginPagesProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [setupSchoolName, setSetupSchoolName] = useState(schoolName || 'SCHOOLDESK');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isPasswordOnly = variant === 'student' || variant === 'teacher';
  const showSetup = needsSetup && (variant === 'office' || variant === 'staff');

  const meta = {
    student: {
      title: 'Student Space Sign In',
      subtitle: 'Enter the password issued to you by your school administrator.',
      icon: GraduationCap,
      accent: 'bg-blue-700 hover:bg-blue-800',
    },
    teacher: {
      title: 'Teacher Workspace Sign In',
      subtitle: 'Enter your administrator-issued teacher password to open your workspace.',
      icon: BookOpen,
      accent: 'bg-teal-700 hover:bg-teal-800',
    },
    staff: {
      title: 'Staff Hub Sign In',
      subtitle: 'Sign in with your email or employee ID and assigned password.',
      icon: Briefcase,
      accent: 'bg-[#0b1933] hover:bg-slate-800',
    },
    warden: {
      title: 'Warden Portal Sign In',
      subtitle: 'Hostel wardens sign in with email or employee ID and assigned password.',
      icon: ShieldHalf,
      accent: 'bg-teal-700 hover:bg-teal-800',
    },
    office: {
      title: showSetup ? 'Initialize Your School' : 'School Office Sign In',
      subtitle: showSetup
        ? 'Create the primary Super Administrator account to launch your clean SCHOOLDESK database.'
        : 'Sign in with your administrator email or ID and password.',
      icon: ShieldCheck,
      accent: 'bg-[#0b1933] hover:bg-blue-900',
    },
  }[variant];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      let res: { token: string; user: UserSession };
      if (showSetup) {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        res = await apiRequest('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({
            schoolName: setupSchoolName,
            fullName,
            email: identifier,
            password,
            confirmPassword,
          }),
        });
      } else if (variant === 'student') {
        res = await apiRequest('/api/auth/student-login', {
          method: 'POST',
          body: JSON.stringify({ password }),
        });
      } else if (variant === 'teacher') {
        res = await apiRequest('/api/auth/teacher-login', {
          method: 'POST',
          body: JSON.stringify({ password }),
        });
      } else if (variant === 'warden') {
        res = await apiRequest('/api/auth/warden-login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password }),
        });
      } else {
        res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password }),
        });
      }
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950">
      {/* Left Brand Panel */}
      <div className="lg:w-[44%] bg-[#0b1933] text-white p-8 sm:p-12 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Home
          </button>
          <Logo dark logoUrl={logoUrl} />
        </div>

        <div className="my-12 lg:my-0 space-y-5 max-w-md">
          <div className="h-12 w-12 rounded-xl bg-blue-700/30 border border-blue-500/30 text-blue-300 flex items-center justify-center">
            <meta.icon className="h-6 w-6" />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
            {showSetup ? 'Clean start for your real school.' : 'One School. One Connected System.'}
          </h1>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            {showSetup
              ? 'SCHOOLDESK launches with zero fabricated students, teachers, fees, or attendance records. Only your essential system roles and administrator account are created.'
              : isPasswordOnly
                ? 'Your account is managed directly by your school administrator. Enter only your assigned password to access your personal workspace.'
                : 'Role-verified access protects student records, credentials, financial data, and academic operations.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-slate-400">
          <button type="button" onClick={() => onNavigate('/student/login')} className={`hover:text-white ${variant === 'student' ? 'text-white font-semibold underline' : ''}`}>
            Student Space
          </button>
          <button type="button" onClick={() => onNavigate('/teacher/login')} className={`hover:text-white ${variant === 'teacher' ? 'text-white font-semibold underline' : ''}`}>
            Teacher Workspace
          </button>
          <button type="button" onClick={() => onNavigate('/staff/login')} className={`hover:text-white ${variant === 'staff' ? 'text-white font-semibold underline' : ''}`}>
            Staff Hub
          </button>
          <button type="button" onClick={() => onNavigate('/warden/login')} className={`hover:text-white ${variant === 'warden' ? 'text-white font-semibold underline' : ''}`}>
            Warden Portal
          </button>
          <button type="button" onClick={() => onNavigate('/office/login')} className={`hover:text-white ${variant === 'office' ? 'text-white font-semibold underline' : ''}`}>
            School Office
          </button>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-7 sm:p-9 space-y-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0b1933] dark:text-white">{meta.title}</h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{meta.subtitle}</p>
          </div>

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {needsSetup && isPasswordOnly && (
            <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-sm text-amber-900 dark:text-amber-200 space-y-2">
              <p>This school workspace has not been initialized yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('/office/login')}
                className="font-semibold underline hover:text-amber-700 dark:hover:text-amber-100"
              >
                Open School Office to create the administrator account
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {showSetup && (
              <>
                <div>
                  <label htmlFor="school-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    School Name
                  </label>
                  <input
                    id="school-name"
                    type="text"
                    required
                    value={setupSchoolName}
                    onChange={(e) => setSetupSchoolName(e.target.value)}
                    placeholder="Enter your school name"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="admin-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Administrator Full Name
                  </label>
                  <input
                    id="admin-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter full name"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </>
            )}

            {!isPasswordOnly && (
              <div>
                <label htmlFor="login-identifier" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {showSetup ? 'Administrator Email' : 'Email or Employee ID'}
                </label>
                <input
                  id="login-identifier"
                  type={showSetup ? 'email' : 'text'}
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={showSetup ? 'Enter administrator email' : 'Email or employee ID'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {isPasswordOnly ? 'Password' : showSetup ? 'Create Password' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete={showSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isPasswordOnly ? 'Enter your assigned password' : 'Enter password'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-10 py-2.5 text-sm text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {showSetup && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Minimum 8 characters including letters and numbers.
                </p>
              )}
            </div>

            {showSetup && (
              <div>
                <label htmlFor="confirm-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm Password
                </label>
                <input
                  id="confirm-password"
                  type={showPw ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className={`w-full py-2.5 px-4 text-sm font-semibold text-white rounded-lg transition-colors disabled:opacity-60 ${meta.accent}`}
            >
              {busy
                ? 'Please wait...'
                : showSetup
                  ? 'Launch SCHOOLDESK'
                  : 'Sign In'}
            </button>
          </form>

          {isPasswordOnly && (
            <p className="text-xs text-center text-slate-500 dark:text-slate-400">
              Forgot your password? Ask your school administrator to reveal or reset your credential securely from School Office.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
