import { ArrowLeft, BookOpen, Briefcase, GraduationCap, ShieldCheck, ShieldHalf } from 'lucide-react';
import { useState } from 'react';
import { ADMIN_EMAIL } from '../lib/firebase.ts';
import {
  getCachedFirebaseUser,
  initializeSchoolWithFirebase,
  resolveUserSession,
  signInWithGooglePopup,
} from '../lib/firebaseAuth.ts';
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
  const [setupSchoolName, setSetupSchoolName] = useState(schoolName || 'SCHOOLDESK');
  const [fullName, setFullName] = useState('');
  const [awaitingSetupForm, setAwaitingSetupForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const showSetup = needsSetup && (variant === 'office' || variant === 'staff');

  const meta = {
    student: {
      title: 'Student Space Sign In',
      subtitle: 'Sign in with the Google account registered for you by your school administrator.',
      icon: GraduationCap,
      accent: 'bg-blue-700 hover:bg-blue-800',
    },
    teacher: {
      title: 'Teacher Workspace Sign In',
      subtitle: 'Sign in with your school-registered Google account to open your workspace.',
      icon: BookOpen,
      accent: 'bg-teal-700 hover:bg-teal-800',
    },
    staff: {
      title: 'Staff Hub Sign In',
      subtitle: 'Sign in with your school-registered Google account.',
      icon: Briefcase,
      accent: 'bg-[#0b1933] hover:bg-slate-800',
    },
    warden: {
      title: 'Warden Portal Sign In',
      subtitle: 'Hostel wardens sign in with their school-registered Google account.',
      icon: ShieldHalf,
      accent: 'bg-teal-700 hover:bg-teal-800',
    },
    office: {
      title: showSetup ? 'Initialize Your School' : 'School Office Sign In',
      subtitle: showSetup
        ? 'Sign in with Google as the primary administrator to launch your clean Firebase-backed SCHOOLDESK workspace.'
        : 'Sign in with your administrator Google account to manage SCHOOLDESK.',
      icon: ShieldCheck,
      accent: 'bg-[#0b1933] hover:bg-blue-900',
    },
  }[variant];

  async function handleGoogleSignIn() {
    setError(null);
    setBusy(true);
    try {
      const fbUser = await signInWithGooglePopup();
      const email = (fbUser.email || '').trim().toLowerCase();

      if (!fbUser.emailVerified || !email) {
        throw new Error('Your Google account email must be verified to sign in.');
      }

      const existingSession = await resolveUserSession(fbUser);
      if (existingSession) {
        onAuthenticated(existingSession);
        return;
      }

      if (needsSetup && email === ADMIN_EMAIL.toLowerCase()) {
        setFullName(fbUser.displayName || 'Super Administrator');
        setAwaitingSetupForm(true);
        return;
      }

      if (needsSetup) {
        throw new Error(
          `This workspace has not been initialized yet. Please sign in with the authorized administrator account (${ADMIN_EMAIL}) first.`,
        );
      }

      throw new Error(
        `No active school account is registered for ${email}. Please ask your school administrator to add this email in Students, Teachers, or Staff first.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setBusy(false);
    }
  }

  async function handleInitializeSchool(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const fbUser = getCachedFirebaseUser();
      if (!fbUser) {
        throw new Error('Please sign in with Google first.');
      }
      const session = await initializeSchoolWithFirebase({
        fbUser,
        schoolName: setupSchoolName,
        fullName,
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize school.');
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
            {showSetup ? 'Clean start powered by Firebase.' : 'One School. One Connected System.'}
          </h1>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            {showSetup
              ? 'SCHOOLDESK launches completely fresh with zero preloaded students, teachers, fees, or attendance records. Your data is stored securely in Cloud Firestore with Firebase Authentication.'
              : 'Verified Google Sign-In and role-based Firestore security rules protect student records, finances, hostel operations, and academics.'}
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

      {/* Right Sign-In Panel */}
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

          {awaitingSetupForm ? (
            <form onSubmit={handleInitializeSchool} className="space-y-4">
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
                  placeholder="Enter your full name"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className={`w-full py-2.5 px-4 text-sm font-semibold text-white rounded-lg transition-colors disabled:opacity-60 ${meta.accent}`}
              >
                {busy ? 'Initializing Firebase Workspace...' : 'Launch SCHOOLDESK'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className={`w-full py-3 px-4 text-sm font-semibold text-white rounded-lg transition-colors disabled:opacity-60 flex items-center justify-center gap-3 ${meta.accent}`}
              >
                <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#fff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#e2e8f0" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#cbd5e1" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#f1f5f9" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                {busy ? 'Signing in...' : showSetup ? 'Continue with Google to Initialize' : 'Sign in with Google'}
              </button>

              {needsSetup && !showSetup && (
                <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-sm text-amber-900 dark:text-amber-200 space-y-2">
                  <p>This school workspace has not been initialized yet.</p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/office/login')}
                    className="font-semibold underline hover:text-amber-700 dark:hover:text-amber-100"
                  >
                    Open School Office to initialize your school
                  </button>
                </div>
              )}

              <p className="text-xs text-center text-slate-500 dark:text-slate-400">
                Secured with Firebase Authentication & Cloud Firestore role-based access rules.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
