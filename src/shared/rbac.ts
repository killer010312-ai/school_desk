import type { BuiltInRoleKey, GradeBand, ModuleKey, PortalKey } from './types.ts';

export const ALL_MODULES: Array<{ key: ModuleKey; label: string; group: string }> = [
  { key: 'dashboard', label: 'Dashboard', group: 'Overview' },
  { key: 'students', label: 'Students', group: 'People' },
  { key: 'teachers', label: 'Teachers', group: 'People' },
  { key: 'staff', label: 'Staff Directory', group: 'People' },
  { key: 'academics', label: 'Classes & Subjects', group: 'Academics' },
  { key: 'timetable', label: 'Timetable', group: 'Academics' },
  { key: 'attendance', label: 'Attendance', group: 'Academics' },
  { key: 'learning', label: 'Classwork & Homework', group: 'Learning' },
  { key: 'notebooks', label: 'My Notebooks', group: 'Learning' },
  { key: 'exams', label: 'Examinations & Results', group: 'Academics' },
  { key: 'fees', label: 'Fees & Finance', group: 'Operations' },
  { key: 'library', label: 'Library', group: 'Operations' },
  { key: 'transport', label: 'Transport', group: 'Operations' },
  { key: 'frontdesk', label: 'Reception & Visitors', group: 'Operations' },
  { key: 'it_support', label: 'IT Assets & Tickets', group: 'Operations' },
  { key: 'hostel', label: 'Hostels & Rooms', group: 'Hostel & Warden' },
  { key: 'hostel_attendance', label: 'Hostel Attendance', group: 'Hostel & Warden' },
  { key: 'hostel_leave', label: 'Leave & Outpass', group: 'Hostel & Warden' },
  { key: 'hostel_visitors', label: 'Hostel Visitors', group: 'Hostel & Warden' },
  { key: 'hostel_complaints', label: 'Complaints & Discipline', group: 'Hostel & Warden' },
  { key: 'hostel_maintenance', label: 'Maintenance & Cleanliness', group: 'Hostel & Warden' },
  { key: 'hostel_mess', label: 'Food & Mess', group: 'Hostel & Warden' },
  { key: 'hostel_reports', label: 'Daily Reports & Comms', group: 'Hostel & Warden' },
  { key: 'announcements', label: 'Announcements & Events', group: 'Communication' },
  { key: 'tasks', label: 'Tasks', group: 'Operations' },
  { key: 'reports', label: 'Reports & Analytics', group: 'Administration' },
  { key: 'credentials', label: 'Credential Management', group: 'Administration' },
  { key: 'settings', label: 'School Settings', group: 'Administration' },
  { key: 'profile', label: 'My Profile', group: 'Account' },
];

export interface RoleSeedDefinition {
  key: BuiltInRoleKey;
  label: string;
  portal: PortalKey;
  description: string;
  permissions: Partial<Record<ModuleKey, { read: boolean; write: boolean }>>;
}

function fullAccess(mods: ModuleKey[]): Partial<Record<ModuleKey, { read: boolean; write: boolean }>> {
  const out: Partial<Record<ModuleKey, { read: boolean; write: boolean }>> = {};
  for (const m of mods) out[m] = { read: true, write: true };
  return out;
}

function readOnly(mods: ModuleKey[]): Partial<Record<ModuleKey, { read: boolean; write: boolean }>> {
  const out: Partial<Record<ModuleKey, { read: boolean; write: boolean }>> = {};
  for (const m of mods) out[m] = { read: true, write: false };
  return out;
}

