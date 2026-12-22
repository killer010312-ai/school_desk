import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BUILT_IN_ROLES, DEFAULT_GRADING_SCALE } from '../shared/rbac.ts';

const ENV_DB_PATH = (process.env['DB_PATH'] || '').trim();
const RAW_DB_PATH =
  ENV_DB_PATH && !/^(libsql|https?|wss?):\/\//i.test(ENV_DB_PATH)
    ? ENV_DB_PATH
    : './data/schooldesk.db';
const RESOLVED_DB_PATH = path.resolve(process.cwd(), RAW_DB_PATH);
const DATA_DIR = path.dirname(RESOLVED_DB_PATH);

let dbInstance: DatabaseSync | null = null;

export function getDataDir(): string {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  return DATA_DIR;
}

export function getDbPath(): string {
  return RESOLVED_DB_PATH;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    getDataDir();
    dbInstance = new DatabaseSync(RESOLVED_DB_PATH);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    initializeSchema(dbInstance);
    ensureSystemConfig(dbInstance);
  }
  return dbInstance;
}

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      school_name TEXT NOT NULL DEFAULT 'SCHOOLDESK',
      tagline TEXT NOT NULL DEFAULT 'One School. One Connected System.',
      logo_url TEXT,
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'USD',
      working_days_json TEXT NOT NULL DEFAULT '["Monday","Tuesday","Wednesday","Thursday","Friday"]',
      school_start_time TEXT NOT NULL DEFAULT '08:00',
      school_end_time TEXT NOT NULL DEFAULT '15:00',
      periods_per_day INTEGER NOT NULL DEFAULT 7,
      period_duration_minutes INTEGER NOT NULL DEFAULT 45,
      low_attendance_threshold INTEGER NOT NULL DEFAULT 75,
      grading_scale_json TEXT NOT NULL DEFAULT '[]',
      active_academic_year_id INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS academic_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_key TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      portal TEXT NOT NULL DEFAULT 'staff',
      description TEXT NOT NULL DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL,
      can_read INTEGER NOT NULL DEFAULT 0,
      can_write INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (role_id, module_key)
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE,
      identifier TEXT UNIQUE,
      role_key TEXT NOT NULL REFERENCES roles(role_key),
      password_hash TEXT NOT NULL,
      login_lookup_hash TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      photo_url TEXT,
      session_version INTEGER NOT NULL DEFAULT 1,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_role_active ON users(role_key, is_active);
    CREATE INDEX IF NOT EXISTS idx_users_lookup ON users(login_lookup_hash);

    CREATE TABLE IF NOT EXISTS account_credentials (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      ciphertext_b64 TEXT NOT NULL,
      iv_b64 TEXT NOT NULL,
      auth_tag_b64 TEXT NOT NULL,
      key_fingerprint TEXT NOT NULL,
      updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      attempt_key TEXT PRIMARY KEY,
      failed_count INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      numeric_order INTEGER NOT NULL DEFAULT 0,
      academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      employee_id TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      photo_url TEXT,
      qualification TEXT NOT NULL DEFAULT '',
      specialization TEXT NOT NULL DEFAULT '',
      experience_years REAL NOT NULL DEFAULT 0,
      join_date TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      room_label TEXT NOT NULL DEFAULT '',
      capacity INTEGER NOT NULL DEFAULT 40,
      class_teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(class_id, name)
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      subject_type TEXT NOT NULL DEFAULT 'compulsory',
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      max_marks REAL NOT NULL DEFAULT 100,
      pass_marks REAL NOT NULL DEFAULT 40,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teacher_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      is_class_teacher INTEGER NOT NULL DEFAULT 0,
      weekly_periods INTEGER NOT NULL DEFAULT 5,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_ta_teacher ON teacher_assignments(teacher_id);
    CREATE INDEX IF NOT EXISTS idx_ta_class ON teacher_assignments(class_id, section_id);

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      admission_no TEXT NOT NULL UNIQUE,
      roll_no TEXT NOT NULL DEFAULT '',
      full_name TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT '',
      dob TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      blood_group TEXT NOT NULL DEFAULT '',
      photo_url TEXT,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
      guardian_name TEXT NOT NULL DEFAULT '',
      guardian_relation TEXT NOT NULL DEFAULT '',
      guardian_phone TEXT NOT NULL DEFAULT '',
      guardian_email TEXT NOT NULL DEFAULT '',
      emergency_contact TEXT NOT NULL DEFAULT '',
      previous_school TEXT NOT NULL DEFAULT '',
      admission_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id, section_id, status);

    CREATE TABLE IF NOT EXISTS guardians (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      relation TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      employee_id TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      photo_url TEXT,
      role_key TEXT NOT NULL REFERENCES roles(role_key),
      department TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Operations',
      shift TEXT NOT NULL DEFAULT 'Day',
      join_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS timetables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      day_of_week TEXT NOT NULL,
      period_no INTEGER NOT NULL,
      start_time TEXT NOT NULL DEFAULT '',
      end_time TEXT NOT NULL DEFAULT '',
      is_break INTEGER NOT NULL DEFAULT 0,
      break_label TEXT NOT NULL DEFAULT '',
      subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      room_label TEXT NOT NULL DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_timetables_class ON timetables(class_id, section_id, day_of_week);
    CREATE INDEX IF NOT EXISTS idx_timetables_teacher ON timetables(teacher_id, day_of_week);

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_type TEXT NOT NULL,
      subject_id INTEGER NOT NULL,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      att_date TEXT NOT NULL,
      period_no INTEGER,
      status TEXT NOT NULL,
      remarks TEXT NOT NULL DEFAULT '',
      marked_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      marked_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(subject_type, subject_id, att_date, period_no)
    );

    CREATE INDEX IF NOT EXISTS idx_att_date ON attendance(att_date, subject_type);

    CREATE TABLE IF NOT EXISTS notebooks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      cover_color TEXT NOT NULL DEFAULT '#1d4ed8',
      paper_style TEXT NOT NULL DEFAULT 'ruled',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notebook_pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      notebook_id INTEGER NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
      page_number INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      paper_style TEXT NOT NULL DEFAULT 'ruled',
      content_text TEXT NOT NULL DEFAULT '',
      elements_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(notebook_id, page_number)
    );

    CREATE TABLE IF NOT EXISTS notebook_strokes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      page_id INTEGER NOT NULL REFERENCES notebook_pages(id) ON DELETE CASCADE,
      stroke_order INTEGER NOT NULL,
      tool TEXT NOT NULL,
      color TEXT NOT NULL,
      size REAL NOT NULL,
      points_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_strokes_page ON notebook_strokes(page_id, stroke_order);

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stored_name TEXT NOT NULL UNIQUE,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_docs_entity ON documents(entity_type, entity_id);

    CREATE TABLE IF NOT EXISTS classwork (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by_name TEXT NOT NULL DEFAULT '',
      published_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS classwork_notes (
      classwork_id INTEGER NOT NULL REFERENCES classwork(id) ON DELETE CASCADE,
      student_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      note_text TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (classwork_id, student_user_id)
    );

    CREATE TABLE IF NOT EXISTS homework (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      due_date TEXT NOT NULL,
      max_marks REAL NOT NULL DEFAULT 10,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS homework_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      homework_id INTEGER NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      answer_text TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'submitted',
      marks REAL,
      feedback TEXT NOT NULL DEFAULT '',
      submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
      graded_at TEXT,
      graded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(homework_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS learning_resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      resource_url TEXT NOT NULL DEFAULT '',
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS examinations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      term TEXT NOT NULL DEFAULT '',
      academic_year_id INTEGER REFERENCES academic_years(id) ON DELETE SET NULL,
      start_date TEXT NOT NULL DEFAULT '',
      end_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS examination_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      exam_date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '09:00',
      end_time TEXT NOT NULL DEFAULT '12:00',
      room_label TEXT NOT NULL DEFAULT '',
      invigilator_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      max_marks REAL NOT NULL DEFAULT 100,
      pass_marks REAL NOT NULL DEFAULT 40
    );

    CREATE TABLE IF NOT EXISTS marks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      marks_obtained REAL NOT NULL,
      max_marks REAL NOT NULL DEFAULT 100,
      pass_marks REAL NOT NULL DEFAULT 40,
      grade TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      remarks TEXT NOT NULL DEFAULT '',
      entered_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(exam_id, student_id, subject_id)
    );

    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      total_obtained REAL NOT NULL,
      total_max REAL NOT NULL,
      percentage REAL NOT NULL,
      overall_grade TEXT NOT NULL,
      passed INTEGER NOT NULL DEFAULT 0,
      published_at TEXT,
      UNIQUE(exam_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS fee_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      default_amount REAL NOT NULL DEFAULT 0,
      frequency TEXT NOT NULL DEFAULT 'Term',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_no TEXT NOT NULL UNIQUE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      category_id INTEGER REFERENCES fee_categories(id) ON DELETE SET NULL,
      category_name TEXT NOT NULL,
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      discount_reason TEXT NOT NULL DEFAULT '',
      paid_amount REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fee_id INTEGER NOT NULL REFERENCES fees(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      receipt_no TEXT NOT NULL UNIQUE,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      reference_no TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      recorded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      recorded_by_name TEXT NOT NULL DEFAULT '',
      paid_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id INTEGER NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
      receipt_no TEXT NOT NULL UNIQUE,
      issued_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS library_books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      isbn TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      shelf_location TEXT NOT NULL DEFAULT '',
      total_copies INTEGER NOT NULL DEFAULT 1,
      available_copies INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS library_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,
      borrower_name TEXT NOT NULL,
      borrower_type TEXT NOT NULL DEFAULT 'student',
      borrower_ref_id INTEGER,
      issued_at TEXT NOT NULL DEFAULT (date('now')),
      due_date TEXT NOT NULL,
      returned_at TEXT,
      status TEXT NOT NULL DEFAULT 'issued'
    );

    CREATE TABLE IF NOT EXISTS drivers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      license_number TEXT NOT NULL UNIQUE,
      license_expiry TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_number TEXT NOT NULL UNIQUE,
      vehicle_type TEXT NOT NULL DEFAULT 'Bus',
      capacity INTEGER NOT NULL DEFAULT 30,
      driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
      insurance_expiry TEXT NOT NULL DEFAULT '',
      fitness_expiry TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transport_routes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_name TEXT NOT NULL UNIQUE,
      vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
      stops_json TEXT NOT NULL DEFAULT '[]',
      departure_time TEXT NOT NULL DEFAULT '07:00',
      return_time TEXT NOT NULL DEFAULT '15:30',
      monthly_fee REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transport_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_id INTEGER NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
      pickup_stop TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS visitors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      purpose TEXT NOT NULL DEFAULT '',
      person_to_meet TEXT NOT NULL DEFAULT '',
      badge_no TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      check_in_at TEXT NOT NULL DEFAULT (datetime('now')),
      check_out_at TEXT
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      caller_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      enquiry_type TEXT NOT NULL DEFAULT 'Admission',
      message TEXT NOT NULL DEFAULT '',
      follow_up_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS it_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Account Support',
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'open',
      reported_by_name TEXT NOT NULL DEFAULT '',
      assigned_to_name TEXT NOT NULL DEFAULT '',
      resolution TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS it_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_tag TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Computer',
      location TEXT NOT NULL DEFAULT '',
      assigned_to TEXT NOT NULL DEFAULT '',
      condition TEXT NOT NULL DEFAULT 'good',
      purchased_date TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'all',
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      priority TEXT NOT NULL DEFAULT 'normal',
      scheduled_for TEXT,
      published_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      published_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '09:00',
      end_time TEXT NOT NULL DEFAULT '11:00',
      location TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Academic',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);

    CREATE TABLE IF NOT EXISTS administrative_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      assigned_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'todo',
      due_date TEXT NOT NULL DEFAULT '',
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS task_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL REFERENCES administrative_tasks(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      comment_text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      user_name TEXT NOT NULL DEFAULT '',
      user_role TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

    -- ---------------- WARDEN & HOSTEL MANAGEMENT ----------------
    CREATE TABLE IF NOT EXISTS hostels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      gender_type TEXT NOT NULL DEFAULT 'boys',
      address TEXT NOT NULL DEFAULT '',
      capacity INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hostel_rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      block_name TEXT NOT NULL DEFAULT 'Main',
      floor_label TEXT NOT NULL DEFAULT 'Ground',
      room_number TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 4,
      room_type TEXT NOT NULL DEFAULT 'Dormitory',
      status TEXT NOT NULL DEFAULT 'available',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(hostel_id, block_name, room_number)
    );

    CREATE TABLE IF NOT EXISTS warden_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      warden_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      block_name TEXT NOT NULL DEFAULT '',
      floor_label TEXT NOT NULL DEFAULT '',
      can_assign_rooms INTEGER NOT NULL DEFAULT 0,
      can_approve_leave INTEGER NOT NULL DEFAULT 1,
      can_view_medical INTEGER NOT NULL DEFAULT 1,
      can_view_confidential_incidents INTEGER NOT NULL DEFAULT 0,
      assigned_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hostel_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      room_id INTEGER NOT NULL REFERENCES hostel_rooms(id) ON DELETE CASCADE,
      bed_label TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      allocated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      allocated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_medical_info (
      student_id INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
      blood_group TEXT NOT NULL DEFAULT '',
      allergies TEXT NOT NULL DEFAULT '',
      medical_conditions TEXT NOT NULL DEFAULT '',
      medications TEXT NOT NULL DEFAULT '',
      doctor_name TEXT NOT NULL DEFAULT '',
      doctor_phone TEXT NOT NULL DEFAULT '',
      emergency_instructions TEXT NOT NULL DEFAULT '',
      updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hostel_attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      room_id INTEGER REFERENCES hostel_rooms(id) ON DELETE SET NULL,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      att_date TEXT NOT NULL,
      session TEXT NOT NULL,
      status TEXT NOT NULL,
      remarks TEXT NOT NULL DEFAULT '',
      marked_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      marked_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, att_date, session)
    );

    CREATE TABLE IF NOT EXISTS hostel_leave_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      room_id INTEGER REFERENCES hostel_rooms(id) ON DELETE SET NULL,
      leave_type TEXT NOT NULL DEFAULT 'leave',
      reason TEXT NOT NULL,
      destination TEXT NOT NULL,
      departure_planned TEXT NOT NULL,
      return_planned TEXT NOT NULL,
      actual_departure TEXT,
      actual_return TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_by_name TEXT NOT NULL DEFAULT '',
      review_notes TEXT NOT NULL DEFAULT '',
      parent_notified_at TEXT,
      overdue_alert_sent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hostel_visitors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      visitor_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      relation TEXT NOT NULL DEFAULT '',
      purpose TEXT NOT NULL DEFAULT '',
      badge_no TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      approved_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_by_name TEXT NOT NULL DEFAULT '',
      check_in_at TEXT,
      check_out_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hostel_complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      room_id INTEGER REFERENCES hostel_rooms(id) ON DELETE SET NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'other',
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'pending',
      resolution TEXT NOT NULL DEFAULT '',
      escalated_to_admin INTEGER NOT NULL DEFAULT 0,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      resolved_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hostel_incidents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      room_id INTEGER REFERENCES hostel_rooms(id) ON DELETE SET NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      incident_date TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'medium',
      is_confidential INTEGER NOT NULL DEFAULT 0,
      escalated_to_principal INTEGER NOT NULL DEFAULT 0,
      action_taken TEXT NOT NULL DEFAULT '',
      reported_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reported_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hostel_maintenance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      room_id INTEGER REFERENCES hostel_rooms(id) ON DELETE SET NULL,
      area TEXT NOT NULL DEFAULT 'room',
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_property_damage INTEGER NOT NULL DEFAULT 0,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'open',
      reported_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reported_by_name TEXT NOT NULL DEFAULT '',
      resolution_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hostel_inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      room_id INTEGER REFERENCES hostel_rooms(id) ON DELETE SET NULL,
      inspection_type TEXT NOT NULL DEFAULT 'cleanliness',
      inspection_date TEXT NOT NULL,
      rating TEXT NOT NULL DEFAULT 'good',
      score INTEGER NOT NULL DEFAULT 80,
      notes TEXT NOT NULL DEFAULT '',
      inspected_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      inspected_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mess_menus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      menu_date TEXT NOT NULL,
      meal_type TEXT NOT NULL,
      items_text TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(hostel_id, menu_date, meal_type)
    );

    CREATE TABLE IF NOT EXISTS mess_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      menu_date TEXT NOT NULL,
      meal_type TEXT NOT NULL,
      entry_type TEXT NOT NULL DEFAULT 'feedback',
      rating INTEGER,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      reported_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reported_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mess_attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      meal_date TEXT NOT NULL,
      meal_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'present',
      marked_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(student_id, meal_date, meal_type)
    );

    CREATE TABLE IF NOT EXISTS warden_daily_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER NOT NULL REFERENCES hostels(id) ON DELETE CASCADE,
      report_date TEXT NOT NULL,
      morning_summary TEXT NOT NULL DEFAULT '',
      evening_summary TEXT NOT NULL DEFAULT '',
      night_roll_call_summary TEXT NOT NULL DEFAULT '',
      students_on_leave_count INTEGER NOT NULL DEFAULT 0,
      absent_count INTEGER NOT NULL DEFAULT 0,
      incidents_summary TEXT NOT NULL DEFAULT '',
      health_concerns TEXT NOT NULL DEFAULT '',
      cleanliness_status TEXT NOT NULL DEFAULT '',
      maintenance_issues TEXT NOT NULL DEFAULT '',
      observations TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      submitted_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      submitted_by_name TEXT NOT NULL DEFAULT '',
      reviewed_by_name TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hostel_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hostel_id INTEGER REFERENCES hostels(id) ON DELETE CASCADE,
      recipient_type TEXT NOT NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      recipient_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      channel TEXT NOT NULL DEFAULT 'in_app',
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      is_emergency INTEGER NOT NULL DEFAULT 0,
      sender_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      sender_name TEXT NOT NULL DEFAULT '',
      sender_role TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_hostel_rooms_hostel ON hostel_rooms(hostel_id);
    CREATE INDEX IF NOT EXISTS idx_warden_assign_user ON warden_assignments(warden_user_id);
    CREATE INDEX IF NOT EXISTS idx_hostel_alloc_hostel ON hostel_allocations(hostel_id, room_id);
    CREATE INDEX IF NOT EXISTS idx_hostel_att_date ON hostel_attendance(hostel_id, att_date, session);
    CREATE INDEX IF NOT EXISTS idx_hostel_leave_hostel ON hostel_leave_requests(hostel_id, status);
    CREATE INDEX IF NOT EXISTS idx_hostel_visitors_hostel ON hostel_visitors(hostel_id, status);
    CREATE INDEX IF NOT EXISTS idx_hostel_complaints_hostel ON hostel_complaints(hostel_id, status);
    CREATE INDEX IF NOT EXISTS idx_hostel_incidents_hostel ON hostel_incidents(hostel_id, incident_date DESC);
    CREATE INDEX IF NOT EXISTS idx_hostel_maint_hostel ON hostel_maintenance(hostel_id, status);
    CREATE INDEX IF NOT EXISTS idx_mess_menu_date ON mess_menus(hostel_id, menu_date);
    CREATE INDEX IF NOT EXISTS idx_warden_reports_date ON warden_daily_reports(hostel_id, report_date DESC);

    CREATE TABLE IF NOT EXISTS site_content (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      overview TEXT NOT NULL DEFAULT '',
      vision TEXT NOT NULL DEFAULT '',
      mission TEXT NOT NULL DEFAULT '',
      philosophy TEXT NOT NULL DEFAULT '',
      residential_life TEXT NOT NULL DEFAULT '',
      academic_excellence TEXT NOT NULL DEFAULT '',
      student_development TEXT NOT NULL DEFAULT '',
      discipline_values TEXT NOT NULL DEFAULT '',
      hero_video_url TEXT NOT NULL DEFAULT '/videos/school-campus-loop.mp4',
      contact_address TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      office_hours TEXT NOT NULL DEFAULT '',
      map_note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_facilities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Campus',
      summary TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_visible INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_highlights (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK (kind IN ('achievement', 'gallery')),
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      date_label TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      image_url TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_site_highlights_kind ON site_highlights(kind, sort_order ASC);
  `);
}

function ensureSystemConfig(db: DatabaseSync): void {
  // ONLY essential system configuration and built-in role definitions — ZERO school records.
  const existingSettings = db.prepare('SELECT id FROM school_settings WHERE id = 1').get();
  if (!existingSettings) {
    db.prepare(
      `INSERT INTO school_settings (id, school_name, tagline, grading_scale_json)
       VALUES (1, 'SCHOOLDESK', 'One School. One Connected System.', ?)`,
    ).run(JSON.stringify(DEFAULT_GRADING_SCALE));
  }

  const existingSiteContent = db.prepare('SELECT id FROM site_content WHERE id = 1').get();
  if (!existingSiteContent) {
    db.prepare('INSERT INTO site_content (id) VALUES (1)').run();
  }

  // Idempotent migration for existing databases: enforce temporary password change flow
  const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userColumns.some((c) => c.name === 'must_change_password')) {
    db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;');
  }

  const findRole = db.prepare('SELECT id FROM roles WHERE role_key = ?');
  const insertRole = db.prepare(
    'INSERT INTO roles (role_key, label, portal, description, is_system) VALUES (?, ?, ?, ?, 1)',
  );
  const upsertPerm = db.prepare(
    `INSERT OR IGNORE INTO role_permissions (role_id, module_key, can_read, can_write)
     VALUES (?, ?, ?, ?)`,
  );

  for (const roleDef of BUILT_IN_ROLES) {
    let row = findRole.get(roleDef.key) as { id: number } | undefined;
    if (!row) {
      const res = insertRole.run(roleDef.key, roleDef.label, roleDef.portal, roleDef.description);
      row = { id: Number(res.lastInsertRowid) };
    }
    for (const [modKey, perm] of Object.entries(roleDef.permissions)) {
      if (!perm) continue;
      upsertPerm.run(row.id, modKey, perm.read ? 1 : 0, perm.write ? 1 : 0);
    }
  }
}

export function recordAuditLog(params: {
  userId?: number | null;
  userName: string;
  userRole: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: string;
  ipAddress?: string;
}): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_logs (user_id, user_name, user_role, action, entity_type, entity_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      params.userId ?? null,
      params.userName,
      params.userRole,
      params.action,
      params.entityType,
      String(params.entityId ?? ''),
      params.details ?? '',
      params.ipAddress ?? '',
    );
  } catch {
    // Do not break application flow if logging fails unexpectedly
  }
}

export function createNotification(params: {
  userId: number | null;
  title: string;
  message: string;
  category?: string;
}): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO notifications (user_id, title, message, category) VALUES (?, ?, ?, ?)`,
    ).run(params.userId, params.title, params.message, params.category ?? 'general');
  } catch {
    // Ignore non-critical notification failures
  }
}

