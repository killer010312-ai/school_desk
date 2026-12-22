import {
  ArrowRight,
  BookOpen,
  Briefcase,
  ChevronDown,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  KeyRound,
  Library,
  Menu,
  Moon,
  ShieldCheck,
  ShieldHalf,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../../lib/theme.tsx';
import { sanitizeMediaUrl } from '../../shared/siteContent.ts';
import { AnimatedCounter } from '../ui/CinematicMotion.tsx';
import { Logo } from '../ui/Logo.tsx';
import { CAMPUS_HERO_IMAGE } from './campusCatalog.ts';

interface CampusVideoHeroProps {
  schoolName: string;
  logoUrl?: string | null;
  needsSetup: boolean;
  heroVideoUrl: string;
  liveCounts: {
    students: number;
    teachers: number;
    staff: number;
    classes: number;
    hostels: number;
    events: number;
  };
  introReady: boolean;
  onNavigate: (path: string) => void;
}

const PREVIEW_TABS = [
  { key: 'office', label: 'Office', route: '/office/login' },
  { key: 'teacher', label: 'Teacher', route: '/teacher/login' },
  { key: 'student', label: 'Student', route: '/student/login' },
  { key: 'warden', label: 'Warden', route: '/warden/login' },
  { key: 'staff', label: 'Staff', route: '/staff/login' },
] as const;

const PORTAL_MENU_ITEMS = [
  { label: 'School Office', sub: 'Admin & Principal', route: '/office/login', icon: ShieldCheck },
  { label: 'Teacher Workspace', sub: 'Classes & Grading', route: '/teacher/login', icon: BookOpen },
  { label: 'Student Space', sub: 'Notebooks & Results', route: '/student/login', icon: GraduationCap },
  { label: 'Warden Area', sub: 'Hostels & Roll Call', route: '/warden/login', icon: ShieldHalf },
  { label: 'Staff Hub', sub: 'Finance, Library & Ops', route: '/staff/login', icon: Briefcase },
] as const;

const NAV_LINKS = [
  { id: 'overview', label: 'Overview', href: '#overview' },
  { id: 'about', label: 'Our School', href: '#about' },
  { id: 'facilities', label: 'Facilities', href: '#facilities' },
  { id: 'achievements', label: 'Achievements', href: '#achievements' },
  { id: 'contact', label: 'Contact', href: '#contact' },
] as const;

export function CampusVideoHero({
  schoolName,
  logoUrl,
  needsSetup,
  heroVideoUrl,
  liveCounts,
  introReady,
  onNavigate,
}: CampusVideoHeroProps) {
  const { theme, toggleTheme } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [activeNav, setActiveNav] = useState('overview');
  const [portalMenuOpen, setPortalMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [previewTab, setPreviewTab] = useState<(typeof PREVIEW_TABS)[number]['key']>('office');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const portalMenuRef = useRef<HTMLDivElement | null>(null);

  const safeVideoSrc = sanitizeMediaUrl(heroVideoUrl || '/videos/school-campus-loop.mp4', false) || '/videos/school-campus-loop.mp4';

  useEffect(() => {
    setVideoFailed(false);
  }, [safeVideoSrc]);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 40);
      const sections = ['contact', 'achievements', 'facilities', 'about', 'overview'];
      for (const id of sections) {
        const el = document.getElementById(id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 160) {
            setActiveNav(id);
            break;
          }
        }
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (portalMenuRef.current && !portalMenuRef.current.contains(e.target as Node)) {
        setPortalMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const reveal = introReady ? 'opacity-100' : 'opacity-0';

  return (
    <div id="overview" className="relative">
      {/* Sticky Transparent-to-Frosted Top Navigation Bar */}
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
          scrolled
            ? 'bg-[#071226]/92 backdrop-blur-xl border-b border-white/10 shadow-[0_12px_32px_rgba(6,15,32,0.35)]'
            : 'bg-gradient-to-b from-[#060f20]/80 via-[#060f20]/35 to-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-6">
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="focus-visible:outline-none shrink-0"
          >
            <Logo dark logoUrl={logoUrl} />
          </a>

          {/* Single-line navigation links */}
          <nav aria-label="Primary" className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-200">
            {NAV_LINKS.map((link) => {
              const isActive = activeNav === link.id;
              return (
                <a
                  key={link.id}
                  href={link.href}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                    isActive ? 'text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {link.label}
                  <span
                    className={`absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full bg-[#c9a24b] transition-transform duration-300 origin-left ${
                      isActive ? 'scale-x-100' : 'scale-x-0'
                    }`}
                  />
                </a>
              );
            })}
          </nav>

          {/* Right zone: Single Primary Access Portal Dropdown Button */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="hidden sm:inline-flex p-2 rounded-lg text-slate-200 hover:bg-white/10 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div ref={portalMenuRef} className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setPortalMenuOpen((v) => !v)}
                aria-expanded={portalMenuOpen}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#071226] bg-[#e0c37a] hover:bg-[#ecd496] rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-sm"
              >
                {needsSetup ? 'Setup School' : 'Access Portal'}
                <ChevronDown className={`h-4 w-4 transition-transform ${portalMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {portalMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#0b1933]/98 backdrop-blur-xl border border-white/12 shadow-2xl p-2 text-white">
                  {PORTAL_MENU_ITEMS.map((item) => (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => {
                        setPortalMenuOpen(false);
                        onNavigate(item.route);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left hover:bg-white/10 transition-colors"
                    >
                      <item.icon className="h-4 w-4 text-[#e0c37a] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{item.label}</p>
                        <p className="text-xs text-slate-400 truncate">{item.sub}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-lg text-white hover:bg-white/10 transition-colors"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Responsive Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-[#071226]/98 backdrop-blur-xl border-t border-white/10 px-4 py-4 space-y-4">
            <div className="grid grid-cols-2 gap-1.5">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.id}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-white/10 hover:text-white"
                >
                  {link.label}
                </a>
              ))}
              <a
                href="#portals"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-white/10 hover:text-white"
              >
                All Portals
              </a>
            </div>
            <div className="border-t border-white/10 pt-3 space-y-1.5">
              <p className="px-3 text-xs font-semibold text-[#e0c37a]">Sign In to a Portal</p>
              {PORTAL_MENU_ITEMS.map((item) => (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate(item.route);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium text-white hover:bg-white/10"
                >
                  <span className="flex items-center gap-2.5">
                    <item.icon className="h-4 w-4 text-[#e0c37a]" />
                    {item.label}
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Full-Bleed Cinematic Campus Video Hero */}
      <section className="relative min-h-[100svh] lg:max-h-[1080px] flex items-start lg:items-center overflow-hidden bg-[#060f20] text-white">
        {/* Background Layer: Campus Loop Video with graceful aerial fallback image */}
        <div
          className={`absolute inset-0 ${introReady ? 'animate-hero-zoom' : 'opacity-0'}`}
          aria-hidden="true"
        >
          {/* Fallback / Poster Aerial Photograph (always rendered behind video for zero flash) */}
          <img
            src={CAMPUS_HERO_IMAGE}
            alt="Aerial view of the residential school campus at golden hour"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover animate-ken-burns"
          />

          {/* 5-second looping campus video placed at public/videos/school-campus-loop.mp4 */}
          {!videoFailed && (
            <video
              ref={videoRef}
              src={safeVideoSrc}
              poster={CAMPUS_HERO_IMAGE}
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              onError={() => setVideoFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}

          {/* Measured Midnight Navy Contrast Scrim */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(108deg, rgba(6,15,32,0.92) 0%, rgba(11,25,51,0.76) 46%, rgba(6,15,32,0.58) 100%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, rgba(6,15,32,0.95) 0%, rgba(6,15,32,0.18) 28%, rgba(6,15,32,0.45) 100%)',
            }}
          />
        </div>

        {/* Hero Foreground Content */}
        <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-24 pb-16 sm:pt-28 lg:pt-32 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 items-center">
            {/* Left Column: Brand Headline & CTAs */}
            <div className={`lg:col-span-6 space-y-5 sm:space-y-6 ${reveal}`}>
              <div
                className={introReady ? 'animate-hero-fade-up' : ''}
                style={{ animationDelay: '60ms' }}
              >
                <p className="text-xs sm:text-sm font-medium tracking-wide text-[#e0c37a]">
                  {schoolName} · One School. One Connected System.
                </p>
                <div className="mt-2.5 h-[2px] w-14 bg-[#c9a24b]/80" />
              </div>

              <h1
                className={`font-display text-[2rem] sm:text-5xl xl:text-[3.4rem] font-extrabold tracking-tight leading-[1.1] text-white [text-wrap:balance] ${
                  introReady ? 'animate-hero-fade-up' : ''
                }`}
                style={{ animationDelay: '160ms' }}
              >
                More Than a School.{' '}
                <span className="text-[#e6cf96]">A Complete World</span> of Possibilities.
              </h1>

              <p
                className={`text-base sm:text-lg text-slate-200 leading-relaxed max-w-xl ${
                  introReady ? 'animate-hero-fade-up' : ''
                }`}
                style={{ animationDelay: '280ms' }}
              >
                One connected platform for learning, leadership, residential life and school excellence.
              </p>

              <div
                className={`flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-3.5 pt-2 ${
                  introReady ? 'animate-hero-fade-up' : ''
                }`}
                style={{ animationDelay: '380ms' }}
              >
                <a
                  href="#about"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-[#071226] bg-[#e0c37a] hover:bg-[#edd79b] rounded-lg transition-all hover:translate-y-[-1px] whitespace-nowrap"
                >
                  Explore Our School
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#portals"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-white/10 hover:bg-white/18 border border-white/25 backdrop-blur-sm rounded-lg transition-all whitespace-nowrap"
                >
                  Access Your Portal
                </a>
              </div>

              <div
                className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3 text-xs text-slate-300 ${
                  introReady ? 'animate-hero-fade-up' : ''
                }`}
                style={{ animationDelay: '480ms' }}
              >
                <span>Five role-verified portals</span>
                <span aria-hidden="true">·</span>
                <span>Hostel &amp; warden supervision</span>
                <span aria-hidden="true">·</span>
                <span>Secure database records</span>
              </div>
            </div>

            {/* Right Column: Glassmorphic Interactive Portal Preview */}
            <div
              className={`lg:col-span-6 ${reveal} ${introReady ? 'animate-hero-glass' : ''}`}
              style={{ animationDelay: '320ms' }}
            >
              <div className="rounded-2xl border border-white/15 bg-[#0b1933]/75 backdrop-blur-xl shadow-[0_28px_70px_rgba(0,0,0,0.45)] overflow-hidden">
                {/* Preview Tab Selector */}
                <div className="px-4 py-3 border-b border-white/10 bg-[#060f20]/60 flex items-center gap-1 overflow-x-auto">
                  {PREVIEW_TABS.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setPreviewTab(t.key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        previewTab === t.key
                          ? 'bg-[#1d4ed8] text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Live Structural Workspace Preview */}
                <div className="p-5 sm:p-6 space-y-5 min-h-[280px]">
                  {previewTab === 'office' && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-white">School Office Control Centre</h3>
                          <p className="text-xs text-slate-300">Live totals directly from your school database</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('/office/login')}
                          className="text-xs font-semibold text-[#e0c37a] hover:underline whitespace-nowrap shrink-0"
                        >
                          Open Office
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {[
                          { label: 'Students', val: liveCounts.students },
                          { label: 'Teachers', val: liveCounts.teachers },
                          { label: 'Staff', val: liveCounts.staff },
                          { label: 'Classes', val: liveCounts.classes },
                        ].map((m) => (
                          <div
                            key={m.label}
                            className="p-3 rounded-xl bg-white/[0.06] border border-white/10"
                          >
                            <p className="text-xs text-slate-300">{m.label}</p>
                            <p className="mt-1 font-mono text-xl font-bold text-white">
                              <AnimatedCounter value={m.val} />
                            </p>
                          </div>
                        ))}
                      </div>
                      <div className="rounded-xl border border-white/10 divide-y divide-white/10 text-xs bg-white/[0.03]">
                        {[
                          { icon: KeyRound, label: 'Role-verified sign-in & encrypted credential vault' },
                          { icon: ClipboardCheck, label: 'Attendance, exams, fees, library & transport in one system' },
                          { icon: ShieldHalf, label: 'Integrated Hostel & Warden oversight with real-time alerts' },
                        ].map((item) => (
                          <div key={item.label} className="flex items-center gap-3 px-3.5 py-2.5 text-slate-200">
                            <item.icon className="h-4 w-4 text-[#e0c37a] shrink-0" />
                            <span>{item.label}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {previewTab === 'teacher' && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-white">Teacher Workspace</h3>
                          <p className="text-xs text-slate-300">Class-scoped teaching, grading &amp; attendance</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('/teacher/login')}
                          className="text-xs font-semibold text-[#e0c37a] hover:underline whitespace-nowrap shrink-0"
                        >
                          Teacher Sign-In
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        {[
                          { t: 'Daily Attendance', d: 'Mark present, absent, late, or excused per class' },
                          { t: 'Classwork & Homework', d: 'Share resources, assign tasks & review submissions' },
                          { t: 'Examination Marks', d: 'Enter subject marks with automatic grade bands' },
                          { t: 'My Timetable', d: 'Live published schedule with classroom assignments' },
                        ].map((box) => (
                          <div key={box.t} className="p-3.5 rounded-xl border border-white/10 bg-white/[0.05]">
                            <p className="font-semibold text-white">{box.t}</p>
                            <p className="mt-1 text-slate-300">{box.d}</p>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {previewTab === 'student' && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-white">Student Space · Digital Notebook</h3>
                          <p className="text-xs text-slate-300">Ruled, grid, dotted &amp; graph paper with handwriting</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('/student/login')}
                          className="text-xs font-semibold text-[#e0c37a] hover:underline whitespace-nowrap shrink-0"
                        >
                          Student Sign-In
                        </button>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-white notebook-paper-ruled h-44 pl-20 pr-5 pt-2">
                        <p className="text-sm text-slate-500 leading-[32px]">
                          Baseline-aligned typing on ruled lines…
                        </p>
                        <p className="text-sm text-blue-700 font-medium leading-[32px]">
                          Smooth pointer handwriting saved cleanly
                        </p>
                        <p className="text-sm text-slate-500 leading-[32px]">
                          Export notebooks and track results anytime
                        </p>
                      </div>
                    </>
                  )}

                  {previewTab === 'warden' && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-white">Warden Area · Residential Supervision</h3>
                          <p className="text-xs text-slate-300">Scoped strictly to assigned hostels, blocks &amp; floors</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('/warden/login')}
                          className="text-xs font-semibold text-[#e0c37a] hover:underline whitespace-nowrap shrink-0"
                        >
                          Warden Sign-In
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        {[
                          { t: 'Morning, Evening & Night Roll Call', d: 'Automatic principal alerts for unexplained absences' },
                          { t: 'Leave & Outpass Tracking', d: 'Approvals, departure/return logs & overdue alerts' },
                          { t: 'Visitors & Inspections', d: 'Hostel check-in/out, cleanliness & maintenance logs' },
                          { t: 'Daily Reports & Care', d: 'Mess menus, complaints & restricted health records' },
                        ].map((box) => (
                          <div key={box.t} className="p-3.5 rounded-xl border border-white/10 bg-white/[0.05]">
                            <p className="font-semibold text-white">{box.t}</p>
                            <p className="mt-1 text-slate-300">{box.d}</p>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {previewTab === 'staff' && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-white">Staff Hub · Role Workspaces</h3>
                          <p className="text-xs text-slate-300">Focused access tailored to each department</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('/staff/login')}
                          className="text-xs font-semibold text-[#e0c37a] hover:underline whitespace-nowrap shrink-0"
                        >
                          Staff Sign-In
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2.5 text-xs">
                        {[
                          { icon: CreditCard, label: 'Accountant' },
                          { icon: Library, label: 'Librarian' },
                          { icon: Users, label: 'Reception' },
                          { icon: ShieldCheck, label: 'IT Support' },
                          { icon: ClipboardCheck, label: 'Exams' },
                          { icon: Briefcase, label: 'Operations' },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-white/10 bg-white/[0.05]"
                          >
                            <item.icon className="h-4 w-4 text-[#e0c37a]" />
                            <span className="font-medium text-slate-200">{item.label}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Scroll down indicator */}
        <a
          href="#about"
          aria-label="Scroll to school introduction"
          className="hidden sm:flex absolute bottom-6 left-1/2 -translate-x-1/2 z-10 flex-col items-center gap-1 text-[11px] tracking-widest text-slate-300 hover:text-white transition-colors"
        >
          <span>Discover</span>
          <ChevronDown className="h-4 w-4" />
        </a>
      </section>
    </div>
  );
}
