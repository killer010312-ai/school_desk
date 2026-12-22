import { Router } from 'express';
import { buildAttendanceTrendSeries, getLastNDates } from '../../shared/siteContent.ts';
import { calculateFeeStatus } from '../../shared/validators.ts';
import { type AuthRequest, requireAuth, requirePermission } from '../auth.ts';
import {
  broadcastNotificationToRole,
  createNotification,
  getDb,
  recordAuditLog,
} from '../db.ts';
import { resolveUploadPath, saveBase64Upload } from '../security.ts';
import { buildWardenDashboardPayload } from './wardenRoutes.ts';

export function createOperationsRouter(): Router {
  const router = Router();

  // ---------------- REAL-TIME DATABASE DASHBOARD ----------------
  router.get('/dashboard', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const today = new Date().toISOString().slice(0, 10);

    const count = (sql: string, ...args: Array<string | number>): number => {
      const r = db.prepare(sql).get(...args) as { cnt: number } | undefined;
      return Number(r?.cnt ?? 0);
    };

    if (user.portal === 'warden' || user.roleKey === 'hostel_warden') {
      res.json(buildWardenDashboardPayload(user));
      return;
    }

    if (user.roleKey === 'student' && user.linkedStudentId) {
      const sid = user.linkedStudentId;
      const stu = db
        .prepare(
          `SELECT s.full_name, s.admission_no, s.roll_no, s.class_id, c.name AS class_name, sec.name AS section_name
           FROM students s
           LEFT JOIN classes c ON c.id = s.class_id
           LEFT JOIN sections sec ON sec.id = s.section_id
           WHERE s.id = ?`,
        )
        .get(sid) as Record<string, unknown> | undefined;

      const attTotal = count("SELECT COUNT(*) AS cnt FROM attendance WHERE subject_type='student' AND subject_id=?", sid);
      const attPresent = count("SELECT COUNT(*) AS cnt FROM attendance WHERE subject_type='student' AND subject_id=? AND status IN ('present','late')", sid);
      const pendingHomework = stu?.['class_id']
        ? count(
            `SELECT COUNT(*) AS cnt FROM homework h
             WHERE h.class_id = ? AND NOT EXISTS (
               SELECT 1 FROM homework_submissions hs WHERE hs.homework_id = h.id AND hs.student_id = ?
             )`,
            Number(stu['class_id']),
            sid,
          )
        : 0;
      const notebookCount = count('SELECT COUNT(*) AS cnt FROM notebooks WHERE owner_user_id = ?', user.id);
      const announcements = db
        .prepare("SELECT id, title, priority, created_at FROM announcements WHERE audience IN ('all','students') ORDER BY created_at DESC LIMIT 5")
        .all();
      const events = db
        .prepare('SELECT id, title, event_date, start_time, location FROM school_events WHERE event_date >= ? ORDER BY event_date ASC LIMIT 5')
        .all(today);
      const recentResults = db
        .prepare(
          `SELECT r.overall_grade, r.percentage, e.title AS exam_title
           FROM results r JOIN examinations e ON e.id = r.exam_id
           WHERE r.student_id = ? ORDER BY r.published_at DESC LIMIT 4`,
        )
        .all(sid);

      res.json({
        portal: 'student',
        student: stu ?? null,
        stats: {
          attendanceDays: attTotal,
          attendanceRate: attTotal > 0 ? Math.round((attPresent / attTotal) * 1000) / 10 : null,
          pendingHomework,
          notebookCount,
          upcomingExams: count("SELECT COUNT(*) AS cnt FROM examinations WHERE status IN ('scheduled','in_progress')"),
        },
        announcements,
        events,
        recentResults,
      });
      return;
    }

    if (user.roleKey === 'teacher' && user.linkedTeacherId) {
      const tid = user.linkedTeacherId;
      const assignedClasses = count('SELECT COUNT(DISTINCT class_id) AS cnt FROM teacher_assignments WHERE teacher_id = ?', tid);
      const assignedSubjects = count('SELECT COUNT(DISTINCT subject_id) AS cnt FROM teacher_assignments WHERE teacher_id = ?', tid);
      const assignedStudents = count(
        `SELECT COUNT(*) AS cnt FROM students
         WHERE deleted_at IS NULL AND class_id IN (SELECT DISTINCT class_id FROM teacher_assignments WHERE teacher_id = ?)`,
        tid,
      );
      const pendingReviews = count(
        `SELECT COUNT(*) AS cnt FROM homework_submissions hs
         JOIN homework h ON h.id = hs.homework_id
         WHERE hs.status = 'submitted' AND (h.created_by_user_id = ? OR h.class_id IN (SELECT class_id FROM teacher_assignments WHERE teacher_id = ?))`,
        user.id,
        tid,
      );
      const myTasks = count("SELECT COUNT(*) AS cnt FROM administrative_tasks WHERE assigned_to_user_id = ? AND status != 'completed'", user.id);
      const announcements = db
        .prepare("SELECT id, title, priority, created_at FROM announcements WHERE audience IN ('all','teachers','staff') ORDER BY created_at DESC LIMIT 5")
        .all();
      const events = db
        .prepare('SELECT id, title, event_date, start_time, location FROM school_events WHERE event_date >= ? ORDER BY event_date ASC LIMIT 5')
        .all(today);

      res.json({
        portal: 'teacher',
        stats: {
          assignedClasses,
          assignedSubjects,
          assignedStudents,
          pendingReviews,
          myTasks,
          upcomingExams: count("SELECT COUNT(*) AS cnt FROM examinations WHERE status IN ('scheduled','in_progress')"),
        },
        announcements,
        events,
      });
      return;
    }

    // School Office / Staff Hub dashboard (100% real SQL queries)
    const feeTotals = db
      .prepare('SELECT COALESCE(SUM(paid_amount), 0) AS collected, COALESCE(SUM(MAX(0, amount - discount_amount - paid_amount)), 0) AS outstanding FROM fees')
      .get() as { collected: number; outstanding: number };

    const studentAttTodayTotal = count("SELECT COUNT(*) AS cnt FROM attendance WHERE subject_type='student' AND att_date=?", today);
    const studentAttTodayPresent = count("SELECT COUNT(*) AS cnt FROM attendance WHERE subject_type='student' AND att_date=? AND status IN ('present','late')", today);
    const studentsAbsentToday = count("SELECT COUNT(*) AS cnt FROM attendance WHERE subject_type='student' AND att_date=? AND status='absent'", today);
    const teacherAttTodayPresent = count("SELECT COUNT(*) AS cnt FROM attendance WHERE subject_type='teacher' AND att_date=? AND status IN ('present','late')", today);

    const recentActivity = db
      .prepare('SELECT id, user_name, action, entity_type, details, created_at FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 8')
      .all();
    const upcomingEvents = db
      .prepare('SELECT id, title, event_date, start_time, location FROM school_events WHERE event_date >= ? ORDER BY event_date ASC LIMIT 5')
      .all(today);
    const pendingTasks = db
      .prepare("SELECT id, title, priority, due_date, status FROM administrative_tasks WHERE status != 'completed' ORDER BY due_date ASC LIMIT 5")
      .all();
    const announcements = db
      .prepare('SELECT id, title, priority, audience, created_at FROM announcements ORDER BY created_at DESC LIMIT 5')
      .all();

    res.json({
      portal: user.portal,
      stats: {
        totalStudents: count('SELECT COUNT(*) AS cnt FROM students WHERE deleted_at IS NULL'),
        totalTeachers: count('SELECT COUNT(*) AS cnt FROM teachers WHERE deleted_at IS NULL'),
        totalStaff: count('SELECT COUNT(*) AS cnt FROM staff WHERE deleted_at IS NULL'),
        totalClasses: count('SELECT COUNT(*) AS cnt FROM classes WHERE is_archived = 0'),
        totalSections: count('SELECT COUNT(*) AS cnt FROM sections WHERE is_archived = 0'),
        totalSubjects: count('SELECT COUNT(*) AS cnt FROM subjects WHERE is_archived = 0'),
        todayAttendanceRate: studentAttTodayTotal > 0 ? Math.round((studentAttTodayPresent / studentAttTodayTotal) * 1000) / 10 : null,
        todayAttendanceCount: studentAttTodayTotal,
        studentsAbsentToday,
        teacherPresentToday: teacherAttTodayPresent,
        pendingAdmissions: count("SELECT COUNT(*) AS cnt FROM enquiries WHERE enquiry_type='Admission' AND status != 'resolved'"),
        feeCollected: Number(feeTotals.collected || 0),
        feeOutstanding: Number(feeTotals.outstanding || 0),
        upcomingExams: count("SELECT COUNT(*) AS cnt FROM examinations WHERE status IN ('scheduled','in_progress')"),
        pendingTasksCount: count("SELECT COUNT(*) AS cnt FROM administrative_tasks WHERE status != 'completed'"),
        libraryBooks: count('SELECT COALESCE(SUM(total_copies), 0) AS cnt FROM library_books'),
        activeLoans: count("SELECT COUNT(*) AS cnt FROM library_transactions WHERE status = 'issued'"),
        vehicles: count('SELECT COUNT(*) AS cnt FROM vehicles'),
        openVisitors: count('SELECT COUNT(*) AS cnt FROM visitors WHERE check_out_at IS NULL'),
        openTickets: count("SELECT COUNT(*) AS cnt FROM it_tickets WHERE status != 'resolved'"),
        hostelCount: count('SELECT COUNT(*) AS cnt FROM hostels'),
        hostelTotalBeds: count('SELECT COALESCE(SUM(capacity), 0) AS cnt FROM hostel_rooms'),
        hostelOccupiedBeds: count("SELECT COUNT(*) AS cnt FROM hostel_allocations ha JOIN students s ON s.id = ha.student_id AND s.deleted_at IS NULL WHERE ha.status = 'active'"),
        hostelAbsentToday: count("SELECT COUNT(DISTINCT student_id) AS cnt FROM hostel_attendance WHERE att_date = ? AND status = 'absent'", today),
        hostelPendingLeaves: count("SELECT COUNT(*) AS cnt FROM hostel_leave_requests WHERE status = 'pending'"),
        hostelEscalatedItems: count('SELECT COUNT(*) AS cnt FROM hostel_complaints WHERE escalated_to_admin = 1 AND status != \'resolved\'') + count('SELECT COUNT(*) AS cnt FROM hostel_incidents WHERE escalated_to_principal = 1'),
        hostelPendingReports: count("SELECT COUNT(*) AS cnt FROM warden_daily_reports WHERE status = 'submitted'"),
      },
      recentActivity,
      upcomingEvents,
      pendingTasks,
      announcements,
      attendanceTrend: buildAttendanceTrendSeries(
        getLastNDates(7, today),
        db
          .prepare(
            `SELECT att_date, status, COUNT(*) AS cnt
             FROM attendance
             WHERE subject_type = 'student' AND att_date >= ?
             GROUP BY att_date, status`,
          )
          .all(getLastNDates(7, today)[0]) as Array<{ att_date: string; status: string; cnt: number }>,
      ),
      hostelAttendanceTrend: buildAttendanceTrendSeries(
        getLastNDates(7, today),
        db
          .prepare(
            `SELECT att_date, status, COUNT(*) AS cnt
             FROM hostel_attendance
             WHERE att_date >= ?
             GROUP BY att_date, status`,
          )
          .all(getLastNDates(7, today)[0]) as Array<{ att_date: string; status: string; cnt: number }>,
      ),
      classDistribution: db
        .prepare(
          `SELECT c.id, c.name, COUNT(s.id) AS student_count
           FROM classes c
           LEFT JOIN students s ON s.class_id = c.id AND s.deleted_at IS NULL
           WHERE c.is_archived = 0
           GROUP BY c.id, c.name
           ORDER BY student_count DESC, c.name ASC
           LIMIT 8`,
        )
        .all(),
    });
  });

  // ---------------- FEES & FINANCE ----------------
  router.get('/fees/categories', requireAuth, requirePermission('fees', 'read'), (_req, res) => {
    const rows = getDb().prepare('SELECT * FROM fee_categories ORDER BY name ASC').all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        name: r['name'],
        description: r['description'],
        defaultAmount: r['default_amount'],
        frequency: r['frequency'],
      })),
    );
  });

  router.post('/fees/categories', requireAuth, requirePermission('fees', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b['name'] || '').trim()) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    try {
      const r = getDb()
        .prepare('INSERT INTO fee_categories (name, description, default_amount, frequency) VALUES (?, ?, ?, ?)')
        .run(String(b['name']).trim(), String(b['description'] || '').trim(), Number(b['defaultAmount'] || 0), String(b['frequency'] || 'Term'));
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'Fee category already exists.' });
    }
  });

  router.get('/fees', requireAuth, requirePermission('fees', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    let sql = `
      SELECT f.*, s.full_name AS student_name, s.admission_no, c.name AS class_name
      FROM fees f
      JOIN students s ON s.id = f.student_id
      LEFT JOIN classes c ON c.id = s.class_id
    `;
    const params: number[] = [];
    if (user.roleKey === 'student' && user.linkedStudentId) {
      sql += ' WHERE f.student_id = ?';
      params.push(user.linkedStudentId);
    }
    sql += ' ORDER BY f.created_at DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        invoiceNo: r['invoice_no'],
        studentId: r['student_id'],
        studentName: r['student_name'],
        admissionNo: r['admission_no'],
        className: r['class_name'] ?? '',
        categoryId: r['category_id'],
        categoryName: r['category_name'],
        title: r['title'],
        amount: r['amount'],
        discountAmount: r['discount_amount'],
        discountReason: r['discount_reason'],
        paidAmount: r['paid_amount'],
        dueDate: r['due_date'],
        status: r['status'],
        createdAt: r['created_at'],
      })),
    );
  });

  router.post('/fees', requireAuth, requirePermission('fees', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const studentId = Number(b['studentId']);
    const amount = Number(b['amount']);
    const discountAmount = Number(b['discountAmount'] || 0);
    const dueDate = String(b['dueDate'] || '');

    if (!studentId || !String(b['title'] || '').trim() || Number.isNaN(amount) || amount < 0 || !dueDate) {
      res.status(400).json({ error: 'Student, fee title, amount, and due date are required.' });
      return;
    }

    const invoiceNo = `INV-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
    const status = calculateFeeStatus(amount, discountAmount, 0, dueDate);
    const r = db
      .prepare(
        `INSERT INTO fees (invoice_no, student_id, category_id, category_name, title, amount, discount_amount, discount_reason, paid_amount, due_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        invoiceNo,
        studentId,
        b['categoryId'] ? Number(b['categoryId']) : null,
        String(b['categoryName'] || 'Tuition'),
        String(b['title']).trim(),
        amount,
        discountAmount,
        String(b['discountReason'] || '').trim(),
        dueDate,
        status,
      );

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'FEE_CREATED',
      entityType: 'fees',
      entityId: Number(r.lastInsertRowid),
      details: `Issued invoice ${invoiceNo} (${amount})`,
    });
    res.status(201).json({ id: Number(r.lastInsertRowid), invoiceNo });
  });

  router.post('/fees/:id/payments', requireAuth, requirePermission('fees', 'write'), (req: AuthRequest, res) => {
    const db = getDb();
    const feeId = Number(req.params['id']);
    const { amount, paymentMethod = 'Cash', referenceNo = '', notes = '' } = req.body as Record<string, unknown>;
    const payAmt = Number(amount);

    const fee = db.prepare('SELECT * FROM fees WHERE id = ?').get(feeId) as Record<string, unknown> | undefined;
    if (!fee) {
      res.status(404).json({ error: 'Fee invoice not found.' });
      return;
    }
    if (Number.isNaN(payAmt) || payAmt <= 0) {
      res.status(400).json({ error: 'Enter a positive payment amount.' });
      return;
    }

    const newPaid = Number(fee['paid_amount']) + payAmt;
    const status = calculateFeeStatus(
      Number(fee['amount']),
      Number(fee['discount_amount']),
      newPaid,
      String(fee['due_date']),
    );
    const receiptNo = `RCP-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;

    db.exec('BEGIN IMMEDIATE;');
    try {
      const pRes = db
        .prepare(
          `INSERT INTO payments (fee_id, student_id, receipt_no, amount, payment_method, reference_no, notes, recorded_by_user_id, recorded_by_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          feeId,
          Number(fee['student_id']),
          receiptNo,
          payAmt,
          String(paymentMethod),
          String(referenceNo).trim(),
          String(notes).trim(),
          req.authUser!.id,
          req.authUser!.fullName,
        );
      db.prepare('INSERT INTO receipts (payment_id, receipt_no) VALUES (?, ?)').run(Number(pRes.lastInsertRowid), receiptNo);
      db.prepare('UPDATE fees SET paid_amount = ?, status = ? WHERE id = ?').run(newPaid, status, feeId);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to record payment.' });
      return;
    }

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'PAYMENT_RECORDED',
      entityType: 'fees',
      entityId: feeId,
      details: `Recorded offline payment ${receiptNo} (${payAmt}, ${String(paymentMethod)})`,
    });
    res.status(201).json({ receiptNo, status });
  });

  router.get('/payments', requireAuth, requirePermission('fees', 'read'), (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT p.*, s.full_name AS student_name
         FROM payments p JOIN students s ON s.id = p.student_id
         ORDER BY p.paid_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        feeId: r['fee_id'],
        studentId: r['student_id'],
        studentName: r['student_name'],
        receiptNo: r['receipt_no'],
        amount: r['amount'],
        paymentMethod: r['payment_method'],
        referenceNo: r['reference_no'],
        paidAt: r['paid_at'],
        recordedByName: r['recorded_by_name'],
        notes: r['notes'],
      })),
    );
  });

  router.delete('/fees/:id', requireAuth, requirePermission('fees', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM fees WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- LIBRARY ----------------
  router.get('/library/books', requireAuth, requirePermission('library', 'read'), (_req, res) => {
    const rows = getDb().prepare('SELECT * FROM library_books ORDER BY title ASC').all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        isbn: r['isbn'],
        title: r['title'],
        author: r['author'],
        category: r['category'],
        shelfLocation: r['shelf_location'],
        totalCopies: r['total_copies'],
        availableCopies: r['available_copies'],
      })),
    );
  });

  router.post('/library/books', requireAuth, requirePermission('library', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b['title'] || '').trim()) {
      res.status(400).json({ error: 'Book title is required.' });
      return;
    }
    const copies = Math.max(1, Number(b['totalCopies'] || 1));
    const r = getDb()
      .prepare(
        'INSERT INTO library_books (isbn, title, author, category, shelf_location, total_copies, available_copies) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        String(b['isbn'] || '').trim(),
        String(b['title']).trim(),
        String(b['author'] || '').trim(),
        String(b['category'] || 'General').trim(),
        String(b['shelfLocation'] || '').trim(),
        copies,
        copies,
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.delete('/library/books/:id', requireAuth, requirePermission('library', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM library_books WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  router.get('/library/transactions', requireAuth, requirePermission('library', 'read'), (_req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const rows = getDb()
      .prepare(
        `SELECT lt.*, b.title AS book_title
         FROM library_transactions lt JOIN library_books b ON b.id = lt.book_id
         ORDER BY lt.issued_at DESC, lt.id DESC`,
      )
      .all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        bookId: r['book_id'],
        bookTitle: r['book_title'],
        borrowerName: r['borrower_name'],
        borrowerType: r['borrower_type'],
        borrowerRefId: r['borrower_ref_id'],
        issuedAt: r['issued_at'],
        dueDate: r['due_date'],
        returnedAt: r['returned_at'],
        status: r['status'] === 'issued' && String(r['due_date']) < today ? 'overdue' : r['status'],
      })),
    );
  });

  router.post('/library/issue', requireAuth, requirePermission('library', 'write'), (req, res) => {
    const db = getDb();
    const b = req.body as Record<string, unknown>;
    const bookId = Number(b['bookId']);
    const book = db.prepare('SELECT available_copies FROM library_books WHERE id = ?').get(bookId) as { available_copies: number } | undefined;
    if (!book || book.available_copies < 1) {
      res.status(400).json({ error: 'No available copies of this book.' });
      return;
    }
    db.exec('BEGIN IMMEDIATE;');
    try {
      const r = db
        .prepare(
          'INSERT INTO library_transactions (book_id, borrower_name, borrower_type, borrower_ref_id, due_date, status) VALUES (?, ?, ?, ?, ?, \'issued\')',
        )
        .run(bookId, String(b['borrowerName'] || '').trim(), String(b['borrowerType'] || 'student'), b['borrowerRefId'] ? Number(b['borrowerRefId']) : null, String(b['dueDate'] || ''));
      db.prepare('UPDATE library_books SET available_copies = available_copies - 1 WHERE id = ?').run(bookId);
      db.exec('COMMIT;');
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to issue book.' });
    }
  });

  router.post('/library/transactions/:id/return', requireAuth, requirePermission('library', 'write'), (req, res) => {
    const db = getDb();
    const txId = Number(req.params['id']);
    const tx = db.prepare('SELECT book_id, status FROM library_transactions WHERE id = ?').get(txId) as { book_id: number; status: string } | undefined;
    if (!tx || tx.status === 'returned') {
      res.status(400).json({ error: 'Transaction not active.' });
      return;
    }
    db.exec('BEGIN IMMEDIATE;');
    db.prepare("UPDATE library_transactions SET status = 'returned', returned_at = date('now') WHERE id = ?").run(txId);
    db.prepare('UPDATE library_books SET available_copies = MIN(total_copies, available_copies + 1) WHERE id = ?').run(tx.book_id);
    db.exec('COMMIT;');
    res.json({ ok: true });
  });

  // ---------------- TRANSPORT ----------------
  router.get('/transport/drivers', requireAuth, requirePermission('transport', 'read'), (_req, res) => {
    const rows = getDb().prepare('SELECT * FROM drivers ORDER BY full_name ASC').all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        fullName: r['full_name'],
        licenseNumber: r['license_number'],
        licenseExpiry: r['license_expiry'],
        phone: r['phone'],
        status: r['status'],
      })),
    );
  });

  router.post('/transport/drivers', requireAuth, requirePermission('transport', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    try {
      const r = getDb()
        .prepare('INSERT INTO drivers (full_name, license_number, license_expiry, phone, status) VALUES (?, ?, ?, ?, ?)')
        .run(String(b['fullName'] || '').trim(), String(b['licenseNumber'] || '').trim(), String(b['licenseExpiry'] || ''), String(b['phone'] || '').trim(), 'active');
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'Driver license number already exists.' });
    }
  });

  router.get('/transport/vehicles', requireAuth, requirePermission('transport', 'read'), (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT v.*, d.full_name AS driver_name FROM vehicles v LEFT JOIN drivers d ON d.id = v.driver_id ORDER BY v.vehicle_number ASC`,
      )
      .all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        vehicleNumber: r['vehicle_number'],
        vehicleType: r['vehicle_type'],
        capacity: r['capacity'],
        driverId: r['driver_id'],
        driverName: r['driver_name'] ?? null,
        insuranceExpiry: r['insurance_expiry'],
        fitnessExpiry: r['fitness_expiry'],
        status: r['status'],
      })),
    );
  });

  router.post('/transport/vehicles', requireAuth, requirePermission('transport', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    try {
      const r = getDb()
        .prepare('INSERT INTO vehicles (vehicle_number, vehicle_type, capacity, driver_id, insurance_expiry, fitness_expiry) VALUES (?, ?, ?, ?, ?, ?)')
        .run(String(b['vehicleNumber'] || '').trim(), String(b['vehicleType'] || 'Bus'), Number(b['capacity'] || 30), b['driverId'] ? Number(b['driverId']) : null, String(b['insuranceExpiry'] || ''), String(b['fitnessExpiry'] || ''));
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'Vehicle number already exists.' });
    }
  });

  router.get('/transport/routes', requireAuth, requirePermission('transport', 'read'), (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT tr.*, v.vehicle_number,
                (SELECT COUNT(*) FROM transport_allocations ta WHERE ta.route_id = tr.id) AS allocated_count
         FROM transport_routes tr LEFT JOIN vehicles v ON v.id = tr.vehicle_id ORDER BY tr.route_name ASC`,
      )
      .all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        routeName: r['route_name'],
        vehicleId: r['vehicle_id'],
        vehicleNumber: r['vehicle_number'] ?? null,
        stops: JSON.parse(String(r['stops_json'] || '[]')),
        departureTime: r['departure_time'],
        returnTime: r['return_time'],
        monthlyFee: r['monthly_fee'],
        allocatedCount: Number(r['allocated_count'] || 0),
      })),
    );
  });

  router.post('/transport/routes', requireAuth, requirePermission('transport', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    const stops = Array.isArray(b['stops'])
      ? b['stops']
      : String(b['stops'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    try {
      const r = getDb()
        .prepare('INSERT INTO transport_routes (route_name, vehicle_id, stops_json, departure_time, return_time, monthly_fee) VALUES (?, ?, ?, ?, ?, ?)')
        .run(String(b['routeName'] || '').trim(), b['vehicleId'] ? Number(b['vehicleId']) : null, JSON.stringify(stops), String(b['departureTime'] || '07:00'), String(b['returnTime'] || '15:30'), Number(b['monthlyFee'] || 0));
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'Route name already exists.' });
    }
  });

  router.post('/transport/allocations', requireAuth, requirePermission('transport', 'write'), (req, res) => {
    const { routeId, studentId, pickupStop = '' } = req.body as { routeId?: number; studentId?: number; pickupStop?: string };
    if (!routeId || !studentId) {
      res.status(400).json({ error: 'Route and student are required.' });
      return;
    }
    getDb()
      .prepare(
        `INSERT INTO transport_allocations (route_id, student_id, pickup_stop) VALUES (?, ?, ?)
         ON CONFLICT(student_id) DO UPDATE SET route_id = excluded.route_id, pickup_stop = excluded.pickup_stop`,
      )
      .run(routeId, studentId, pickupStop.trim());
    res.json({ ok: true });
  });

  router.delete('/transport/routes/:id', requireAuth, requirePermission('transport', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM transport_routes WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- RECEPTION / FRONT DESK ----------------
  router.get('/frontdesk/visitors', requireAuth, requirePermission('frontdesk', 'read'), (_req, res) => {
    const rows = getDb().prepare('SELECT * FROM visitors ORDER BY check_in_at DESC LIMIT 100').all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        visitorName: r['visitor_name'],
        phone: r['phone'],
        purpose: r['purpose'],
        personToMeet: r['person_to_meet'],
        badgeNo: r['badge_no'],
        notes: r['notes'],
        checkInAt: r['check_in_at'],
        checkOutAt: r['check_out_at'],
      })),
    );
  });

  router.post('/frontdesk/visitors', requireAuth, requirePermission('frontdesk', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b['visitorName'] || '').trim()) {
      res.status(400).json({ error: 'Visitor name is required.' });
      return;
    }
    const r = getDb()
      .prepare('INSERT INTO visitors (visitor_name, phone, purpose, person_to_meet, badge_no, notes) VALUES (?, ?, ?, ?, ?, ?)')
      .run(String(b['visitorName']).trim(), String(b['phone'] || '').trim(), String(b['purpose'] || '').trim(), String(b['personToMeet'] || '').trim(), String(b['badgeNo'] || '').trim(), String(b['notes'] || '').trim());
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/frontdesk/visitors/:id/checkout', requireAuth, requirePermission('frontdesk', 'write'), (req, res) => {
    getDb().prepare("UPDATE visitors SET check_out_at = datetime('now') WHERE id = ?").run(Number(req.params['id']));
    res.json({ ok: true });
  });

  router.get('/frontdesk/enquiries', requireAuth, requirePermission('frontdesk', 'read'), (_req, res) => {
    const rows = getDb().prepare('SELECT * FROM enquiries ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        callerName: r['caller_name'],
        phone: r['phone'],
        email: r['email'],
        enquiryType: r['enquiry_type'],
        message: r['message'],
        followUpDate: r['follow_up_date'],
        status: r['status'],
        createdAt: r['created_at'],
      })),
    );
  });

  router.post('/frontdesk/enquiries', requireAuth, requirePermission('frontdesk', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    const r = getDb()
      .prepare('INSERT INTO enquiries (caller_name, phone, email, enquiry_type, message, follow_up_date) VALUES (?, ?, ?, ?, ?, ?)')
      .run(String(b['callerName'] || '').trim(), String(b['phone'] || '').trim(), String(b['email'] || '').trim(), String(b['enquiryType'] || 'Admission'), String(b['message'] || '').trim(), String(b['followUpDate'] || ''));
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/frontdesk/enquiries/:id/status', requireAuth, requirePermission('frontdesk', 'write'), (req, res) => {
    getDb().prepare('UPDATE enquiries SET status = ? WHERE id = ?').run(String(req.body?.status || 'resolved'), Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- IT SUPPORT ----------------
  router.get('/it/tickets', requireAuth, requirePermission('it_support', 'read'), (_req, res) => {
    const rows = getDb().prepare('SELECT * FROM it_tickets ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        title: r['title'],
        category: r['category'],
        priority: r['priority'],
        status: r['status'],
        reportedByName: r['reported_by_name'],
        assignedToName: r['assigned_to_name'],
        resolution: r['resolution'],
        createdAt: r['created_at'],
      })),
    );
  });

  router.post('/it/tickets', requireAuth, requirePermission('it_support', 'write'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    const r = getDb()
      .prepare('INSERT INTO it_tickets (title, category, priority, reported_by_name, assigned_to_name) VALUES (?, ?, ?, ?, ?)')
      .run(String(b['title'] || '').trim(), String(b['category'] || 'Account Support'), String(b['priority'] || 'medium'), req.authUser!.fullName, String(b['assignedToName'] || '').trim());
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/it/tickets/:id', requireAuth, requirePermission('it_support', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    getDb()
      .prepare('UPDATE it_tickets SET status = ?, resolution = ? WHERE id = ?')
      .run(String(b['status'] || 'resolved'), String(b['resolution'] || '').trim(), Number(req.params['id']));
    res.json({ ok: true });
  });

  router.get('/it/assets', requireAuth, requirePermission('it_support', 'read'), (_req, res) => {
    const rows = getDb().prepare('SELECT * FROM it_assets ORDER BY asset_tag ASC').all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        assetTag: r['asset_tag'],
        name: r['name'],
        category: r['category'],
        location: r['location'],
        assignedTo: r['assigned_to'],
        condition: r['condition'],
        purchasedDate: r['purchased_date'],
      })),
    );
  });

  router.post('/it/assets', requireAuth, requirePermission('it_support', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    try {
      const r = getDb()
        .prepare('INSERT INTO it_assets (asset_tag, name, category, location, assigned_to, condition, purchased_date) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(String(b['assetTag'] || '').trim(), String(b['name'] || '').trim(), String(b['category'] || 'Computer'), String(b['location'] || '').trim(), String(b['assignedTo'] || '').trim(), String(b['condition'] || 'good'), String(b['purchasedDate'] || ''));
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'Asset tag already exists.' });
    }
  });

  // ---------------- ANNOUNCEMENTS & SCHOOL EVENTS ----------------
  router.get('/announcements', requireAuth, requirePermission('announcements', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    let sql = `
      SELECT a.*, c.name AS class_name
      FROM announcements a
      LEFT JOIN classes c ON c.id = a.class_id
      WHERE 1=1
    `;
    if (user.roleKey === 'student') {
      sql += " AND a.audience IN ('all','students','class')";
    } else if (user.roleKey === 'teacher') {
      sql += " AND a.audience IN ('all','teachers','staff','class')";
    }
    sql += ' ORDER BY a.created_at DESC';
    const rows = db.prepare(sql).all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        title: r['title'],
        body: r['body'],
        audience: r['audience'],
        classId: r['class_id'],
        className: r['class_name'] ?? null,
        priority: r['priority'],
        scheduledFor: r['scheduled_for'],
        publishedByName: r['published_by_name'],
        createdAt: r['created_at'],
      })),
    );
  });

  router.post('/announcements', requireAuth, requirePermission('announcements', 'write'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b['title'] || '').trim() || !String(b['body'] || '').trim()) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const audience = String(b['audience'] || 'all');
    const r = getDb()
      .prepare(
        `INSERT INTO announcements (title, body, audience, class_id, priority, scheduled_for, published_by_user_id, published_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        String(b['title']).trim(),
        String(b['body']).trim(),
        audience,
        b['classId'] ? Number(b['classId']) : null,
        String(b['priority'] || 'normal'),
        b['scheduledFor'] ? String(b['scheduledFor']) : null,
        req.authUser!.id,
        req.authUser!.fullName,
      );
    if (audience === 'all' || audience === 'students') {
      broadcastNotificationToRole('student', 'Announcement', String(b['title']).trim(), 'announcement');
    }
    if (audience === 'all' || audience === 'teachers') {
      broadcastNotificationToRole('teacher', 'Announcement', String(b['title']).trim(), 'announcement');
    }
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.delete('/announcements/:id', requireAuth, requirePermission('announcements', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM announcements WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  router.get('/events', requireAuth, (_req, res) => {
    const rows = getDb().prepare('SELECT * FROM school_events ORDER BY event_date ASC').all() as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r['id'],
        title: r['title'],
        description: r['description'],
        eventDate: r['event_date'],
        startTime: r['start_time'],
        endTime: r['end_time'],
        location: r['location'],
        category: r['category'],
      })),
    );
  });

  router.post('/events', requireAuth, requirePermission('announcements', 'write'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b['title'] || '').trim() || !b['eventDate']) {
      res.status(400).json({ error: 'Event title and date are required.' });
      return;
    }
    const r = getDb()
      .prepare('INSERT INTO school_events (title, description, event_date, start_time, end_time, location, category) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(String(b['title']).trim(), String(b['description'] || '').trim(), String(b['eventDate']), String(b['startTime'] || '09:00'), String(b['endTime'] || '11:00'), String(b['location'] || '').trim(), String(b['category'] || 'Academic'));
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.delete('/events/:id', requireAuth, requirePermission('announcements', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM school_events WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- TASKS ----------------
  router.get('/tasks', requireAuth, requirePermission('tasks', 'read'), (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const isOffice = ['super_admin', 'school_admin', 'principal', 'vice_principal'].includes(user.roleKey);
    const rows = db
      .prepare(
        `SELECT t.*, u.full_name AS assigned_to_name,
                (SELECT COUNT(*) FROM task_comments tc WHERE tc.task_id = t.id) AS comment_count
         FROM administrative_tasks t
         LEFT JOIN users u ON u.id = t.assigned_to_user_id
         ${isOffice ? '' : 'WHERE t.assigned_to_user_id = ? OR t.created_by_user_id = ?'}
         ORDER BY CASE t.status WHEN 'completed' THEN 1 ELSE 0 END ASC, t.due_date ASC, t.id DESC`,
      )
      .all(...(isOffice ? [] : [user.id, user.id])) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: r['id'],
        title: r['title'],
        description: r['description'],
        assignedToUserId: r['assigned_to_user_id'],
        assignedToName: r['assigned_to_name'] ?? 'Unassigned',
        priority: r['priority'],
        status: r['status'],
        dueDate: r['due_date'],
        createdByName: r['created_by_name'],
        createdAt: r['created_at'],
        commentCount: Number(r['comment_count'] || 0),
      })),
    );
  });

  router.post('/tasks', requireAuth, requirePermission('tasks', 'write'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b['title'] || '').trim()) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    const assignee = b['assignedToUserId'] ? Number(b['assignedToUserId']) : null;
    const r = getDb()
      .prepare(
        `INSERT INTO administrative_tasks (title, description, assigned_to_user_id, priority, status, due_date, created_by_user_id, created_by_name)
         VALUES (?, ?, ?, ?, 'todo', ?, ?, ?)`,
      )
      .run(String(b['title']).trim(), String(b['description'] || '').trim(), assignee, String(b['priority'] || 'medium'), String(b['dueDate'] || ''), req.authUser!.id, req.authUser!.fullName);
    if (assignee) {
      createNotification({
        userId: assignee,
        title: 'Task Assigned',
        message: String(b['title']).trim(),
        category: 'task',
      });
    }
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.patch('/tasks/:id/status', requireAuth, requirePermission('tasks', 'write'), (req, res) => {
    getDb()
      .prepare("UPDATE administrative_tasks SET status = ?, updated_at = datetime('now') WHERE id = ?")
      .run(String(req.body?.status || 'todo'), Number(req.params['id']));
    res.json({ ok: true });
  });

  router.get('/tasks/:id/comments', requireAuth, requirePermission('tasks', 'read'), (req, res) => {
    const rows = getDb()
      .prepare('SELECT id, author_name, comment_text, created_at FROM task_comments WHERE task_id = ? ORDER BY created_at ASC')
      .all(Number(req.params['id']));
    res.json(rows);
  });

  router.post('/tasks/:id/comments', requireAuth, requirePermission('tasks', 'write'), (req: AuthRequest, res) => {
    const text = String(req.body?.commentText || '').trim();
    if (!text) {
      res.status(400).json({ error: 'Comment cannot be empty.' });
      return;
    }
    getDb()
      .prepare('INSERT INTO task_comments (task_id, author_name, comment_text) VALUES (?, ?, ?)')
      .run(Number(req.params['id']), req.authUser!.fullName, text);
    res.status(201).json({ ok: true });
  });

  router.delete('/tasks/:id', requireAuth, requirePermission('tasks', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM administrative_tasks WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  // ---------------- SECURE FILE UPLOADS & DOWNLOADS ----------------
  router.post('/uploads', requireAuth, (req: AuthRequest, res) => {
    const { originalName, mimeType, base64Data, entityType, entityId } = req.body as {
      originalName?: string;
      mimeType?: string;
      base64Data?: string;
      entityType?: string;
      entityId?: number;
    };
    if (!originalName || !base64Data || !entityType || !entityId) {
      res.status(400).json({ error: 'Missing file payload or target record.' });
      return;
    }
    try {
      const saved = saveBase64Upload({ originalName, mimeType: mimeType || 'application/octet-stream', base64Data });
      const r = getDb()
        .prepare(
          `INSERT INTO documents (stored_name, original_name, mime_type, size_bytes, entity_type, entity_id, uploaded_by_user_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(saved.storedName, originalName, saved.safeMime, saved.sizeBytes, entityType, Number(entityId), req.authUser!.id);
      res.status(201).json({
        id: Number(r.lastInsertRowid),
        originalName,
        mimeType: saved.safeMime,
        sizeBytes: saved.sizeBytes,
        entityType,
        entityId: Number(entityId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'File upload failed.' });
    }
  });

  router.get('/files/:id', requireAuth, (req, res) => {
    const doc = getDb()
      .prepare('SELECT stored_name, original_name, mime_type FROM documents WHERE id = ?')
      .get(Number(req.params['id'])) as { stored_name: string; original_name: string; mime_type: string } | undefined;
    if (!doc) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const filePath = resolveUploadPath(doc.stored_name);
    if (!filePath) {
      res.status(404).json({ error: 'Stored file unavailable.' });
      return;
    }
    res.setHeader('Content-Type', doc.mime_type);
    res.setHeader('Content-Disposition', `attachment; filename="${doc.original_name.replace(/"/g, '')}"`);
    res.sendFile(filePath);
  });

  // ---------------- REPORTS ----------------
  router.get('/reports/:type', requireAuth, requirePermission('reports', 'read'), (req, res) => {
    const db = getDb();
    const type = String(req.params['type']);
    let columns: string[] = [];
    let rows: Array<Array<string | number>> = [];

    if (type === 'students' || type === 'admissions') {
      columns = ['Admission No', 'Roll No', 'Full Name', 'Class', 'Section', 'Guardian', 'Phone', 'Admission Date', 'Status'];
      const data = db
        .prepare(
          `SELECT s.admission_no, s.roll_no, s.full_name, c.name AS cls, sec.name AS sec, s.guardian_name, s.guardian_phone, s.admission_date, s.status
           FROM students s LEFT JOIN classes c ON c.id = s.class_id LEFT JOIN sections sec ON sec.id = s.section_id
           WHERE s.deleted_at IS NULL ORDER BY s.admission_date DESC`,
        )
        .all() as Array<Record<string, unknown>>;
      rows = data.map((r) => [
        String(r['admission_no']), String(r['roll_no'] || ''), String(r['full_name']),
        String(r['cls'] || ''), String(r['sec'] || ''), String(r['guardian_name'] || ''),
        String(r['guardian_phone'] || ''), String(r['admission_date'] || ''), String(r['status']),
      ]);
    } else if (type === 'teachers') {
      columns = ['Employee ID', 'Name', 'Email', 'Qualification', 'Specialization', 'Experience (Yrs)', 'Status'];
      const data = db.prepare('SELECT * FROM teachers WHERE deleted_at IS NULL ORDER BY full_name ASC').all() as Array<Record<string, unknown>>;
      rows = data.map((r) => [
        String(r['employee_id']), String(r['full_name']), String(r['email']),
        String(r['qualification']), String(r['specialization']), Number(r['experience_years'] || 0), String(r['status']),
      ]);
    } else if (type === 'staff') {
      columns = ['Employee ID', 'Name', 'Role', 'Department', 'Category', 'Shift', 'Status'];
      const data = db.prepare('SELECT st.*, r.label AS role_label FROM staff st LEFT JOIN roles r ON r.role_key = st.role_key WHERE st.deleted_at IS NULL ORDER BY st.full_name ASC').all() as Array<Record<string, unknown>>;
      rows = data.map((r) => [
        String(r['employee_id']), String(r['full_name']), String(r['role_label'] || r['role_key']),
        String(r['department']), String(r['category']), String(r['shift']), String(r['status']),
      ]);
    } else if (type === 'attendance') {
      columns = ['Date', 'Type', 'Subject ID', 'Status', 'Remarks', 'Marked By'];
      const data = db.prepare('SELECT * FROM attendance ORDER BY att_date DESC LIMIT 500').all() as Array<Record<string, unknown>>;
      rows = data.map((r) => [
        String(r['att_date']), String(r['subject_type']), Number(r['subject_id']),
        String(r['status']), String(r['remarks'] || ''), String(r['marked_by_name']),
      ]);
    } else if (type === 'fees') {
      columns = ['Invoice No', 'Student', 'Category', 'Title', 'Amount', 'Discount', 'Paid', 'Due Date', 'Status'];
      const data = db.prepare('SELECT f.*, s.full_name FROM fees f JOIN students s ON s.id = f.student_id ORDER BY f.due_date DESC').all() as Array<Record<string, unknown>>;
      rows = data.map((r) => [
        String(r['invoice_no']), String(r['full_name']), String(r['category_name']), String(r['title']),
        Number(r['amount']), Number(r['discount_amount']), Number(r['paid_amount']), String(r['due_date']), String(r['status']),
      ]);
    } else if (type === 'exams') {
      columns = ['Exam', 'Student', 'Total Obtained', 'Max Marks', 'Percentage', 'Grade', 'Passed'];
      const data = db
        .prepare('SELECT r.*, e.title, s.full_name FROM results r JOIN examinations e ON e.id = r.exam_id JOIN students s ON s.id = r.student_id ORDER BY r.published_at DESC')
        .all() as Array<Record<string, unknown>>;
      rows = data.map((r) => [
        String(r['title']), String(r['full_name']), Number(r['total_obtained']), Number(r['total_max']),
        `${r['percentage']}%`, String(r['overall_grade']), r['passed'] === 1 ? 'Yes' : 'No',
      ]);
    } else if (type === 'homework') {
      columns = ['Title', 'Class', 'Due Date', 'Max Marks', 'Submissions', 'Created By'];
      const data = db
        .prepare(
          `SELECT h.*, c.name AS cls, (SELECT COUNT(*) FROM homework_submissions hs WHERE hs.homework_id = h.id) AS subs
           FROM homework h JOIN classes c ON c.id = h.class_id ORDER BY h.due_date DESC`,
        )
        .all() as Array<Record<string, unknown>>;
      rows = data.map((r) => [
        String(r['title']), String(r['cls']), String(r['due_date']), Number(r['max_marks']), Number(r['subs']), String(r['created_by_name']),
      ]);
    } else if (type === 'activity') {
      columns = ['Timestamp', 'User', 'Role', 'Action', 'Module', 'Details'];
      const data = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 300').all() as Array<Record<string, unknown>>;
      rows = data.map((r) => [
        String(r['created_at']), String(r['user_name']), String(r['user_role']),
        String(r['action']), String(r['entity_type']), String(r['details']),
      ]);
    } else {
      columns = ['Class', 'Sections', 'Students'];
      const data = db
        .prepare(
          `SELECT c.name,
                  (SELECT COUNT(*) FROM sections s WHERE s.class_id = c.id AND s.is_archived = 0) AS sec_cnt,
                  (SELECT COUNT(*) FROM students st WHERE st.class_id = c.id AND st.deleted_at IS NULL) AS stu_cnt
           FROM classes c WHERE c.is_archived = 0 ORDER BY c.numeric_order ASC`,
        )
        .all() as Array<Record<string, unknown>>;
      rows = data.map((r) => [String(r['name']), Number(r['sec_cnt']), Number(r['stu_cnt'])]);
    }

    res.json({ type, columns, rows, generatedAt: new Date().toISOString() });
  });

  return router;
}
