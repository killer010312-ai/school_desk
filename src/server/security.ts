import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDataDir, getDb } from './db.ts';

const ENV_ENC_KEY = process.env['CREDENTIAL_ENCRYPTION_KEY'] || '';
const EPHEMERAL_ENC_KEY = crypto.randomBytes(32);

export function isCredentialVaultPersistent(): boolean {
  return ENV_ENC_KEY.trim().length > 0;
}

function getEncryptionKey(): Buffer {
  if (ENV_ENC_KEY.trim().length > 0) {
    return crypto.createHash('sha256').update(ENV_ENC_KEY.trim(), 'utf8').digest();
  }
  return EPHEMERAL_ENC_KEY;
}

export function getEncryptionKeyFingerprint(): string {
  return crypto.createHash('sha256').update(getEncryptionKey()).digest('hex').slice(0, 16);
}

const PEPPER = process.env['CREDENTIAL_PEPPER'] || process.env['SESSION_SECRET'] || '';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function computeLoginLookupHash(password: string, scope: 'student' | 'teacher'): string | null {
  if (!PEPPER) return null;
  return crypto.createHmac('sha256', PEPPER).update(`${scope}:${password}`, 'utf8').digest('hex');
}

export function encryptCredential(plaintext: string): {
  ciphertextB64: string;
  ivB64: string;
  authTagB64: string;
  keyFingerprint: string;
} {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertextB64: encrypted.toString('base64'),
    ivB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
    keyFingerprint: getEncryptionKeyFingerprint(),
  };
}

export function decryptCredential(record: {
  ciphertext_b64: string;
  iv_b64: string;
  auth_tag_b64: string;
  key_fingerprint: string;
}): { ok: boolean; password?: string; reason?: string } {
  const currentFp = getEncryptionKeyFingerprint();
  if (record.key_fingerprint !== currentFp) {
    return {
      ok: false,
      reason:
        'Credential encryption key changed since this password was saved. Configure a persistent CREDENTIAL_ENCRYPTION_KEY in server environment variables, or set a new password.',
    };
  }
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(record.iv_b64, 'base64');
    const authTag = Buffer.from(record.auth_tag_b64, 'base64');
    const ciphertext = Buffer.from(record.ciphertext_b64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return { ok: true, password: decrypted.toString('utf8') };
  } catch {
    return {
      ok: false,
      reason: 'Unable to decrypt stored credential. Please set a new password for this account.',
    };
  }
}

export function saveUserCredential(userId: number, plaintext: string, updatedByUserId: number | null): void {
  const db = getDb();
  const enc = encryptCredential(plaintext);
  db.prepare(
    `INSERT INTO account_credentials (user_id, ciphertext_b64, iv_b64, auth_tag_b64, key_fingerprint, updated_by_user_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       ciphertext_b64 = excluded.ciphertext_b64,
       iv_b64 = excluded.iv_b64,
       auth_tag_b64 = excluded.auth_tag_b64,
       key_fingerprint = excluded.key_fingerprint,
       updated_by_user_id = excluded.updated_by_user_id,
       updated_at = datetime('now')`,
  ).run(userId, enc.ciphertextB64, enc.ivB64, enc.authTagB64, enc.keyFingerprint, updatedByUserId);
}

/**
 * Ensures password-only accounts (students / teachers) never share duplicate passwords.
 */
export function isPasswordUniqueForRole(
  password: string,
  roleScope: 'student' | 'teacher',
  excludeUserId?: number,
): boolean {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, password_hash FROM users
       WHERE role_key = ? AND deleted_at IS NULL AND is_active = 1`,
    )
    .all(roleScope) as Array<{ id: number; password_hash: string }>;

  for (const row of rows) {
    if (excludeUserId && row.id === excludeUserId) continue;
    if (verifyPassword(password, row.password_hash)) {
      return false;
    }
  }
  return true;
}

const MAX_FAILED_ATTEMPTS = 6;
const LOCKOUT_MINUTES = 10;

export function checkLoginLockout(attemptKey: string): { locked: boolean; retryAfterSeconds: number } {
  const db = getDb();
  const row = db
    .prepare('SELECT failed_count, locked_until FROM login_attempts WHERE attempt_key = ?')
    .get(attemptKey) as { failed_count: number; locked_until: string | null } | undefined;

  if (!row || !row.locked_until) {
    return { locked: false, retryAfterSeconds: 0 };
  }
  const lockedMs = Date.parse(row.locked_until);
  if (Number.isNaN(lockedMs) || lockedMs <= Date.now()) {
    db.prepare('DELETE FROM login_attempts WHERE attempt_key = ?').run(attemptKey);
    return { locked: false, retryAfterSeconds: 0 };
  }
  return { locked: true, retryAfterSeconds: Math.ceil((lockedMs - Date.now()) / 1000) };
}

export function recordFailedLogin(attemptKey: string): { locked: boolean; remaining: number } {
  const db = getDb();
  const existing = db
    .prepare('SELECT failed_count FROM login_attempts WHERE attempt_key = ?')
    .get(attemptKey) as { failed_count: number } | undefined;

  const count = (existing?.failed_count ?? 0) + 1;
  if (count >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO login_attempts (attempt_key, failed_count, locked_until, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(attempt_key) DO UPDATE SET
         failed_count = excluded.failed_count,
         locked_until = excluded.locked_until,
         updated_at = datetime('now')`,
    ).run(attemptKey, count, lockedUntil);
    return { locked: true, remaining: 0 };
  }

  db.prepare(
    `INSERT INTO login_attempts (attempt_key, failed_count, locked_until, updated_at)
     VALUES (?, ?, NULL, datetime('now'))
     ON CONFLICT(attempt_key) DO UPDATE SET
       failed_count = excluded.failed_count,
       updated_at = datetime('now')`,
  ).run(attemptKey, count);
  return { locked: false, remaining: MAX_FAILED_ATTEMPTS - count };
}

export function clearFailedLogins(attemptKey: string): void {
  const db = getDb();
  db.prepare('DELETE FROM login_attempts WHERE attempt_key = ?').run(attemptKey);
}

export function getUploadsDir(): string {
  const dir = path.join(getDataDir(), 'uploads');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

const ALLOWED_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt',
]);

export function saveBase64Upload(params: {
  originalName: string;
  mimeType: string;
  base64Data: string;
  maxBytes?: number;
}): { storedName: string; sizeBytes: number; safeMime: string } {
  const maxBytes = params.maxBytes ?? 5 * 1024 * 1024;
  const cleanName = path.basename(params.originalName || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(cleanName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file type (${ext || 'unknown'}).`);
  }
  const stripped = params.base64Data.includes(',')
    ? params.base64Data.slice(params.base64Data.indexOf(',') + 1)
    : params.base64Data;
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes) {
    throw new Error(`File size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  const storedName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
  const uploadsDir = getUploadsDir();
  const targetPath = path.resolve(uploadsDir, storedName);
  if (!targetPath.startsWith(uploadsDir + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(targetPath, buffer);
  return {
    storedName,
    sizeBytes: buffer.length,
    safeMime: params.mimeType || 'application/octet-stream',
  };
}

export function resolveUploadPath(storedName: string): string | null {
  const safeName = path.basename(storedName);
  const uploadsDir = getUploadsDir();
  const resolved = path.resolve(uploadsDir, safeName);
  if (!resolved.startsWith(uploadsDir + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}
