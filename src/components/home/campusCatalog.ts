import {
  Building2,
  Bus,
  Cpu,
  Dumbbell,
  FlaskConical,
  Gamepad2,
  HeartPulse,
  Library,
  MonitorPlay,
  Trees,
  Utensils,
} from 'lucide-react';
import type { SiteFacility } from '../../shared/siteContent.ts';

export const CAMPUS_HERO_IMAGE = '/src/assets/images/campus_hero_aerial_1797854231583.jpg';

export interface FacilityDisplayItem {
  id: string;
  slug: string;
  title: string;
  category: 'Academics' | 'Residential' | 'Athletics & Wellness' | 'Campus Life';
  summary: string;
  details: string;
  imageUrl: string | null;
  altText: string;
  objectPosition?: string;
  icon: typeof MonitorPlay;
  accentGradient: string;
}

export const DEFAULT_FACILITIES: FacilityDisplayItem[] = [
  {
    id: 'fac-smart-classrooms',
    slug: 'smart-classrooms',
    title: 'Smart Classrooms',
    category: 'Academics',
    summary: 'Sunlit learning spaces equipped with interactive digital boards, ergonomic oak seating, and seamless digital notebook integration.',
    details: 'Designed to foster calm focus and collaborative inquiry, each classroom connects directly with Teacher Workspace lessons, attendance, and digital homework submissions.',
    imageUrl: '/src/assets/images/facility_smart_classroom_1797854230041.jpg',
    altText: 'Sunlit smart classroom with interactive digital board and oak student desks',
    objectPosition: 'center center',
    icon: MonitorPlay,
    accentGradient: 'from-[#0b1933] via-[#132c59] to-[#1d4ed8]',
  },
  {
    id: 'fac-science-labs',
    slug: 'science-laboratories',
    title: 'Science Laboratories',
    category: 'Academics',
    summary: 'Dedicated physics, chemistry, and biology laboratories built for safe, hands-on experimentation and guided research.',
    details: 'Spotless stone benches, optical microscopes, calibrated instruments, and glass-walled preparation rooms support practical learning across middle and senior grades.',
    imageUrl: '/src/assets/images/facility_science_lab_1797854230857.jpg',
    altText: 'Modern residential school science laboratory with stone benches and microscopes',
    objectPosition: 'center center',
    icon: FlaskConical,
    accentGradient: 'from-[#0a1c36] via-[#0f355c] to-[#0f766e]',
  },
  {
    id: 'fac-library',
    slug: 'library',
    title: 'Central Library',
    category: 'Academics',
    summary: 'A quiet, sunlit double-height reading hall uniting curated print collections, research desks, and digital library cataloging.',
    details: 'Tracked seamlessly through SCHOOLDESK Library Management for catalogue browsing, book issuing, return reminders, and quiet independent study.',
    imageUrl: '/src/assets/images/facility_library_1797854233999.jpg',
    altText: 'Double-height sunlit central library with wooden bookshelves and study desks',
    objectPosition: 'center center',
    icon: Library,
    accentGradient: 'from-[#1a1625] via-[#2c2538] to-[#8a6d32]',
  },
  {
    id: 'fac-hostels',
    slug: 'hostel-facilities',
    title: 'Hostel Facilities',
    category: 'Residential',
    summary: 'Secure, supervised residences featuring airy bedrooms, warm common lounges, dedicated study alcoves, and caring house wardens.',
    details: 'Fully integrated with the Warden Portal for morning, evening, and night roll calls, room allocations, leave/outpass approvals, visitor logs, and daily cleanliness inspections.',
    imageUrl: '/src/assets/images/facility_hostel_residence_1797854231098.jpg',
    altText: 'Bright and welcoming residential hostel study lounge and boarding accommodation',
    objectPosition: 'center center',
    icon: Building2,
    accentGradient: 'from-[#0b1933] via-[#1b335c] to-[#3b5278]',
  },
  {
    id: 'fac-sports',
    slug: 'sports-grounds',
    title: 'Sports Grounds',
    category: 'Athletics & Wellness',
    summary: 'Expansive outdoor athletic fields, a dedicated running track, and a timber-framed pavilion supporting teamwork and endurance.',
    details: 'Regular morning conditioning, inter-house fixtures, and coached athletics build discipline, resilience, and healthy lifelong habits.',
    imageUrl: '/src/assets/images/facility_sports_campus_1797854231611.jpg',
    altText: 'Expansive green school sports grounds with athletic track and pavilion',
    objectPosition: 'center center',
    icon: Dumbbell,
    accentGradient: 'from-[#0b261f] via-[#114237] to-[#0f766e]',
  },
  {
    id: 'fac-computer-labs',
    slug: 'computer-laboratories',
    title: 'Computer Laboratories',
    category: 'Academics',
    summary: 'Structured computing studios for coding, digital literacy, robotics fundamentals, and supervised academic research.',
    details: 'Monitored by faculty and IT Support teams with asset tracking and ticket workflows to keep every workstation reliable and safe for students.',
    imageUrl: '/images/facilities/computer-laboratories.webp',
    altText: 'Students working at modern desktop computers inside a sunlit school computer laboratory',
    objectPosition: 'center 35%',
    icon: Cpu,
    accentGradient: 'from-[#08152b] via-[#112852] to-[#1e40af]',
  },
  {
    id: 'fac-dining',
    slug: 'dining-hall',
    title: 'Dining Hall & Mess',
    category: 'Residential',
    summary: 'Clean, spacious communal dining serving balanced daily breakfast, lunch, evening snacks, and dinner menus.',
    details: 'Daily menus, food quality feedback, kitchen shortage reporting, and meal attendance are coordinated directly with Hostel Wardens for transparency and care.',
    imageUrl: '/images/facilities/dining-hall.webp',
    altText: 'Spacious residential school dining hall with oak tables and a spotless stainless-steel serving area',
    objectPosition: 'center 55%',
    icon: Utensils,
    accentGradient: 'from-[#161c2e] via-[#26324d] to-[#9b7a34]',
  },
  {
    id: 'fac-indoor-games',
    slug: 'indoor-games',
    title: 'Indoor Games Arena',
    category: 'Athletics & Wellness',
    summary: 'All-weather recreation spaces for chess, table tennis, badminton, and collaborative student house activities.',
    details: 'Provides structured evening downtime and weekend tournaments balanced alongside supervised study hours.',
    imageUrl: '/images/facilities/indoor-games.webp',
    altText: 'Bright indoor sports and recreation hall featuring a badminton court, table tennis tables, and chess corner',
    objectPosition: 'center 55%',
    icon: Gamepad2,
    accentGradient: 'from-[#0d1b34] via-[#1d3561] to-[#314a7a]',
  },
  {
    id: 'fac-medical',
    slug: 'medical-facilities',
    title: 'Medical & Infirmary Care',
    category: 'Athletics & Wellness',
    summary: 'Calm on-campus infirmary readiness backed by permission-restricted student health, allergy, and emergency contact records.',
    details: 'Only authorized school leaders and permitted wardens can access confidential medical records during emergencies, preserving strict student privacy.',
    imageUrl: '/images/facilities/medical-facilities.webp',
    altText: 'Clean school medical infirmary with recovery beds, privacy curtains, first-aid supplies, and nurse desk',
    objectPosition: 'center 45%',
    icon: HeartPulse,
    accentGradient: 'from-[#0b1f2e] via-[#10384e] to-[#0f766e]',
  },
  {
    id: 'fac-gardens',
    slug: 'gardens-campus-environment',
    title: 'Gardens & Campus Environment',
    category: 'Campus Life',
    summary: 'Shaded walkways, manicured lawns, and quiet courtyard gardens cultivating an uplifting, distraction-free residential atmosphere.',
    details: 'Outdoor courtyards invite morning assemblies, reading circles, and restful transitions between academic blocks and residences.',
    imageUrl: '/images/facilities/gardens-campus-environment.webp',
    altText: 'Landscaped school gardens with manicured green lawns, flower borders, shaded walkways, and benches',
    objectPosition: 'center 55%',
    icon: Trees,
    accentGradient: 'from-[#0c241e] via-[#173f33] to-[#275e4d]',
  },
  {
    id: 'fac-transport',
    slug: 'transportation',
    title: 'Safe Transportation',
    category: 'Campus Life',
    summary: 'Coordinated school vehicle fleet, vetted drivers, structured routes, and assigned pickup points for day scholars and outings.',
    details: 'Managed through SCHOOLDESK Transport with driver license compliance tracking, vehicle fitness dates, and student route allocation records.',
    imageUrl: '/images/facilities/transportation.webp',
    altText: 'Modern navy-and-white school transport bus parked safely along a tree-lined campus driveway',
    objectPosition: 'center 55%',
    icon: Bus,
    accentGradient: 'from-[#0b1933] via-[#19305c] to-[#1d4ed8]',
  },
];