export const BUILT_IN_ROLES: RoleSeedDefinition[] = [
  {
    key: 'super_admin',
    label: 'Super Administrator',
    portal: 'office',
    description: 'Complete authority over school configuration, users, credentials, roles, backups, and all modules.',
    permissions: fullAccess(ALL_MODULES.map((m) => m.key)),
  },
  {
    key: 'school_admin',
    label: 'School Administrator',
    portal: 'office',
    description: 'Comprehensive operational management across students, teachers, staff, academics, finance, and reports.',
    permissions: {
      ...fullAccess([
        'dashboard', 'students', 'teachers', 'staff', 'academics', 'timetable', 'attendance',
        'learning', 'exams', 'fees', 'library', 'transport', 'frontdesk', 'it_support',
        'hostel', 'hostel_attendance', 'hostel_leave', 'hostel_visitors', 'hostel_complaints',
        'hostel_maintenance', 'hostel_mess', 'hostel_reports',
        'announcements', 'tasks', 'reports', 'credentials', 'profile',
      ]),
      settings: { read: true, write: false },
    },
  },
  {
    key: 'principal',
    label: 'Principal',
    portal: 'office',
    description: 'Executive oversight over faculty, students, academics, attendance, hostel operations, examinations, and reports.',
    permissions: {
      ...fullAccess([
        'dashboard', 'students', 'teachers', 'staff', 'academics', 'timetable',
        'attendance', 'learning', 'exams', 'hostel', 'hostel_leave', 'hostel_complaints',
        'hostel_reports', 'announcements', 'tasks', 'profile',
      ]),
      ...readOnly([
        'fees', 'library', 'transport', 'frontdesk', 'hostel_attendance',
        'hostel_visitors', 'hostel_maintenance', 'hostel_mess', 'reports',
      ]),
    },
  },
  {
    key: 'vice_principal',
    label: 'Vice Principal',
    portal: 'office',
    description: 'Academic and discipline coordination across classes, timetables, exams, hostel welfare, and teacher workloads.',
    permissions: {
      ...fullAccess([
        'dashboard', 'students', 'teachers', 'academics', 'timetable',
        'attendance', 'learning', 'exams', 'hostel_leave', 'hostel_complaints',
        'hostel_reports', 'announcements', 'tasks', 'profile',
      ]),
      ...readOnly([
        'staff', 'library', 'hostel', 'hostel_attendance', 'hostel_visitors',
        'hostel_maintenance', 'hostel_mess', 'reports',
      ]),
    },
  },
  {
    key: 'hostel_warden',
    label: 'Hostel Warden',
    portal: 'warden',
    description: 'Scoped hostel supervision covering assigned students, rooms, roll call, leave/outpass, visitors, incidents, maintenance, mess, and daily reports.',
    permissions: {
      ...fullAccess([
        'hostel', 'hostel_attendance', 'hostel_leave', 'hostel_visitors',
        'hostel_complaints', 'hostel_maintenance', 'hostel_mess', 'hostel_reports', 'profile',
      ]),
      ...readOnly(['dashboard', 'announcements']),
    },
  },
  {
    key: 'teacher',
    label: 'Teacher',
    portal: 'teacher',
    description: 'Classroom workspace for assigned classes, attendance, classwork, homework, marks entry, and notebooks.',
    permissions: {
      ...fullAccess(['attendance', 'learning', 'exams', 'notebooks', 'announcements', 'tasks', 'profile']),
      ...readOnly(['dashboard', 'students', 'academics', 'timetable']),
    },
  },
  {
    key: 'student',
    label: 'Student',
    portal: 'student',
    description: 'Personal digital learning space with notebooks, classwork, homework, timetable, attendance, results, and hostel requests.',
    permissions: {
      ...fullAccess(['notebooks', 'learning', 'hostel_leave', 'hostel_complaints', 'profile']),
      ...readOnly(['dashboard', 'timetable', 'attendance', 'exams', 'announcements', 'library', 'hostel_mess']),
    },
  },
  {
    key: 'accountant',
    label: 'Accountant',
    portal: 'staff',
    description: 'Manages fee structures, invoices, offline payments, receipts, outstanding balances, and finance reports.',
    permissions: {
      ...fullAccess(['fees', 'tasks', 'profile']),
      ...readOnly(['dashboard', 'students', 'reports', 'announcements']),
    },
  },
  {
    key: 'librarian',
    label: 'Librarian',
    portal: 'staff',
    description: 'Manages the book catalogue, categories, issuing, returns, due dates, and overdue tracking.',
    permissions: {
      ...fullAccess(['library', 'tasks', 'profile']),
      ...readOnly(['dashboard', 'students', 'teachers', 'announcements']),
    },
  },
  {
    key: 'receptionist',
    label: 'Receptionist',
    portal: 'staff',
    description: 'Handles visitor registration, enquiries, appointments, front-desk communication, and basic lookup.',
    permissions: {
      ...fullAccess(['frontdesk', 'tasks', 'profile']),
      ...readOnly(['dashboard', 'students', 'announcements', 'timetable']),
    },
  },
  {
    key: 'exam_coordinator',
    label: 'Examination Coordinator',
    portal: 'staff',
    description: 'Coordinates examination schedules, rooms, invigilators, mark verification, and result publication.',
    permissions: {
      ...fullAccess(['exams', 'tasks', 'profile']),
      ...readOnly(['dashboard', 'students', 'teachers', 'academics', 'timetable', 'reports', 'announcements']),
    },
  },
  {
    key: 'attendance_coordinator',
    label: 'Attendance Coordinator',
    portal: 'staff',
    description: 'Monitors daily student, teacher, and staff attendance, corrections, and low-attendance reports.',
    permissions: {
      ...fullAccess(['attendance', 'tasks', 'profile']),
      ...readOnly(['dashboard', 'students', 'teachers', 'staff', 'academics', 'reports', 'announcements']),
    },
  },
  {
    key: 'transport_coordinator',
    label: 'Transport Coordinator',
    portal: 'staff',
    description: 'Manages vehicles, drivers, routes, stops, vehicle documents, and student route allocations.',
    permissions: {
      ...fullAccess(['transport', 'tasks', 'profile']),
      ...readOnly(['dashboard', 'students', 'reports', 'announcements']),
    },
  },
  {
    key: 'it_admin',
    label: 'IT Administrator',
    portal: 'staff',
    description: 'Tracks technical issues, access requests, school devices and assets, and account support.',
    permissions: {
      ...fullAccess(['it_support', 'tasks', 'profile']),
      ...readOnly(['dashboard', 'announcements', 'reports']),
    },
  },
  {
    key: 'lab_assistant',
    label: 'Laboratory Assistant',
    portal: 'staff',
    description: 'Supports classroom lab preparation, work schedule, assigned tasks, and announcements.',
    permissions: {
      ...fullAccess(['tasks', 'profile']),
      ...readOnly(['dashboard', 'timetable', 'announcements', 'attendance']),
    },
  },
  {
    key: 'security_staff',
    label: 'Security Personnel',
    portal: 'staff',
    description: 'Logs visitor entries and checks shifts, assigned duties, and school alerts.',
    permissions: {
      ...fullAccess(['frontdesk', 'tasks', 'profile']),
      ...readOnly(['dashboard', 'announcements', 'attendance']),
    },
  },
  {
    key: 'maintenance_staff',
    label: 'Maintenance Staff',
    portal: 'staff',
    description: 'Views assigned maintenance tasks, shifts, attendance, and school announcements.',
    permissions: {
      ...fullAccess(['tasks', 'profile']),
      ...readOnly(['dashboard', 'announcements', 'attendance']),
    },
  },
  {
    key: 'parent',
    label: 'Parent Connect',
    portal: 'parent',
    description: 'Optional future portal for guardians linked to specific student accounts.',
    permissions: {
      ...readOnly(['dashboard', 'attendance', 'learning', 'exams', 'fees', 'announcements', 'profile']),
    },
  },
];

