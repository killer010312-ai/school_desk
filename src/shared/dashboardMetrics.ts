export interface AttendanceTrendDay {
  date: string;
  label: string;
  present: number;
  absent: number;
  onLeave: number;
  late: number;
  total: number;
  rate: number | null;
}

export interface ClassDistItem {
  id: number;
  name: string;
  studentCount: number;
}

export interface FinancialDeadlineItem {
  id: number;
  invoiceNo: string;
  title: string;
  studentName: string;
  dueDate: string;
  balance: number;
  status: string;
}

export interface FinancialPaymentItem {
  id: number;
  receiptNo: string;
  studentName: string;
  amount: number;
  paymentMethod: string;
  paidAt: string;
}

export interface FinancialSummary {
  totalBilled: number;
  totalCollected: number;
  totalPending: number;
  pendingInvoiceCount: number;
  overdueInvoiceCount: number;
  recentPayments: FinancialPaymentItem[];
  upcomingDeadlines: FinancialDeadlineItem[];
}

export interface ActivityFeedItem {
  id: string;
  category: 'admission' | 'payment' | 'attendance' | 'announcement' | 'system';
  title: string;
  actor: string;
  timestamp: string;
}

type GenericRow = Record<string, unknown>;

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toStr(v: unknown): string {
  return typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v);
}

