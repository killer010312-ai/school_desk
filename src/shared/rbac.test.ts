import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILT_IN_ROLES, hasPermission, isAdminRoleKey, isSuperOrSchoolAdmin } from './rbac.ts';

test('includes all required school roles including custom-ready roles', () => {
  const keys = BUILT_IN_ROLES.map((r) => r.key);
  for (const required of [
    'super_admin',
    'school_admin',
    'principal',
    'vice_principal',
    'teacher',
    'student',
    'accountant',
    'librarian',
    'receptionist',
    'exam_coordinator',
    'attendance_coordinator',
    'transport_coordinator',
    'it_admin',
    'lab_assistant',
    'security_staff',
    'maintenance_staff',
    'parent',
  ]) {
    assert.ok(keys.includes(required as never), `Missing role ${required}`);
  }
});

test('students cannot access admin modules or credential vault', () => {
  const student = BUILT_IN_ROLES.find((r) => r.key === 'student')!;
  const perms = student.permissions as Record<string, { read: boolean; write: boolean }>;
  assert.equal(hasPermission(perms, 'notebooks', 'write'), true);
  assert.equal(hasPermission(perms, 'students', 'read'), false);
  assert.equal(hasPermission(perms, 'credentials', 'read'), false);
  assert.equal(hasPermission(perms, 'settings', 'write'), false);
});

test('teachers can manage attendance and learning but not fees or staff directory', () => {
  const teacher = BUILT_IN_ROLES.find((r) => r.key === 'teacher')!;
  const perms = teacher.permissions as Record<string, { read: boolean; write: boolean }>;
  assert.equal(hasPermission(perms, 'attendance', 'write'), true);
  assert.equal(hasPermission(perms, 'learning', 'write'), true);
  assert.equal(hasPermission(perms, 'fees', 'read'), false);
  assert.equal(hasPermission(perms, 'staff', 'read'), false);
});

test('admin role helpers restrict destructive actions accurately', () => {
  assert.equal(isAdminRoleKey('principal'), true);
  assert.equal(isAdminRoleKey('teacher'), false);
  assert.equal(isSuperOrSchoolAdmin('super_admin'), true);
  assert.equal(isSuperOrSchoolAdmin('school_admin'), true);
  assert.equal(isSuperOrSchoolAdmin('accountant'), false);
});