const SLUG_ICON_MAP = new Map(DEFAULT_FACILITIES.map((f) => [f.slug, f]));

/**
 * Merges optional admin-configured SQLite facility records over the built-in showcase catalog.
 * Preserves authentic generated photos unless the admin uploads a custom image.
 */
export function mergeFacilities(dbFacilities: SiteFacility[]): FacilityDisplayItem[] {
  if (!dbFacilities || dbFacilities.length === 0) return DEFAULT_FACILITIES;

  const merged: FacilityDisplayItem[] = [];
  const usedSlugs = new Set<string>();

  for (const row of dbFacilities) {
    if (!row.isVisible) {
      usedSlugs.add(row.slug);
      continue;
    }
    const base = SLUG_ICON_MAP.get(row.slug);
    usedSlugs.add(row.slug);
    merged.push({
      id: `db-${row.id}`,
      slug: row.slug,
      title: row.title,
      category: (['Academics', 'Residential', 'Athletics & Wellness', 'Campus Life'].includes(row.category)
        ? row.category
        : 'Campus Life') as FacilityDisplayItem['category'],
      summary: row.summary || base?.summary || '',
      details: row.details || base?.details || '',
      imageUrl: row.imageUrl || base?.imageUrl || CAMPUS_HERO_IMAGE,
      altText: base?.altText || `${row.title} at our residential school campus`,
      objectPosition: base?.objectPosition || 'center center',
      icon: base?.icon ?? Building2,
      accentGradient: base?.accentGradient ?? 'from-[#0b1933] via-[#19305c] to-[#1d4ed8]',
    });
  }

  for (const base of DEFAULT_FACILITIES) {
    if (!usedSlugs.has(base.slug)) merged.push(base);
  }
  return merged;
}
