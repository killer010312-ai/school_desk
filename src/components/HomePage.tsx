import {
  ArrowRight,
  BookOpen,
  Briefcase,
  GraduationCap,
  Moon,
  ShieldCheck,
  ShieldHalf,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.ts';
import { useTheme } from '../lib/theme.tsx';
import { EMPTY_SITE_CONTENT, type PublicSitePayload } from '../shared/siteContent.ts';
import { AchievementsEventsSection } from './home/AchievementsEventsSection.tsx';
import { CampusVideoHero } from './home/CampusVideoHero.tsx';
import { CinematicPreloader, shouldShowPreloader } from './home/CinematicPreloader.tsx';
import { ContactEnquirySection } from './home/ContactEnquirySection.tsx';
import { FacilitiesGallerySection } from './home/FacilitiesGallerySection.tsx';
import { SchoolIntroSection } from './home/SchoolIntroSection.tsx';
import { ScrollReveal, TiltCard } from './ui/CinematicMotion.tsx';
import { Logo } from './ui/Logo.tsx';

interface HomePageProps {
  schoolName: string;
  logoUrl?: string | null;
  needsSetup: boolean;
  onNavigate: (path: string) => void;
}

const ROLE_GROUPS = [
  {
    portal: 'School Office',
    route: '/office/login',
    summary: 'Complete operational oversight, admissions, academic configuration, finance, reports, and permissions.',
    roles: ['Super Administrator', 'School Administrator', 'Principal', 'Vice Principal'],
    icon: ShieldCheck,
  },
  {
    portal: 'Teacher Workspace',
    route: '/teacher/login',
    summary: 'Assigned classes, subject teaching, daily attendance, homework, examination marks, and timetables.',
    roles: ['Subject Teachers', 'Class Teachers'],
    icon: BookOpen,
  },
  {
    portal: 'Student Space',
    route: '/student/login',
    summary: 'Personal profile, digital notebooks, timetable, attendance, homework uploads, notices, and results.',
    roles: ['Enrolled Students'],
    icon: GraduationCap,
  },
  {
    portal: 'Warden Area',
    route: '/warden/login',
    summary: 'Hostel supervision, morning/evening/night roll call, room allocation, outpasses, visitors, mess, and daily reports.',
    roles: ['Hostel Wardens', 'Boys & Girls Hostel Supervisors'],
    icon: ShieldHalf,
  },
  {
    portal: 'Staff Hub',
    route: '/staff/login',
    summary: 'Focused department workspaces covering accounts, library, reception, transport, IT support, and maintenance.',
    roles: ['Accountant', 'Librarian', 'Receptionist', 'Transport', 'Exams', 'IT Admin', 'Maintenance'],
    icon: Briefcase,
  },
];

export function HomePage({ schoolName, logoUrl, needsSetup, onNavigate }: HomePageProps) {
  const { theme, toggleTheme } = useTheme();
  const [showPreloader, setShowPreloader] = useState(() => shouldShowPreloader());
  const [site, setSite] = useState<PublicSitePayload>({
    schoolName,
    tagline: 'One School. One Connected System.',
    logoUrl: logoUrl ?? null,
    needsSetup,
    content: { ...EMPTY_SITE_CONTENT },
    facilities: [],
    achievements: [],
    gallery: [],
    upcomingEvents: [],
    announcements: [],
    liveCounts: { students: 0, teachers: 0, staff: 0, classes: 0, hostels: 0, events: 0 },
  });

  useEffect(() => {
    apiRequest<PublicSitePayload>('/api/public/site')
      .then((payload) => setSite(payload))
      .catch(() => {
        // Keep graceful defaults if offline
      });
  }, []);

  const handlePreloaderDone = useCallback(() => {
    setShowPreloader(false);
  }, []);

  const displayName = site.schoolName || schoolName || 'SCHOOLDESK';
  const displayLogo = site.logoUrl ?? logoUrl ?? null;

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {showPreloader && (
        <CinematicPreloader
          schoolName={displayName}
          logoUrl={displayLogo}
          onComplete={handlePreloaderDone}
        />
      )}

      {/* Cinematic 5-second Campus Video Hero + Sticky Nav */}
      <CampusVideoHero
        schoolName={displayName}
        logoUrl={displayLogo}
        needsSetup={site.needsSetup}
        heroVideoUrl={site.content.heroVideoUrl}
        liveCounts={site.liveCounts}
        introReady={!showPreloader}
        onNavigate={onNavigate}
      />

      {/* School Introduction (Overview, Vision, Mission, Philosophy & Pillars) */}
      <SchoolIntroSection
        schoolName={displayName}
        content={site.content}
        liveCounts={site.liveCounts}
        onNavigate={onNavigate}
      />

      {/* Dedicated Role-Verified Portals Directory */}
      <section id="portals" className="scroll-mt-16 sm:scroll-mt-[72px] bg-slate-50 dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-24">
          <ScrollReveal className="max-w-2xl mb-12">
            <p className="text-sm font-semibold text-[#1d4ed8] dark:text-[#e0c37a]">Connected Portals</p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0b1933] dark:text-white [text-wrap:balance]">
              How Every School Role Works Together
            </h2>
            <p className="mt-3 text-slate-600 dark:text-slate-300">
              Five role-verified portals backed by one shared relational database and strict server-enforced permissions.
            </p>
          </ScrollReveal>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-5">
            {ROLE_GROUPS.map((group, idx) => (
              <ScrollReveal key={group.portal} delayMs={idx * 65}>
                <TiltCard className="h-full">
                  <div className="h-full flex flex-col justify-between p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#c9a24b]/60 transition-colors">
                    <div>
                      <div className="h-10 w-10 rounded-xl bg-[#0b1933] dark:bg-slate-800 text-[#e0c37a] flex items-center justify-center mb-4">
                        <group.icon className="h-5 w-5" />
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#0b1933] dark:text-white">{group.portal}</h3>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{group.summary}</p>
                      <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {group.roles.join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(group.route)}
                      className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#1d4ed8] dark:text-[#e0c37a] hover:underline"
                    >
                      Open {group.portal}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </TiltCard>
              </ScrollReveal>
            ))}
          </div>

          <ScrollReveal delayMs={120}>
            <div className="mt-6 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-sm">
              <div className="text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-[#0b1933] dark:text-white">Parent Connect:</span>{' '}
                Guardian records, attendance tracking, leave alerts, fee status, and authorized communication channels are prepared in the database for parent accounts.
              </div>
              <a
                href="#contact"
                className="text-xs font-semibold text-[#1d4ed8] dark:text-[#e0c37a] hover:underline whitespace-nowrap"
              >
                Request Access Info
              </a>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Interactive Campus Facilities Showcase & Photo Gallery with Lightbox */}
      <FacilitiesGallerySection dbFacilities={site.facilities} gallery={site.gallery} />

      {/* Verified Achievements, Events Calendar & Public Announcements */}
      <AchievementsEventsSection
        achievements={site.achievements}
        upcomingEvents={site.upcomingEvents}
        announcements={site.announcements}
        onNavigate={onNavigate}
      />

      {/* Admission Enquiry & Contact Section + Floating Quick-Contact */}
      <ContactEnquirySection schoolName={displayName} content={site.content} />

      {/* Professional Midnight Navy Footer */}
      <footer className="bg-[#060f20] text-slate-300 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-white/10">
            <div className="md:col-span-5 space-y-3">
              <Logo dark logoUrl={displayLogo} />
              <p className="text-sm text-[#e0c37a] font-medium">
                {displayName} · One School. One Connected System.
              </p>
              <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                Unified learning, leadership, residential supervision, and institutional operations backed by strict role-based access control.
              </p>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-sm">
              <p className="text-xs font-semibold text-[#e0c37a] mb-3">Explore</p>
              <a href="#overview" className="block hover:text-white transition-colors">Overview</a>
              <a href="#about" className="block hover:text-white transition-colors">Our School</a>
              <a href="#facilities" className="block hover:text-white transition-colors">Facilities &amp; Gallery</a>
              <a href="#achievements" className="block hover:text-white transition-colors">Achievements &amp; Events</a>
              <a href="#contact" className="block hover:text-white transition-colors">Admissions &amp; Contact</a>
            </div>

            <div className="md:col-span-4 space-y-2.5 text-sm">
              <p className="text-xs font-semibold text-[#e0c37a] mb-3">Portals</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => onNavigate('/office/login')} className="text-left hover:text-white transition-colors">
                  School Office
                </button>
                <button type="button" onClick={() => onNavigate('/teacher/login')} className="text-left hover:text-white transition-colors">
                  Teacher Workspace
                </button>
                <button type="button" onClick={() => onNavigate('/student/login')} className="text-left hover:text-white transition-colors">
                  Student Space
                </button>
                <button type="button" onClick={() => onNavigate('/warden/login')} className="text-left hover:text-white transition-colors">
                  Warden Area
                </button>
                <button type="button" onClick={() => onNavigate('/staff/login')} className="text-left hover:text-white transition-colors">
                  Staff Hub
                </button>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
            <p>&copy; {new Date().getFullYear()} {displayName}. All rights reserved.</p>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === 'dark' ? 'Light Theme' : 'Dark Theme'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
