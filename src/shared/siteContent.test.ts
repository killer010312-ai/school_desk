import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAttendanceTrendSeries,
  getLastNDates,
  sanitizeMediaUrl,
  validatePublicEnquiry,
} from './siteContent.ts';

test('sanitizeMediaUrl allows safe paths, https URLs, and valid image data URLs', () => {
  assert.equal(sanitizeMediaUrl('/videos/school-campus-loop.mp4'), '/videos/school-campus-loop.mp4');
  assert.equal(sanitizeMediaUrl('/src/assets/images/campus.jpg'), '/src/assets/images/campus.jpg');
  assert.equal(sanitizeMediaUrl('https://example.edu/campus.mp4'), 'https://example.edu/campus.mp4');
  assert.equal(sanitizeMediaUrl('data:image/png;base64,iVBORw0KGgo=', true), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(sanitizeMediaUrl('data:image/png;base64,iVBORw0KGgo=', false), '');
});

test('sanitizeMediaUrl rejects unsafe schemes and traversal', () => {
  assert.equal(sanitizeMediaUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeMediaUrl('data:text/html;base64,PGh0bWw+'), '');
  assert.equal(sanitizeMediaUrl('data:image/svg+xml;base64,PHN2Zz4=', true), '');
  assert.equal(sanitizeMediaUrl('//evil.example/x.png'), '');
  assert.equal(sanitizeMediaUrl('/videos/../../etc/passwd'), '');
});

test('validatePublicEnquiry validates required fields and normalizes enquiry type', () => {
  const missing = validatePublicEnquiry({ callerName: 'A', email: '', phone: '', message: 'Hi' });
  assert.equal(missing.ok, false);

  const badEmail = validatePublicEnquiry({ callerName: 'Maya Patel', email: 'not-an-email', message: 'Requesting admission tour' });
  assert.equal(badEmail.ok, false);

  const valid = validatePublicEnquiry({
    callerName: 'Maya Patel',
    email: 'maya@example.com',
    phone: '+1 555-0142',
    enquiryType: 'Admission',
    gradeInterest: 'Grade 9',
    message: 'We would love to schedule a campus visit.',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.enquiryType, 'Admission');
    assert.ok(valid.data.message.includes('Grade 9'));
  }

  const unknownType = validatePublicEnquiry({
    callerName: 'Sam Lee',
    phone: '5551234567',
    enquiryType: 'InjectedType',
    message: 'General campus enquiry message.',
  });
  assert.equal(unknownType.ok, true);
  if (unknownType.ok) {
    assert.equal(unknownType.data.enquiryType, 'General');
  }
});

test('buildAttendanceTrendSeries aggregates real attendance counts by date', () => {
  const dates = getLastNDates(3, '2026-12-21');
  assert.deepEqual(dates, ['2026-12-19', '2026-12-20', '2026-12-21']);

  const series = buildAttendanceTrendSeries(dates, [
    { att_date: '2026-12-20', status: 'present', cnt: 18 },
    { att_date: '2026-12-20', status: 'late', cnt: 2 },
    { att_date: '2026-12-20', status: 'absent', cnt: 5 },
  ]);
  assert.equal(series[0].rate, null);
  assert.equal(series[1].present, 20);
  assert.equal(series[1].absent, 5);
  assert.equal(series[1].total, 25);
  assert.equal(series[1].rate, 80);
  assert.equal(series[2].total, 0);
});
