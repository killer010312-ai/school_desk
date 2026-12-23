import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAttendanceTrend,
  buildClassDistribution,
  buildFinancialSummary,
  buildRecentActivities,
  getGreeting,
  lastNDates,
  percentageOrNull,
} from './dashboardMetrics.ts';

test('getGreeting returns correct label by hour', () => {
  assert.equal(getGreeting(7), 'Good morning');
  assert.equal(getGreeting(12), 'Good afternoon');
  assert.equal(getGreeting(16), 'Good afternoon');
  assert.equal(getGreeting(19), 'Good evening');
});

test('percentageOrNull avoids division by zero', () => {
  assert.equal(percentageOrNull(0, 0), null);
  assert.equal(percentageOrNull(18, 20), 90);
});

test('buildAttendanceTrend handles empty and populated datasets', () => {
  const dates = lastNDates(3, new Date('2026-12-23T12:00:00Z'));
  const empty = buildAttendanceTrend([], dates, 'classroom');
  assert.equal(empty.length, 3);
  assert.equal(empty.every((d) => d.total === 0 && d.rate === null), true);

  const records = [
    { subjectType: 'student', attDate: dates[2], status: 'present' },
    { subjectType: 'student', attDate: dates[2], status: 'late' },
    { subjectType: 'student', attDate: dates[2], status: 'absent' },
    { subjectType: 'student', attDate: dates[2], status: 'excused' },
    { subjectType: 'teacher', attDate: dates[2], status: 'present' },
  ];
  const trend = buildAttendanceTrend(records, dates, 'classroom');
  const today = trend[2];
  assert.equal(today.present, 1);
  assert.equal(today.late, 1);
  assert.equal(today.absent, 1);
  assert.equal(today.onLeave, 1);
  assert.equal(today.total, 4);
  assert.equal(today.rate, 50);
});

test('buildClassDistribution skips archived classes and deleted students', () => {
  const classes = [
    { id: 1, name: 'Grade 1', isArchived: false },
    { id: 2, name: 'Grade 2', isArchived: false },
    { id: 3, name: 'Old Class', isArchived: true },
  ];
  const students = [
    { id: 1, classId: 2, status: 'active' },
    { id: 2, classId: 2, status: 'active' },
    { id: 3, classId: 1, status: 'active' },
    { id: 4, classId: 1, status: 'active', deletedAt: '2026-12-01' },
    { id: 5, classId: 3, status: 'active' },
  ];
  const dist = buildClassDistribution(classes, students);
  assert.deepEqual(dist, [
    { id: 2, name: 'Grade 2', studentCount: 2 },
    { id: 1, name: 'Grade 1', studentCount: 1 },
  ]);
});

test('buildFinancialSummary calculates collected, pending, overdue, and deadlines', () => {
  const fees = [
    { id: 1, studentId: 10, invoiceNo: 'INV-1', title: 'Tuition', amount: 1000, discountAmount: 100, paidAmount: 400, dueDate: '2026-12-01', status: 'partial' },
    { id: 2, studentId: 11, invoiceNo: 'INV-2', title: 'Hostel', amount: 500, discountAmount: 0, paidAmount: 500, dueDate: '2026-12-10', status: 'paid' },
    { id: 3, studentId: 10, invoiceNo: 'INV-3', title: 'Lab Fee', amount: 200, discountAmount: 0, paidAmount: 0, dueDate: '2026-12-30', status: 'pending' },
  ];
  const payments = [
    { id: 1, studentId: 10, receiptNo: 'RCP-1', amount: 400, paymentMethod: 'Card', paidAt: '2026-12-05T10:00:00Z' },
  ];
  const students = [
    { id: 10, fullName: 'Aarav Patel' },
    { id: 11, fullName: 'Diya Nair' },
  ];
  const summary = buildFinancialSummary(fees, payments, students, '2026-12-23');
  assert.equal(summary.totalBilled, 1600);
  assert.equal(summary.totalCollected, 900);
  assert.equal(summary.totalPending, 700);
  assert.equal(summary.pendingInvoiceCount, 2);
  assert.equal(summary.overdueInvoiceCount, 1);
  assert.equal(summary.upcomingDeadlines[0].status, 'overdue');
  assert.equal(summary.upcomingDeadlines[0].studentName, 'Aarav Patel');
  assert.equal(summary.recentPayments[0].receiptNo, 'RCP-1');
});

test('buildRecentActivities merges and orders newest first', () => {
  const feed = buildRecentActivities({
    auditLogs: [{ id: 1, action: 'SETTINGS_UPDATED', details: 'Updated school profile', userName: 'Admin', createdAt: '2026-12-20T09:00:00Z' }],
    students: [{ id: 2, fullName: 'Maya', admissionNo: 'A-101', createdAt: '2026-12-22T09:00:00Z' }],
    payments: [{ id: 3, receiptNo: 'RCP-9', amount: 250, recordedByName: 'Office', paidAt: '2026-12-21T09:00:00Z' }],
    announcements: [{ id: 4, title: 'Winter Break', publishedByName: 'Principal', createdAt: '2026-12-23T08:00:00Z' }],
    attendanceCountToday: 0,
    today: '2026-12-23',
  });
  assert.equal(feed.length, 4);
  assert.equal(feed[0].category, 'announcement');
  assert.equal(feed[1].category, 'admission');
  assert.equal(feed[2].category, 'payment');
  assert.equal(feed[3].category, 'system');
});