export function getGreeting(hour = new Date().getHours()): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function formatDashboardDate(date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function lastNDates(n = 7, reference = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(reference);
    d.setDate(reference.getDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function shortDayLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

export function percentageOrNull(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 100);
}

export function buildAttendanceTrend(
  records: GenericRow[],
  dates: string[],
  mode: 'classroom' | 'hostel',
): AttendanceTrendDay[] {
  const filtered =
    mode === 'classroom'
      ? records.filter((r) => toStr(r['subjectType']) === 'student')
      : records;

  const byDate = new Map<string, GenericRow[]>();
  for (const r of filtered) {
    const d = toStr(r['attDate']).slice(0, 10);
    if (!d) continue;
    const list = byDate.get(d);
    if (list) list.push(r);
    else byDate.set(d, [r]);
  }

  return dates.map((date) => {
    const rows = byDate.get(date) ?? [];
    let present = 0;
    let absent = 0;
    let onLeave = 0;
    let late = 0;

    for (const r of rows) {
      const status = toStr(r['status']).toLowerCase();
      if (status === 'present') present++;
      else if (status === 'late') late++;
      else if (status === 'absent') absent++;
      else if (status === 'excused' || status === 'on_leave') onLeave++;
    }

    const total = rows.length;
    const rate = percentageOrNull(present + late, total);
    return {
      date,
      label: shortDayLabel(date),
      present,
      absent,
      onLeave,
      late,
      total,
      rate,
    };
  });
}

export function buildClassDistribution(
  classes: GenericRow[],
  students: GenericRow[],
): ClassDistItem[] {
  const activeStudents = students.filter((s) => !s['deletedAt'] && toStr(s['status'] || 'active') !== 'archived');
  const countMap = new Map<number, number>();
  for (const s of activeStudents) {
    const cid = toNum(s['classId'], 0);
    if (cid > 0) {
      countMap.set(cid, (countMap.get(cid) ?? 0) + 1);
    }
  }

  return classes
    .filter((c) => !c['isArchived'])
    .map((c) => ({
      id: toNum(c['id']),
      name: toStr(c['name']) || `Class ${toNum(c['id'])}`,
      studentCount: countMap.get(toNum(c['id'])) ?? 0,
    }))
    .sort((a, b) => b.studentCount - a.studentCount || a.name.localeCompare(b.name));
}

export function buildFinancialSummary(
  fees: GenericRow[],
  payments: GenericRow[],
  students: GenericRow[],
  today: string,
): FinancialSummary {
  const stMap = new Map<number, string>();
  for (const s of students) {
    stMap.set(toNum(s['id']), toStr(s['fullName']));
  }

  let totalBilled = 0;
  let totalCollected = 0;
  let totalPending = 0;
  let pendingInvoiceCount = 0;
  let overdueInvoiceCount = 0;
  const openDeadlines: FinancialDeadlineItem[] = [];

  for (const f of fees) {
    const amount = Math.max(0, toNum(f['amount']));
    const discount = Math.max(0, toNum(f['discountAmount']));
    const netDue = Math.max(0, amount - discount);
    const paid = Math.max(0, toNum(f['paidAmount']));
    const balance = Math.max(0, netDue - paid);
    const status = toStr(f['status']).toLowerCase();
    const dueDate = toStr(f['dueDate']).slice(0, 10);

    totalBilled += netDue;
    totalCollected += paid;
    totalPending += balance;

    if (balance > 0 && status !== 'paid') {
      pendingInvoiceCount++;
      const isOverdue = Boolean(dueDate) && dueDate < today;
      if (isOverdue) overdueInvoiceCount++;
      openDeadlines.push({
        id: toNum(f['id']),
        invoiceNo: toStr(f['invoiceNo']),
        title: toStr(f['title']) || toStr(f['categoryName']) || 'Fee Invoice',
        studentName: stMap.get(toNum(f['studentId'])) || toStr(f['studentName']) || 'Student',
        dueDate: dueDate || 'Not set',
        balance,
        status: isOverdue ? 'overdue' : status || 'pending',
      });
    }
  }

  openDeadlines.sort((a, b) => {
    const aHas = a.dueDate !== 'Not set';
    const bHas = b.dueDate !== 'Not set';
    if (aHas && bHas) return a.dueDate.localeCompare(b.dueDate);
    if (aHas) return -1;
    if (bHas) return 1;
    return b.balance - a.balance;
  });

  const recentPayments: FinancialPaymentItem[] = [...payments]
    .sort((a, b) => toStr(b['paidAt'] || b['createdAt']).localeCompare(toStr(a['paidAt'] || a['createdAt'])))
    .slice(0, 6)
    .map((p) => ({
      id: toNum(p['id']),
      receiptNo: toStr(p['receiptNo']),
      studentName: stMap.get(toNum(p['studentId'])) || toStr(p['studentName']) || 'Student',
      amount: toNum(p['amount']),
      paymentMethod: toStr(p['paymentMethod']) || 'Cash',
      paidAt: toStr(p['paidAt'] || p['createdAt']),
    }));

  return {
    totalBilled,
    totalCollected,
    totalPending,
    pendingInvoiceCount,
    overdueInvoiceCount,
    recentPayments,
    upcomingDeadlines: openDeadlines.slice(0, 5),
  };
}

export function buildRecentActivities(params: {
  auditLogs: GenericRow[];
  students: GenericRow[];
  payments: GenericRow[];
  announcements: GenericRow[];
  attendanceCountToday: number;
  today: string;
}): ActivityFeedItem[] {
  const items: ActivityFeedItem[] = [];

  for (const s of params.students) {
    if (s['deletedAt']) continue;
    const ts = toStr(s['createdAt'] || s['admissionDate']);
    if (!ts) continue;
    items.push({
      id: `stu-${toNum(s['id'])}`,
      category: 'admission',
      title: `Enrolled ${toStr(s['fullName']) || 'student'} (${toStr(s['admissionNo']) || 'new'})`,
      actor: 'Admissions',
      timestamp: ts,
    });
  }

  for (const p of params.payments) {
    const ts = toStr(p['paidAt'] || p['createdAt']);
    if (!ts) continue;
    items.push({
      id: `pay-${toNum(p['id'])}`,
      category: 'payment',
      title: `Received payment ${toStr(p['receiptNo'])} (${toNum(p['amount']).toLocaleString()})`,
      actor: toStr(p['recordedByName']) || 'Accounts',
      timestamp: ts,
    });
  }

  for (const a of params.announcements) {
    const ts = toStr(a['createdAt']);
    if (!ts) continue;
    items.push({
      id: `ann-${toNum(a['id'])}`,
      category: 'announcement',
      title: `Notice: ${toStr(a['title'])}`,
      actor: toStr(a['publishedByName']) || 'School Office',
      timestamp: ts,
    });
  }

  if (params.attendanceCountToday > 0) {
    items.push({
      id: `att-${params.today}`,
      category: 'attendance',
      title: `${params.attendanceCountToday} attendance entries recorded today`,
      actor: 'Attendance',
      timestamp: `${params.today}T23:59:59.000Z`,
    });
  }

  for (const log of params.auditLogs.slice(0, 12)) {
    const ts = toStr(log['createdAt']);
    if (!ts) continue;
    items.push({
      id: `log-${toNum(log['id'])}`,
      category: 'system',
      title: toStr(log['details']) || toStr(log['action']),
      actor: toStr(log['userName']) || 'System',
      timestamp: ts,
    });
  }

  return items
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 12);
}
