export interface PublicSiteContent {
  overview: string;
  vision: string;
  mission: string;
  philosophy: string;
  residentialLife: string;
  academicExcellence: string;
  studentDevelopment: string;
  disciplineValues: string;
  heroVideoUrl: string;
  contactAddress: string;
  contactPhone: string;
  contactEmail: string;
  officeHours: string;
  mapNote: string;
  updatedAt?: string;
}

export interface SiteFacility {
  id: number;
  slug: string;
  title: string;
  category: string;
  summary: string;
  details: string;
  imageUrl: string | null;
  sortOrder: number;
  isVisible: boolean;
}

export interface SiteHighlight {
  id: number;
  kind: 'achievement' | 'gallery';
  title: string;
  subtitle: string;
  description: string;
  dateLabel: string;
  category: string;
  imageUrl: string | null;
  sortOrder: number;
  createdAt?: string;
}

export interface PublicSitePayload {
  schoolName: string;
  tagline: string;
  logoUrl: string | null;
  needsSetup: boolean;
  content: PublicSiteContent;
  facilities: SiteFacility[];
  achievements: SiteHighlight[];
  gallery: SiteHighlight[];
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
  liveCounts: {
    students: number;
    teachers: number;
    staff: number;
    classes: number;
    hostels: number;
    events: number;
  };
}

export const EMPTY_SITE_CONTENT: PublicSiteContent = {
  overview: '',
  vision: '',
  mission: '',
  philosophy: '',
  residentialLife: '',
  academicExcellence: '',
  studentDevelopment: '',
  disciplineValues: '',
  heroVideoUrl: '/videos/school-campus-loop.mp4',
  contactAddress: '',
  contactPhone: '',
  contactEmail: '',
  officeHours: '',
  mapNote: '',
};

export interface EnquiryInput {
  callerName?: unknown;
  email?: unknown;
  phone?: unknown;
  enquiryType?: unknown;
  gradeInterest?: unknown;
  message?: unknown;
}

export interface ValidatedEnquiry {
  callerName: string;
  email: string;
  phone: string;
  enquiryType: 'Admission' | 'Campus Visit' | 'General' | 'Feedback';
  message: string;
}

/**
 * Validates user- or admin-supplied image/video URLs.
 * Permits relative paths starting with '/', https://, http://, and safe base64 image data URLs
 * when allowDataImage is true. Rejects javascript:, vbscript:, SVG data URLs, and malformed values.
 */
export function sanitizeMediaUrl(raw: unknown, allowDataImage = false): string {
  if (typeof raw !== 'string') return '';
  const val = raw.trim();
  if (!val) return '';
  if (val.length > 4_000_000) return '';

  // Reject protocol-relative or control characters
  if (val.startsWith('//') || /[\u0000-\u001f]/.test(val)) return '';

  if (val.startsWith('/')) {
    return val.includes('..') ? '' : val;
  }

  if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(val)) {
    return val;
  }

  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

const ALLOWED_ENQUIRY_TYPES = new Set(['Admission', 'Campus Visit', 'General', 'Feedback']);

export function validatePublicEnquiry(
  input: EnquiryInput,
): { ok: true; data: ValidatedEnquiry } | { ok: false; error: string } {
  const callerName = String(input.callerName ?? '').trim().slice(0, 120);
  const email = String(input.email ?? '').trim().slice(0, 160);
  const phone = String(input.phone ?? '').trim().slice(0, 40);
  const gradeInterest = String(input.gradeInterest ?? '').trim().slice(0, 60);
  const rawType = String(input.enquiryType ?? 'Admission').trim();
  const messageBody = String(input.message ?? '').trim().slice(0, 2000);

  if (callerName.length < 2) {
    return { ok: false, error: 'Please enter your full name.' };
  }
  if (!email && !phone) {
    return { ok: false, error: 'Please provide either an email address or a phone number.' };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (phone && !/^[0-9+()\-\s]{6,30}$/.test(phone)) {
    return { ok: false, error: 'Please enter a valid phone number.' };
  }
  if (messageBody.length < 8) {
    return { ok: false, error: 'Please include a brief message (at least 8 characters).' };
  }

  const enquiryType = (ALLOWED_ENQUIRY_TYPES.has(rawType) ? rawType : 'General') as ValidatedEnquiry['enquiryType'];
  const message = gradeInterest ? `[Grade / Program: ${gradeInterest}] ${messageBody}` : messageBody;

  return {
    ok: true,
    data: { callerName, email, phone, enquiryType, message },
  };
}

export interface AttendanceTrendPoint {
  date: string;
  label: string;
  present: number;
  absent: number;
  total: number;
  rate: number | null;
}

export function buildAttendanceTrendSeries(
  dates: string[],
  rows: Array<{ att_date: string; status: string; cnt: number }>,
): AttendanceTrendPoint[] {
  const byDate = new Map<string, { present: number; absent: number; total: number }>();
  for (const d of dates) {
    byDate.set(d, { present: 0, absent: 0, total: 0 });
  }
  for (const row of rows) {
    const entry = byDate.get(row.att_date);
    if (!entry) continue;
    const n = Number(row.cnt) || 0;
    entry.total += n;
    if (row.status === 'present' || row.status === 'late') entry.present += n;
    else if (row.status === 'absent') entry.absent += n;
  }

  return dates.map((date) => {
    const entry = byDate.get(date) ?? { present: 0, absent: 0, total: 0 };
    const dt = new Date(`${date}T00:00:00Z`);
    const label = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    return {
      date,
      label,
      present: entry.present,
      absent: entry.absent,
      total: entry.total,
      rate: entry.total > 0 ? Math.round((entry.present / entry.total) * 100) : null,
    };
  });
}

export function getLastNDates(count: number, endDateIso?: string): string[] {
  const end = endDateIso ? new Date(`${endDateIso}T00:00:00Z`) : new Date();
  const list: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(end.getTime());
    d.setUTCDate(end.getUTCDate() - i);
    list.push(d.toISOString().slice(0, 10));
  }
  return list;
}
