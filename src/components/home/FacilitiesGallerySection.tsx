import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SiteFacility, SiteHighlight } from '../../shared/siteContent.ts';
import { ScrollReveal, TiltCard } from '../ui/CinematicMotion.tsx';
import { CAMPUS_HERO_IMAGE, mergeFacilities } from './campusCatalog.ts';

interface FacilitiesGallerySectionProps {
  dbFacilities: SiteFacility[];
  gallery: SiteHighlight[];
}

const FILTER_CATEGORIES = ['All', 'Academics', 'Residential', 'Athletics & Wellness', 'Campus Life'] as const;

interface LightboxItem {
  title: string;
  category: string;
  summary: string;
  details: string;
  imageUrl: string;
  altText: string;
  objectPosition?: string;
}

function applyImageFallback(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (img.dataset.fallbackApplied === 'true') return;
  img.dataset.fallbackApplied = 'true';
  img.src = CAMPUS_HERO_IMAGE;
}

export function FacilitiesGallerySection({ dbFacilities, gallery }: FacilitiesGallerySectionProps) {
  const [filter, setFilter] = useState<(typeof FILTER_CATEGORIES)[number]>('All');
  const [lightboxList, setLightboxList] = useState<LightboxItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const facilities = mergeFacilities(dbFacilities);
  const visibleFacilities = filter === 'All' ? facilities : facilities.filter((f) => f.category === filter);

  // Build gallery list strictly from real generated campus photos + admin-uploaded gallery photos
  const galleryPhotos: LightboxItem[] = [
    {
      title: 'Academy Campus Quadrangle',
      category: 'Campus Environment',
      summary: 'Panoramic golden-hour aerial perspective of academic buildings and manicured green lawns.',
      details: 'Wide pathways connect classrooms, science wings, central library, residential halls, and athletic fields.',
      imageUrl: CAMPUS_HERO_IMAGE,
      altText: 'Aerial view of the residential school campus quadrangle and green lawns',
      objectPosition: 'center center',
    },
    ...facilities.map((f) => ({
      title: f.title,
      category: f.category,
      summary: f.summary,
      details: f.details,
      imageUrl: f.imageUrl || CAMPUS_HERO_IMAGE,
      altText: f.altText,
      objectPosition: f.objectPosition,
    })),
    ...gallery
      .filter((g) => Boolean(g.imageUrl))
      .map((g) => ({
        title: g.title,
        category: g.category || 'Campus Life',
        summary: g.subtitle || g.description,
        details: g.description,
        imageUrl: g.imageUrl || CAMPUS_HERO_IMAGE,
        altText: g.title,
        objectPosition: 'center center',
      })),
  ];

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      else if (e.key === 'ArrowRight') setLightboxIndex((i) => (i === null ? null : (i + 1) % lightboxList.length));
      else if (e.key === 'ArrowLeft') setLightboxIndex((i) => (i === null ? null : (i - 1 + lightboxList.length) % lightboxList.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIndex, lightboxList.length]);

  const activeLightbox = lightboxIndex !== null ? lightboxList[lightboxIndex] : null;

  function openFacilityLightbox(index: number) {
    setLightboxList(
      visibleFacilities.map((f) => ({
        title: f.title,
        category: f.category,
        summary: f.summary,
        details: f.details,
        imageUrl: f.imageUrl || CAMPUS_HERO_IMAGE,
        altText: f.altText,
        objectPosition: f.objectPosition,
      })),
    );
    setLightboxIndex(index);
  }

  function openGalleryLightbox(index: number) {
    setLightboxList(galleryPhotos);
    setLightboxIndex(index);
  }

  return (
    <section id="facilities" className="scroll-mt-16 sm:scroll-mt-[72px] bg-slate-50 dark:bg-slate-900/40 border-y border-slate-200 dark:border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28 space-y-20">
        {/* Facilities Showcase */}
        <div>
          <ScrollReveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-[#1d4ed8] dark:text-[#e0c37a]">School Facilities</p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0b1933] dark:text-white [text-wrap:balance]">
                Designed for Focused Learning and Safe Residential Life
              </h2>
              <p className="mt-3 text-slate-600 dark:text-slate-300">
                Explore every academic, residential, athletic, and wellness space across campus. Select any card to view full details.
              </p>
            </div>

            {/* Interactive Category Filter Buttons */}
            <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 self-start">
              {FILTER_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    filter === cat
                      ? 'bg-[#0b1933] text-white dark:bg-[#e0c37a] dark:text-[#071226] shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:text-[#0b1933] dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </ScrollReveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {visibleFacilities.map((facility, idx) => (
              <ScrollReveal key={facility.id} delayMs={Math.min(idx * 55, 350)}>
                <TiltCard className="h-full">
                  <button
                    type="button"
                    onClick={() => openFacilityLightbox(idx)}
                    className="group h-full w-full text-left flex flex-col rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#c9a24b]/70 transition-colors focus-visible:outline-none"
                  >
                    {/* Full-bleed Facility Photograph with Graceful Fallback */}
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0b1933]">
                      <img
                        src={facility.imageUrl || CAMPUS_HERO_IMAGE}
                        alt={facility.altText}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={applyImageFallback}
                        style={facility.objectPosition ? { objectPosition: facility.objectPosition } : undefined}
                        className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-[#060f20]/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity"
                      />
                      <span className="absolute top-3 right-3 h-8 w-8 rounded-lg bg-[#060f20]/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-sm">
                        <Maximize2 className="h-4 w-4" />
                      </span>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-2">
                      <div>
                        <p className="text-xs font-medium text-[#1d4ed8] dark:text-[#e0c37a]">{facility.category}</p>
                        <h3 className="mt-1 font-display text-lg font-bold text-[#0b1933] dark:text-white group-hover:text-[#1d4ed8] dark:group-hover:text-[#e0c37a] transition-colors">
                          {facility.title}
                        </h3>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                          {facility.summary}
                        </p>
                      </div>
                    </div>
                  </button>
                </TiltCard>
              </ScrollReveal>
            ))}
          </div>
        </div>

        {/* School Photo Gallery Strip */}
        <div id="gallery">
          <ScrollReveal className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-sm font-semibold text-[#1d4ed8] dark:text-[#e0c37a]">Campus Gallery</p>
              <h3 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0b1933] dark:text-white">
                Inside Our Academy
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any photograph to open fullscreen viewer · Use arrow keys to browse
            </p>
          </ScrollReveal>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {galleryPhotos.slice(0, 12).map((item, idx) => (
              <button
                key={`${item.title}-${idx}`}
                type="button"
                onClick={() => openGalleryLightbox(idx)}
                className="group relative aspect-[4/3] rounded-xl overflow-hidden bg-[#0b1933] border border-slate-200 dark:border-slate-800 focus-visible:outline-none"
              >
                <img
                  src={item.imageUrl}
                  alt={item.altText}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={applyImageFallback}
                  style={item.objectPosition ? { objectPosition: item.objectPosition } : undefined}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#060f20]/85 via-[#060f20]/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2.5 text-left">
                  <span className="text-xs font-semibold text-white line-clamp-2">{item.title}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Lightbox Modal */}
      {activeLightbox && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeLightbox.title}
          onClick={() => setLightboxIndex(null)}
          className="fixed inset-0 z-[90] bg-[#060f20]/92 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl rounded-2xl overflow-hidden bg-[#0b1933] border border-white/15 shadow-2xl text-white"
          >
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              aria-label="Close viewer"
              className="absolute top-4 right-4 z-10 h-10 w-10 rounded-full bg-[#060f20]/80 hover:bg-[#060f20] text-white flex items-center justify-center transition-colors"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="relative aspect-[16/10] w-full bg-[#060f20] overflow-hidden">
              <img
                src={activeLightbox.imageUrl}
                alt={activeLightbox.altText}
                referrerPolicy="no-referrer"
                onError={applyImageFallback}
                style={activeLightbox.objectPosition ? { objectPosition: activeLightbox.objectPosition } : undefined}
                className="h-full w-full object-cover"
              />

              {lightboxList.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous item"
                    onClick={() => setLightboxIndex((lightboxIndex - 1 + lightboxList.length) % lightboxList.length)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-[#060f20]/75 hover:bg-[#060f20] text-white flex items-center justify-center transition-colors"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next item"
                    onClick={() => setLightboxIndex((lightboxIndex + 1) % lightboxList.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-[#060f20]/75 hover:bg-[#060f20] text-white flex items-center justify-center transition-colors"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            <div className="p-6 space-y-2">
              <div className="flex items-center justify-between gap-4 text-xs text-[#e0c37a]">
                <span>{activeLightbox.category}</span>
                <span className="font-mono text-slate-400">
                  {lightboxIndex + 1} / {lightboxList.length}
                </span>
              </div>
              <h3 className="font-display text-2xl font-bold text-white">{activeLightbox.title}</h3>
              <p className="text-sm text-slate-200 leading-relaxed">{activeLightbox.summary}</p>
              {activeLightbox.details && (
                <p className="text-sm text-slate-400 leading-relaxed">{activeLightbox.details}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
