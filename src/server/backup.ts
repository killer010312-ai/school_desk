import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { getDataDir, getDb, recordAuditLog } from './db.ts';

const BACKUP_TABLES = [
  'school_settings',
  'academic_years',
  'roles',
  'role_permissions',
  'users',
  'account_credentials',
  'classes',
  'teachers',
  'sections',
  'subjects',
  'teacher_assignments',
  'students',
  'guardians',
  'staff',
  'timetables',
  'attendance',
  'notebooks',
  'notebook_pages',
  'notebook_strokes',
  'documents',
  'classwork',
  'classwork_notes',
  'homework',
  'homework_submissions',
  'learning_resources',
  'examinations',
  'examination_schedules',
  'marks',
  'results',
  'fee_categories',
  'fees',
  'payments',
  'receipts',
  'library_books',
  'library_transactions',
  'drivers',
  'vehicles',
  'transport_routes',
  'transport_allocations',
  'visitors',
  'enquiries',
  'it_tickets',
  'it_assets',
  'announcements',
  'school_events',
  'notifications',
  'administrative_tasks',
  'task_comments',
  'hostels',
  'hostel_rooms',
  'warden_assignments',
  'hostel_allocations',
  'student_medical_info',
  'hostel_attendance',
  'hostel_leave_requests',
  'hostel_visitors',
  'hostel_complaints',
  'hostel_incidents',
  'hostel_maintenance',
  'hostel_inspections',
  'mess_menus',
  'mess_feedback',
  'mess_attendance',
  'warden_daily_reports',
  'hostel_messages',
  'site_content',
  'site_facilities',
  'site_highlights',
] as const;

export interface BackupSnapshot {
  app: 'SCHOOLDESK';
  version: number;
  createdAt: string;
  tables: Record<string, Array<Record<string, unknown>>>;
}

function getBackupDir(): string {
  const dir = path.join(getDataDir(), 'backups');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function exportDatabaseSnapshot(db: DatabaseSync): BackupSnapshot {
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  for (const tableName of BACKUP_TABLES) {
    const rows = db.prepare(`SELECT * FROM ${tableName}`).all() as Array<Record<string, unknown>>;
    tables[tableName] = rows;
  }
  return {
    app: 'SCHOOLDESK',
    version: 2,
    createdAt: new Date().toISOString(),
    tables,
  };
}

export function saveServerCheckpoint(actor: { id: number; fullName: string; roleKey: string }): {
  filename: string;
  createdAt: string;
  recordCount: number;
} {
  const db = getDb();
  const snapshot = exportDatabaseSnapshot(db);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `schooldesk-backup-${stamp}.json`;
  const backupDir = getBackupDir();
  const targetPath = path.resolve(backupDir, filename);

  if (!targetPath.startsWith(backupDir + path.sep)) {
    throw new Error('Invalid backup path.');
  }

  fs.writeFileSync(targetPath, JSON.stringify(snapshot, null, 2), 'utf8');
  const recordCount = Object.values(snapshot.tables).reduce((acc, rows) => acc + rows.length, 0);

  recordAuditLog({
    userId: actor.id,
    userName: actor.fullName,
    userRole: actor.roleKey,
    action: 'BACKUP_CREATED',
    entityType: 'system',
    entityId: filename,
    details: `Saved server backup checkpoint (${recordCount} records)`,
  });

  return { filename, createdAt: snapshot.createdAt, recordCount };
}

export function listServerCheckpoints(): Array<{ filename: string; sizeBytes: number; modifiedAt: string }> {
  const backupDir = getBackupDir();
  return fs
    .readdirSync(backupDir)
    .filter((name) => /^schooldesk-backup-[a-zA-Z0-9._-]+\.json$/.test(name))
    .map((filename) => {
      const fullPath = path.resolve(backupDir, filename);
      if (!fullPath.startsWith(backupDir + path.sep)) return null;
      const stat = fs.statSync(fullPath);
      return { filename, sizeBytes: stat.size, modifiedAt: stat.mtime.toISOString() };
    })
    .filter((item): item is { filename: string; sizeBytes: number; modifiedAt: string } => item !== null)
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export function restoreFromCheckpointFile(
  filename: string,
  actor: { id: number; fullName: string; roleKey: string },
): { restoredRecords: number } {
  const safeName = path.basename(filename);
  if (!/^schooldesk-backup-[a-zA-Z0-9._-]+\.json$/.test(safeName)) {
    throw new Error('Invalid checkpoint filename.');
  }
  const backupDir = getBackupDir();
  const targetPath = path.resolve(backupDir, safeName);
  if (!targetPath.startsWith(backupDir + path.sep) || !fs.existsSync(targetPath)) {
    throw new Error('Backup checkpoint file not found.');
  }
  const parsed = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as BackupSnapshot;
  return restoreDatabaseSnapshot(parsed, actor);
}

export function restoreDatabaseSnapshot(
  snapshot: BackupSnapshot,
  actor: { id: number; fullName: string; roleKey: string },
): { restoredRecords: number } {
  if (!snapshot || typeof snapshot.tables !== 'object' || !snapshot.tables) {
    throw new Error('Invalid backup snapshot format.');
  }
  // Automatically create a safety checkpoint before restoring
  saveServerCheckpoint(actor);

  const db = getDb();
  let restoredRecords = 0;

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE;');
  try {
    for (let i = BACKUP_TABLES.length - 1; i >= 0; i -= 1) {
      db.exec(`DELETE FROM ${BACKUP_TABLES[i]};`);
    }
    for (const tableName of BACKUP_TABLES) {
      const rows = snapshot.tables[tableName];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const colsInfo = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
      const validCols = new Set(colsInfo.map((c) => c.name));
      for (const row of rows) {
        const cols = Object.keys(row).filter((col) => validCols.has(col));
        if (cols.length === 0) continue;
        const placeholders = cols.map(() => '?').join(', ');
        const colList = cols.map((c) => `"${c}"`).join(', ');
        const values = cols.map((c) => row[c] as string | number | null);
        db.prepare(`INSERT INTO ${tableName} (${colList}) VALUES (${placeholders})`).run(...values);
        restoredRecords += 1;
      }
    }
    db.exec('COMMIT;');
    db.exec('PRAGMA foreign_keys = ON;');
    recordAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.roleKey,
      action: 'BACKUP_RESTORED',
      entityType: 'system',
      details: `Restored ${restoredRecords} records from snapshot (${snapshot.createdAt ?? 'unknown'})`,
    });
    return { restoredRecords };
  } catch (error) {
    db.exec('ROLLBACK;');
    db.exec('PRAGMA foreign_keys = ON;');
    throw error;
  }
}
