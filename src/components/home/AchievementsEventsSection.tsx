import { ArrowRight, Award, Calendar, MapPin, Megaphone } from 'lucide-react';
import type { SiteHighlight } from '../../shared/siteContent.ts';
import { ScrollReveal } from '../ui/CinematicMotion.tsx';

interface AchievementsEventsSectionProps {
  achievements: SiteHighlight[];
  upcomingEvents: Array<{
    id: number;
    title: string;
    description: string;
    eventDate: string;
    startTime: string;
    endTime: string;
    location: string;
    category: string;
  }>;
  announcements: Array<{
    id: number;
    title: string;
    body: string;
    priority: string;
    createdAt: string;
  }>;
  onNavigate: (path: string) => void;
}

export function AchievementsEventsSection({
  achievements,
  upcomingEvents,
  announcements,
  onNavigate,
}: AchievementsEventsSectionProps) {
  return (
    <section id="achievements" className="scroll-mt-16 sm:scroll-mt-[72px] bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28 space-y-16">
        {/* School Achievements (Real DB Records Only — zero invented honors) */}
        <ScrollReveal>
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-[#1d4ed8] dark:text-[#e0c37a]">Achievements &amp; Honours</p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0b1933] dark:text-white [text-wrap:balance]">
                Verified School Milestones
              </h2>
              <p className="mt-3 text-slate-600 dark:text-slate-300">
                Every academic distinction, competition honour, and milestone published here is verified and managed directly by school leadership.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/office/login')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1d4ed8] dark:text-[#e0c37a] hover:underline whitespace-nowrap"
            >
              Manage Achievements
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {achievements.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 p-10 text-center">
              <Award className="h-9 w-9 text-[#c9a24b] mx-auto mb-3" />
              <h3 className="font-display text-lg font-bold text-[#0b1933] dark:text-white">
                Ready for Verified Achievements
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
                No fabricated awards are shown. Administrators can publish official academic, sports, and cultural recognitions anytime from School Settings → Website Content.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {achievements.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col"
                >
                  {item.imageUrl && (
                    <div className="aspect-[16/10] w-full overflow-hidden bg-[#0b1933]">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-6 space-y-2">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-[#c9a24b]">{item.category}</span>
                      {item.dateLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.dateLabel}</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#0b1933] dark:text-white">{item.title}</h3>
                    {item.subtitle && (
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">{item.subtitle}</p>
                    )}
                    {item.description && (
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.description}</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </ScrollReveal>

        {/* Events Calendar & Public Announcements */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-6 border-t border-slate-200 dark:border-slate-800">
          <ScrollReveal>
            <div className="flex items-center justify-between gap-2 mb-5">
              <h3 className="font-display text-2xl font-bold text-[#0b1933] dark:text-white flex items-center gap-2.5">
                <Calendar className="h-5 w-5 text-[#1d4ed8] dark:text-[#e0c37a]" />
                Upcoming Events Calendar
              </h3>
            </div>
            {upcomingEvents.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-8 text-sm text-slate-500 dark:text-slate-400 text-center">
                No upcoming public school events scheduled yet. Events published inside School Office appear here automatically.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
                {upcomingEvents.map((ev) => {
                  const dt = new Date(`${ev.eventDate}T00:00:00`);
                  const month = dt.toLocaleDateString('en-US', { month: 'short' });
                  const day = dt.getDate();
                  return (
                    <div key={ev.id} className="p-4 flex items-start gap-4">
                      <div className="w-14 shrink-0 rounded-lg bg-[#0b1933] text-white text-center py-2">
                        <p className="text-[11px] font-medium text-[#e0c37a]">{month}</p>
                        <p className="font-mono text-lg font-bold leading-tight">{day}</p>
                      </div>
                      <div className="min-w-0 space-y-1">
                        <h4 className="font-semibold text-slate-900 dark:text-white truncate">{ev.title}</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                          <span>{ev.category}</span>
                          {ev.startTime && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{ev.startTime}</span>
                            </>
                          )}
                          {ev.location && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3" />
                                {ev.location}
                              </span>
                            </>
                          )}
                        </p>
                        {ev.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{ev.description}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ScrollReveal>

          <ScrollReveal delayMs={100}>
            <div className="flex items-center justify-between gap-2 mb-5">
              <h3 className="font-display text-2xl font-bold text-[#0b1933] dark:text-white flex items-center gap-2.5">
                <Megaphone className="h-5 w-5 text-[#c9a24b]" />
                School Announcements
              </h3>
            </div>
            {announcements.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-8 text-sm text-slate-500 dark:text-slate-400 text-center">
                No public announcements posted yet. Notices addressed to All from School Office appear here live.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
                {announcements.map((a) => (
                  <div key={a.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className={a.priority === 'urgent' || a.priority === 'high' ? 'font-semibold text-amber-700 dark:text-amber-400' : 'font-medium'}>
                        {a.priority === 'urgent' ? 'Urgent Notice' : a.priority === 'high' ? 'Important' : 'General Notice'}
                      </span>
                      <span className="font-mono">{new Date(a.createdAt).toLocaleDateString()}</span>
                    </div>
                    <h4 className="font-semibold text-slate-900 dark:text-white">{a.title}</h4>
                    <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2">{a.body}</p>
                  </div>
                ))}
              </div>
            )}
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
