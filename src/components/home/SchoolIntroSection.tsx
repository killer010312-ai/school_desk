import { ArrowRight, BookOpen, Compass, HeartHandshake, Home, ShieldCheck, Sparkles, Target } from 'lucide-react';
import type { PublicSiteContent } from '../../shared/siteContent.ts';
import { AnimatedCounter, ScrollReveal, TiltCard } from '../ui/CinematicMotion.tsx';
import { CAMPUS_HERO_IMAGE } from './campusCatalog.ts';

interface SchoolIntroSectionProps {
  schoolName: string;
  content: PublicSiteContent;
  liveCounts: {
    students: number;
    teachers: number;
    staff: number;
    classes: number;
    hostels: number;
    events: number;
  };
  onNavigate: (path: string) => void;
}

export function SchoolIntroSection({ schoolName, content, liveCounts, onNavigate }: SchoolIntroSectionProps) {
  const displaySchool = schoolName && schoolName !== 'SCHOOLDESK' ? schoolName : 'Summit Residential Academy';
  const hasAnyLiveData =
    liveCounts.students > 0 ||
    liveCounts.teachers > 0 ||
    liveCounts.staff > 0 ||
    liveCounts.classes > 0 ||
    liveCounts.hostels > 0;

  const pillars = [
    {
      num: '01',
      title: 'Educational Philosophy',
      body:
        content.philosophy ||
        'Balanced inquiry, disciplined study habits, and personal mentorship guide students to think independently and act with integrity.',
      icon: Compass,
    },
    {
      num: '02',
      title: 'Residential Learning Environment',
      body:
        content.residentialLife ||
        'Safe, structured boarding houses supported by dedicated wardens, supervised study hours, balanced nutrition, and pastoral care.',
      icon: Home,
    },
    {
      num: '03',
      title: 'Academic Excellence',
      body:
        content.academicExcellence ||
        'Clear curriculum structure, continuous classroom assessment, modern laboratories, and transparent examination reporting.',
      icon: BookOpen,
    },
    {
      num: '04',
      title: 'Student Development',
      body:
        content.studentDevelopment ||
        'Athletics, library research, leadership duties, and collaborative house activities shape confident, well-rounded young adults.',
      icon: Sparkles,
    },
    {
      num: '05',
      title: 'Discipline & Values',
      body:
        content.disciplineValues ||
        'Respect, punctuality, accountability, and kindness form the daily standard across classrooms, residences, and campus life.',
      icon: ShieldCheck,
    },
  ];

  return (
    <section id="about" className="scroll-mt-16 sm:scroll-mt-[72px] bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28">
        {/* Top Split: School Overview + Campus Frame */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <ScrollReveal className="lg:col-span-6 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <p className="text-sm font-semibold text-[#1d4ed8] dark:text-[#e0c37a]">
                {displaySchool}
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0b1933] dark:text-white leading-[1.15] [text-wrap:balance]">
                A Disciplined Home for Learning, Character, and Residential Excellence
              </h2>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                {content.overview ||
                  `${displaySchool} brings academic instruction, pastoral guidance, hostel supervision, and school administration together inside one transparent digital ecosystem. Every student, teacher, warden, and school leader stays connected on one secure platform.`}
              </p>
            </div>

            {/* Vision & Mission */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[#0b1933] dark:text-white">
                  <Target className="h-4 w-4 text-[#c9a24b]" />
                  <h3 className="font-display text-base font-bold">Our Vision</h3>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {content.vision ||
                    'To nurture thoughtful, capable, and principled graduates prepared for higher learning and responsible leadership.'}
                </p>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[#0b1933] dark:text-white">
                  <HeartHandshake className="h-4 w-4 text-[#1d4ed8] dark:text-blue-400" />
                  <h3 className="font-display text-base font-bold">Our Mission</h3>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {content.mission ||
                    'To unite rigorous teaching, attentive residential care, and transparent communication for every family we serve.'}
                </p>
              </div>
            </div>
          </ScrollReveal>

          <ScrollReveal delayMs={140} className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0b1933]">
              <img
                src={CAMPUS_HERO_IMAGE}
                alt={`${displaySchool} campus grounds and academic quadrangles`}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#060f20]/85 via-[#060f20]/20 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8 text-white flex flex-wrap items-end justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#e0c37a]">Residential Campus</p>
                  <p className="font-display text-lg font-bold">Academics, Hostels &amp; Student Care</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/office/login')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-[#e0c37a] transition-colors whitespace-nowrap"
                >
                  Edit in School Settings
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </ScrollReveal>
        </div>

        {/* Genuine Live Database Counters Strip (rendered only when real records exist) */}
        {hasAnyLiveData && (
          <ScrollReveal delayMs={100} className="mt-14 pt-10 border-t border-slate-200 dark:border-slate-800">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
              {[
                { label: 'Enrolled Students', val: liveCounts.students },
                { label: 'Faculty & Teachers', val: liveCounts.teachers },
                { label: 'Support Staff', val: liveCounts.staff },
                { label: 'Active Classes', val: liveCounts.classes },
                { label: 'Supervised Hostels', val: liveCounts.hostels },
              ].map((stat) => (
                <div key={stat.label} className="space-y-1">
                  <p className="font-mono text-3xl font-bold text-[#0b1933] dark:text-white">
                    <AnimatedCounter value={stat.val} />
                  </p>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
                </div>
              ))}
            </div>
          </ScrollReveal>
        )}

        {/* Five Core Pillars */}
        <div className="mt-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {pillars.map((pillar, idx) => (
            <ScrollReveal key={pillar.num} delayMs={idx * 65} className={idx === 0 ? 'lg:col-span-2' : ''}>
              <TiltCard className="h-full p-6 sm:p-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:border-[#c9a24b]/60 dark:hover:border-[#c9a24b]/50 transition-colors">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono text-xs font-semibold text-[#c9a24b]">{pillar.num}.</span>
                  <pillar.icon className="h-5 w-5 text-[#1d4ed8] dark:text-blue-400" />
                </div>
                <h3 className="font-display text-lg font-bold text-[#0b1933] dark:text-white">{pillar.title}</h3>
                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{pillar.body}</p>
              </TiltCard>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
