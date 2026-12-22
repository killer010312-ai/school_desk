import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { hasPermission } from '../shared/rbac.ts';
import type { ModuleKey, PortalKey, UserSession } from '../shared/types.ts';
import { getDb, recordAuditLog } from './db.ts';

const SESSION_SECRET = process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');
export const COOKIE_NAME = 'schooldesk_session';

export interface AuthRequest extends Request {
  authUser?: UserSession;
  authViaCookie?: boolean;
}

interface TokenPayload {
  uid: number;
  sv: number;
  type: 'session' | 'reauth';
  exp: number;
}

export function signSessionToken(userId: number, sessionVersion: number): string {
  const payload: TokenPayload = {
    uid: userId,
    sv: sessionVersion,
    type: 'session',
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function signReauthToken(userId: number, sessionVersion: number): string {
  const payload: TokenPayload = {
    uid: userId,
    sv: sessionVersion,
    type: 'reauth',
    exp: Date.now() + 5 * 60 * 1000, // 5 minutes
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedToken(token: string, expectedType: 'session' | 'reauth'): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!decoded || decoded.type !== expectedType || typeof decoded.uid !== 'number') return null;
    if (Date.now() > decoded.exp) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const map: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return map;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'Max-Age=86400',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${COOKIE_NAME}=`, 'HttpOnly', 'Path=/', 'Max-Age=0'];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isSameOriginOrCustomHeader(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'SCHOOLDESK') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function buildUserSession(userId: number): UserSession | null {
  const db = getDb();
  const userRow = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.identifier, u.role_key, u.is_active, u.photo_url,
              u.session_version, u.must_change_password, u.deleted_at,
              r.id AS role_id, r.label AS role_label, r.portal
       FROM users u
       JOIN roles r ON r.role_key = u.role_key
       WHERE u.id = ?`,
    )
    .get(userId) as
    | {
        id: number;
        full_name: string;
        email: string | null;
        identifier: string | null;
        role_key: string;
        is_active: number;
        photo_url: string | null;
        session_version: number;
        must_change_password: number;
        deleted_at: string | null;
        role_id: number;
        role_label: string;
        portal: PortalKey;
      }
    | undefined;

  if (!userRow || userRow.is_active !== 1 || userRow.deleted_at) return null;

  const permRows = db
    .prepare('SELECT module_key, can_read, can_write FROM role_permissions WHERE role_id = ?')
    .all(userRow.role_id) as Array<{ module_key: string; can_read: number; can_write: number }>;

  const permissions: Record<string, { read: boolean; write: boolean }> = {};
  for (const p of permRows) {
    permissions[p.module_key] = { read: p.can_read === 1, write: p.can_write === 1 };
  }

  const studentRow = db
    .prepare('SELECT id FROM students WHERE user_id = ? AND deleted_at IS NULL')
    .get(userRow.id) as { id: number } | undefined;
  const teacherRow = db
    .prepare('SELECT id FROM teachers WHERE user_id = ? AND deleted_at IS NULL')
    .get(userRow.id) as { id: number } | undefined;
  const staffRow = db
    .prepare('SELECT id FROM staff WHERE user_id = ? AND deleted_at IS NULL')
    .get(userRow.id) as { id: number } | undefined;

  return {
    id: userRow.id,
    fullName: userRow.full_name,
    email: userRow.email,
    identifier: userRow.identifier,
    roleKey: userRow.role_key,
    roleLabel: userRow.role_label,
    portal: userRow.portal,
    permissions,
    isActive: true,
    photoUrl: userRow.photo_url,
    linkedStudentId: studentRow?.id ?? null,
    linkedTeacherId: teacherRow?.id ?? null,
    linkedStaffId: staffRow?.id ?? null,
    sessionVersion: userRow.session_version,
    mustChangePassword: userRow.must_change_password === 1,
  };
}

export function extractRequestToken(req: Request): { token: string; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice('Bearer '.length).trim(), viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[COOKIE_NAME]) {
    return { token: cookies[COOKIE_NAME], viaCookie: true };
  }
  return { token: '', viaCookie: false };
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'Request origin verification failed.' });
      return;
    }
  }
  const verified = verifySignedToken(token, 'session');
  if (!verified) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const session = buildUserSession(verified.uid);
  if (!session || session.sessionVersion !== verified.sv) {
    res.status(401).json({ error: 'Your session has been revoked. Please sign in again.' });
    return;
  }
  if (session.mustChangePassword) {
    const allowedWhilePending = new Set([
      '/auth/me',
      '/auth/status',
      '/auth/logout',
      '/auth/change-own-password',
    ]);
    if (!allowedWhilePending.has(req.path)) {
      res.status(403).json({
        error: 'Please change your temporary password before continuing.',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
      return;
    }
  }
  req.authUser = session;
  req.authViaCookie = viaCookie;
  next();
}

export function requirePermission(moduleKey: ModuleKey, action: 'read' | 'write') {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(user.permissions, moduleKey, action)) {
      recordAuditLog({
        userId: user.id,
        userName: user.fullName,
        userRole: user.roleKey,
        action: 'ACCESS_DENIED',
        entityType: moduleKey,
        details: `Denied ${action} access on ${moduleKey}`,
        ipAddress: req.ip ?? '',
      });
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

export function requireReauth(req: AuthRequest, res: Response, next: NextFunction): void {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const reauthHeader = req.headers['x-reauth-token'];
  if (typeof reauthHeader !== 'string' || !reauthHeader.trim()) {
    res.status(403).json({ error: 'Administrator re-authentication required.', code: 'REAUTH_REQUIRED' });
    return;
  }
  const payload = verifySignedToken(reauthHeader.trim(), 'reauth');
  if (!payload || payload.uid !== user.id || payload.sv !== user.sessionVersion) {
    res.status(403).json({ error: 'Re-authentication expired. Please confirm your password again.', code: 'REAUTH_REQUIRED' });
    return;
  }
  next();
}
