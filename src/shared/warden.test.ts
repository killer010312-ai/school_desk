import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateOccupancyRate,
  getDateRangeForPeriod,
  isLeaveOverdue,
  roomMatchesWardenAssignments,
  summarizeHostelAttendance,
} from './warden.ts';
import { BUILT_IN_ROLES, hasPermission } from './rbac.ts';

test('roomMatchesWardenAssignments enforces hostel, block, and floor scoping', () => {
  const assignments = [
    { hostelId: 1, blockName: 'A', floorLabel: '1st' },
    { hostelId: 2, blockName: '', floorLabel: '' },
  ];

  assert.equal(roomMatchesWardenAssignments({ hostelId: 1, blockName: 'A', floorLabel: '1st' }, assignments), true);
  assert.equal(roomMatchesWardenAssignments({ hostelId: 1, blockName: 'A', floorLabel: '2nd' }, assignments), false);
  assert.equal(roomMatchesWardenAssignments({ hostelId: 1, blockName: 'B', floorLabel: '1st' }, assignments), false);
  assert.equal(roomMatchesWardenAssignments({ hostelId: 2, blockName: 'North', floorLabel: '3rd' }, assignments), true);
  assert.equal(roomMatchesWardenAssignments({ hostelId: 3, blockName: 'A', floorLabel: '1st' }, assignments), false);
  assert.equal(roomMatchesWardenAssignments({ hostelId: 1, blockName: 'A', floorLabel: '1st' }, []), false);
});

test('calculateOccupancyRate handles zero capacity and clamping', () => {
  assert.equal(calculateOccupancyRate(0, 0), 0);
  assert.equal(calculateOccupancyRate(15, 20), 75);
  assert.equal(calculateOccupancyRate(25, 20), 100);
  assert.equal(calculateOccupancyRate(1, 3), 33.3);
});

test('isLeaveOverdue flags only unreturned approved leaves past planned return', () => {
  const now = Date.parse('2026-12-20T18:00:00Z');
  assert.equal(isLeaveOverdue('approved', '2026-12-20T17:00:00Z', null, now), true);
  assert.equal(isLeaveOverdue('approved', '2026-12-20T19:00:00Z', null, now), false);
  assert.equal(isLeaveOverdue('approved', '2026-12-20T17:00:00Z', '2026-12-20T16:45:00Z', now), false);
  assert.equal(isLeaveOverdue('pending', '2026-12-20T17:00:00Z', null, now), false);
  assert.equal(isLeaveOverdue('returned', '2026-12-20T17:00:00Z', null, now), false);
});

test('summarizeHostelAttendance calculates unexplained absences and rates', () => {
  const summary = summarizeHostelAttendance([
    { status: 'present' },
    { status: 'late' },
    { status: 'on_leave' },
    { status: 'absent', hasApprovedLeave: true },
    { status: 'absent', hasApprovedLeave: false },
  ]);
  assert.equal(summary.total, 5);
  assert.equal(summary.present, 1);
  assert.equal(summary.late, 1);
  assert.equal(summary.onLeave, 1);
  assert.equal(summary.absent, 2);
  assert.equal(summary.unexplainedAbsences, 1);
  assert.equal(summary.attendanceRate, 40);
});

test('getDateRangeForPeriod returns inclusive 7-day weekly and 30-day monthly spans', () => {
  assert.deepEqual(getDateRangeForPeriod('weekly', '2026-12-20'), { from: '2026-12-14', to: '2026-12-20' });
  assert.deepEqual(getDateRangeForPeriod('monthly', '2026-12-20'), { from: '2026-11-21', to: '2026-12-20' });
});

test('hostel_warden role cannot access financial, credential, or staff management modules', () => {
  const warden = BUILT_IN_ROLES.find((r) => r.key === 'hostel_warden');
  assert.ok(warden);
  assert.equal(warden.portal, 'warden');
  assert.equal(hasPermission(warden.permissions, 'fees', 'read'), false);
  assert.equal(hasPermission(warden.permissions, 'fees', 'write'), false);
  assert.equal(hasPermission(warden.permissions, 'credentials', 'read'), false);
  assert.equal(hasPermission(warden.permissions, 'staff', 'read'), false);
  assert.equal(hasPermission(warden.permissions, 'settings', 'read'), false);
  assert.equal(hasPermission(warden.permissions, 'hostel', 'write'), true);
  assert.equal(hasPermission(warden.permissions, 'hostel_attendance', 'write'), true);
});