export const DEFAULT_GRADING_SCALE: GradeBand[] = [
  { grade: 'A+', minPercent: 90, label: 'Outstanding' },
  { grade: 'A', minPercent: 80, label: 'Excellent' },
  { grade: 'B+', minPercent: 70, label: 'Very Good' },
  { grade: 'B', minPercent: 60, label: 'Good' },
  { grade: 'C', minPercent: 50, label: 'Satisfactory' },
  { grade: 'D', minPercent: 40, label: 'Pass' },
  { grade: 'F', minPercent: 0, label: 'Needs Improvement' },
];

export function hasPermission(
  permissions: Record<string, { read: boolean; write: boolean }> | undefined,
  moduleKey: ModuleKey,
  action: 'read' | 'write',
): boolean {
  if (!permissions) return false;
  const entry = permissions[moduleKey];
  if (!entry) return false;
  return action === 'read' ? Boolean(entry.read || entry.write) : Boolean(entry.write);
}

export function isAdminRoleKey(roleKey: string): boolean {
  return roleKey === 'super_admin' || roleKey === 'school_admin' || roleKey === 'principal' || roleKey === 'vice_principal';
}

export function isSuperOrSchoolAdmin(roleKey: string): boolean {
  return roleKey === 'super_admin' || roleKey === 'school_admin';
}

export const PORTAL_LABELS: Record<PortalKey, string> = {
  office: 'School Office',
  teacher: 'Teacher Workspace',
  student: 'Student Space',
  staff: 'Staff Hub',
  warden: 'Warden Portal',
  parent: 'Parent Connect',
};
