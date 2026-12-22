import { DEFAULT_GRADING_SCALE } from './rbac.ts';
import type { GradeBand } from './types.ts';

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
}

export function validatePasswordStrength(password: string, minLength = 8): PasswordValidationResult {
  if (typeof password !== 'string') {
    return { valid: false, error: 'Password is required.' };
  }
  const trimmed = password;
  if (trimmed.length < minLength) {
    return { valid: false, error: `Password must be at least ${minLength} characters long.` };
  }
  if (trimmed.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  const hasLetter = /[a-zA-Z]/.test(trimmed);
  const hasDigit = /\d/.test(trimmed);
  if (!hasLetter || !hasDigit) {
    return { valid: false, error: 'Password must include both letters and numbers.' };
  }
  return { valid: true };
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validateDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export function calculateGrade(
  marksObtained: number,
  maxMarks: number,
  scale: GradeBand[] = DEFAULT_GRADING_SCALE,
): { grade: string; percent: number; label: string } {
  if (maxMarks <= 0 || Number.isNaN(marksObtained)) {
    return { grade: 'N/A', percent: 0, label: 'Unscored' };
  }
  const percent = Math.max(0, Math.min(100, Math.round((marksObtained / maxMarks) * 1000) / 10));
  const sorted = [...scale].sort((a, b) => b.minPercent - a.minPercent);
  const match = sorted.find((b) => percent >= b.minPercent) ?? { grade: 'F', minPercent: 0, label: 'Needs Improvement' };
  return { grade: match.grade, percent, label: match.label };
}

export function calculateFeeStatus(
  amount: number,
  discountAmount: number,
  paidAmount: number,
  dueDate: string,
  todayIso = new Date().toISOString().slice(0, 10),
): 'pending' | 'partial' | 'paid' | 'overdue' {
  const netDue = Math.max(0, amount - Math.max(0, discountAmount));
  if (paidAmount >= netDue && netDue >= 0) return 'paid';
  if (paidAmount > 0 && paidAmount < netDue) return 'partial';
  if (dueDate && dueDate < todayIso) return 'overdue';
  return 'pending';
}

export function calculatePercentage(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export interface TimetableConflictCandidate {
  id?: number;
  dayOfWeek: string;
  periodNo: number;
  teacherId: number | null;
  roomLabel: string;
  classId: number;
  sectionId: number | null;
  isBreak?: boolean;
}

export function findTimetableConflicts(
  candidate: TimetableConflictCandidate,
  existing: TimetableConflictCandidate[],
): string[] {
  if (candidate.isBreak) return [];
  const conflicts: string[] = [];
  for (const row of existing) {
    if (candidate.id && row.id === candidate.id) continue;
    if (row.isBreak) continue;
    if (row.dayOfWeek !== candidate.dayOfWeek || row.periodNo !== candidate.periodNo) continue;

    if (
      candidate.teacherId &&
      row.teacherId &&
      candidate.teacherId === row.teacherId &&
      (row.classId !== candidate.classId || row.sectionId !== candidate.sectionId)
    ) {
      conflicts.push(`Teacher is already assigned during ${candidate.dayOfWeek} Period ${candidate.periodNo}.`);
    }

    const candRoom = candidate.roomLabel.trim().toLowerCase();
    const rowRoom = row.roomLabel.trim().toLowerCase();
    if (
      candRoom &&
      rowRoom &&
      candRoom === rowRoom &&
      (row.classId !== candidate.classId || row.sectionId !== candidate.sectionId)
    ) {
      conflicts.push(`Room "${candidate.roomLabel}" is already booked during ${candidate.dayOfWeek} Period ${candidate.periodNo}.`);
    }
  }
  return Array.from(new Set(conflicts));
}

export function neutralizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function safeUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/api/') || trimmed.startsWith('/assets/') || trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}