export function broadcastNotificationToRole(
  roleKey: string,
  title: string,
  message: string,
  category = 'general',
): void {
  try {
    const db = getDb();
    const users = db
      .prepare('SELECT id FROM users WHERE role_key = ? AND is_active = 1 AND deleted_at IS NULL')
      .all(roleKey) as Array<{ id: number }>;
    const stmt = db.prepare(
      'INSERT INTO notifications (user_id, title, message, category) VALUES (?, ?, ?, ?)',
    );
    for (const u of users) {
      stmt.run(u.id, title, message, category);
    }
  } catch {
    // Non-critical
  }
}

export function broadcastNotificationToClass(
  classId: number,
  title: string,
  message: string,
  category = 'academic',
): void {
  try {
    const db = getDb();
    const students = db
      .prepare(
        `SELECT user_id FROM students
         WHERE class_id = ? AND user_id IS NOT NULL AND status = 'active' AND deleted_at IS NULL`,
      )
      .all(classId) as Array<{ user_id: number }>;
    const stmt = db.prepare(
      'INSERT INTO notifications (user_id, title, message, category) VALUES (?, ?, ?, ?)',
    );
    for (const s of students) {
      stmt.run(s.user_id, title, message, category);
    }
  } catch {
    // Non-critical
  }
}
