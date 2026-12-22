import { useEffect, useState } from 'react';
import { Logo } from '../ui/Logo.tsx';

interface CinematicPreloaderProps {
  schoolName: string;
  logoUrl?: string | null;
  onComplete: () => void;
}

const SESSION_KEY = 'schooldesk_intro_seen_v1';

export function shouldShowPreloader(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') return false;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    return window.sessionStorage.getItem(SESSION_KEY) !== '1';
  } catch {
    return false;
  }
}

export function CinematicPreloader({ schoolName, logoUrl, onComplete }: CinematicPreloaderProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // Ignore storage errors in restricted contexts
    }

    const exitTimer = window.setTimeout(() => setExiting(true), 1500);
    const doneTimer = window.setTimeout(() => onComplete(), 2150);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div
      role="status"
      aria-label={`Loading ${schoolName}`}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#060f20] text-white transition-all duration-700 ease-out ${
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle architectural navy & antique gold aura */}
      <div
        aria-hidden="true"
        className="absolute w-[34rem] h-[34rem] rounded-full blur-3xl animate-preloader-glow pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(29,78,216,0.28) 0%, rgba(201,162,75,0.14) 38%, rgba(6,15,32,0) 70%)',
        }}
      />

      <div className="relative flex flex-col items-center text-center px-6 animate-preloader-logo">
        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-md shadow-[0_0_50px_rgba(201,162,75,0.15)]">
          <Logo dark logoUrl={logoUrl} showWordmark={false} className="scale-125" />
        </div>

        <h1 className="mt-7 font-display text-2xl sm:text-3xl font-extrabold tracking-[0.18em] text-white">
          SCHOOLDESK
        </h1>

        <div className="mt-3 h-px w-48 gold-accent-line" />

        <p className="mt-3 text-xs sm:text-sm tracking-[0.16em] text-slate-300 font-medium">
          One School. One Connected System.
        </p>

        {/* Refined progress bar */}
        <div className="mt-8 w-52 h-[2px] rounded-full bg-white/10 overflow-hidden">
          <div className="h-full w-full bg-gradient-to-r from-[#1d4ed8] via-[#c9a24b] to-[#e8cf8a] animate-preloader-progress" />
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          setExiting(true);
          window.setTimeout(() => onComplete(), 250);
        }}
        className="absolute bottom-8 text-xs tracking-wide text-slate-400 hover:text-white transition-colors"
      >
        Skip Intro
      </button>
    </div>
  );
}
