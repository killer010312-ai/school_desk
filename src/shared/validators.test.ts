import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFeeStatus,
  calculateGrade,
  findTimetableConflicts,
  neutralizeCsvCell,
  validatePasswordStrength,
} from './validators.ts';

test('validatePasswordStrength requires min length, letters, and digits', () => {
  assert.equal(validatePasswordStrength('short1').valid, false);
  assert.equal(validatePasswordStrength('OnlyLetters').valid, false);
  assert.equal(validatePasswordStrength('123456789').valid, false);
  assert.equal(validatePasswordStrength('Scholar2026').valid, true);
});

test('calculateGrade assigns accurate letter grades from percentage', () => {
  assert.equal(calculateGrade(95, 100).grade, 'A+');
  assert.equal(calculateGrade(82, 100).grade, 'A');
  assert.equal(calculateGrade(64, 100).grade, 'B');
  assert.equal(calculateGrade(32, 100).grade, 'F');
});

test('calculateFeeStatus reflects discounts and overdue states', () => {
  assert.equal(calculateFeeStatus(1000, 200, 800, '2026-01-01', '2026-12-01'), 'paid');
  assert.equal(calculateFeeStatus(1000, 0, 400, '2026-01-01', '2026-12-01'), 'partial');
  assert.equal(calculateFeeStatus(1000, 0, 0, '2026-01-01', '2026-12-01'), 'overdue');
  assert.equal(calculateFeeStatus(1000, 0, 0, '2027-01-01', '2026-12-01'), 'pending');
});

test('findTimetableConflicts detects teacher and classroom collisions', () => {
  const existing = [
    { id: 1, dayOfWeek: 'Monday', periodNo: 2, teacherId: 7, roomLabel: 'Room 101', classId: 1, sectionId: 1 },
  ];
  const sameTeacher = findTimetableConflicts(
    { dayOfWeek: 'Monday', periodNo: 2, teacherId: 7, roomLabel: 'Room 102', classId: 2, sectionId: 3 },
    existing,
  );
  assert.equal(sameTeacher.length, 1);
  assert.match(sameTeacher[0], /Teacher/);

  const sameRoom = findTimetableConflicts(
    { dayOfWeek: 'Monday', periodNo: 2, teacherId: 9, roomLabel: 'room 101', classId: 2, sectionId: 3 },
    existing,
  );
  assert.equal(sameRoom.length, 1);
  assert.match(sameRoom[0], /Room/);

  const noConflict = findTimetableConflicts(
    { dayOfWeek: 'Monday', periodNo: 3, teacherId: 7, roomLabel: 'Room 101', classId: 2, sectionId: 3 },
    existing,
  );
  assert.equal(noConflict.length, 0);
});

test('neutralizeCsvCell prefixes spreadsheet formula triggers', () => {
  assert.equal(neutralizeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(neutralizeCsvCell('+123'), "'+123");
  assert.equal(neutralizeCsvCell('Mathematics'), 'Mathematics');
});
