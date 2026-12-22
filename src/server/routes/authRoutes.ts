import { Router } from 'express';
import { isAdminRoleKey } from '../../shared/rbac.ts';
import { validateEmail, validatePasswordStrength } from '../../shared/validators.ts';
import {
  type AuthRequest,
  buildUserSession,
  clearSessionCookie,
  extractRequestToken,
  requireAuth,
  requirePermission,
  requireReauth,
  setSessionCookie,
  signReauthToken,
  signSessionToken,
  verifySignedToken,
} from '../auth.ts';
import { getDb, recordAuditLog } from '../db.ts';
import {
  checkLoginLockout,
  clearFailedLogins,
  computeLoginLookupHash,
  decryptCredential,
  hashPassword,
  isCredentialVaultPersistent,
  isPasswordUniqueForRole,
  recordFailedLogin,
  saveUserCredential,
  verifyPassword,
} from '../security.ts';

export function createAuthRouter(): Router {
  const router = Router();

  // Public bootstrap & branding check (never triggers 401)
  router.get('/auth/status', (req, res) => {
    const db = getDb();
    const adminCountRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM users
         WHERE role_key IN ('super_admin', 'school_admin') AND deleted_at IS NULL`,
      )
      .get() as { cnt: number };

    const settings = db
      .prepare('SELECT school_name, tagline, logo_url FROM school_settings WHERE id = 1')
      .get() as { school_name: string; tagline: string; logo_url: string | null } | undefined;

    const { token } = extractRequestToken(req);
    let authenticated = false;
    if (token) {
      const payload = verifySignedToken(token, 'session');
      if (payload) {
        const session = buildUserSession(payload.uid);
        if (session && session.sessionVersion === payload.sv) {
          authenticated = true;
        }
      }
    }

    res.json({
      needsSetup: adminCountRow.cnt === 0,
      authenticated,
      schoolName: settings?.school_name || 'SCHOOLDESK',
      tagline: settings?.tagline || 'One School. One Connected System.',
      logoUrl: settings?.logo_url || null,
      credentialVaultPersistent: isCredentialVaultPersistent(),
    });
  });

  // One-time first-run Super Administrator setup (locks permanently once claimed)
  router.post('/auth/setup', (req, res) => {
    const db = getDb();
    const { schoolName, fullName, email, password, confirmPassword } = req.body as Record<string, string>;

    const cleanSchool = (schoolName || 'SCHOOLDESK').trim();
    const cleanName = (fullName || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase();

    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Administrator full name is required.' });
      return;
    }
    if (!validateEmail(cleanEmail)) {
      res.status(400).json({ error: 'Please provide a valid administrator email address.' });
      return;
    }
    const pwCheck = validatePasswordStrength(password || '', 8);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      const existingAdmin = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM users
           WHERE role_key IN ('super_admin', 'school_admin') AND deleted_at IS NULL`,
        )
        .get() as { cnt: number };

      if (existingAdmin.cnt > 0) {
        db.exec('ROLLBACK;');
        res.status(409).json({ error: 'Initial administrator setup has already been completed.' });
        return;
      }

      db.prepare('UPDATE school_settings SET school_name = ?, updated_at = datetime(\'now\') WHERE id = 1').run(
        cleanSchool,
      );

      const hash = hashPassword(password);
      const result = db
        .prepare(
          `INSERT INTO users (full_name, email, identifier, role_key, password_hash, is_active, last_login_at)
           VALUES (?, ?, 'ADMIN-01', 'super_admin', ?, 1, datetime('now'))`,
        )
        .run(cleanName, cleanEmail, hash);

      const userId = Number(result.lastInsertRowid);
      db.exec('COMMIT;');

      recordAuditLog({
        userId,
        userName: cleanName,
        userRole: 'super_admin',
        action: 'SYSTEM_INITIALIZED',
        entityType: 'system',
        entityId: userId,
        details: `Initialized SCHOOLDESK workspace for "${cleanSchool}"`,
        ipAddress: req.ip ?? '',
      });

      const session = buildUserSession(userId)!;
      const token = signSessionToken(session.id, session.sessionVersion);
      setSessionCookie(req, res, token);
      res.status(201).json({ token, user: session });
    } catch (err) {
      db.exec('ROLLBACK;');
      const msg = err instanceof Error ? err.message : 'Unable to initialize workspace.';
      res.status(500).json({ error: msg });
    }
  });

  // Administrator & Staff Login (Email or Employee ID + Password)
  router.post('/auth/login', (req, res) => {
    const db = getDb();
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    const cleanId = (identifier || '').trim().toLowerCase();
    const rawPassword = password || '';

    if (!cleanId || !rawPassword) {
      res.status(400).json({ error: 'Email or employee ID and password are required.' });
      return;
    }

    const attemptKey = `office:${req.ip || 'unknown'}:${cleanId}`;
    const lock = checkLoginLockout(attemptKey);
    if (lock.locked) {
      res.status(429).json({
        error: `Too many failed sign-in attempts. Please wait ${Math.ceil(lock.retryAfterSeconds / 60)} minute(s).`,
      });
      return;
    }

    const userRow = db
      .prepare(
        `SELECT id, full_name, role_key, password_hash, is_active, deleted_at, session_version
         FROM users
         WHERE (LOWER(email) = ? OR LOWER(identifier) = ?) AND deleted_at IS NULL`,
      )
      .get(cleanId, cleanId) as
      | {
          id: number;
          full_name: string;
          role_key: string;
          password_hash: string;
          is_active: number;
          deleted_at: string | null;
          session_version: number;
        }
      | undefined;

    if (!userRow || userRow.is_active !== 1 || !verifyPassword(rawPassword, userRow.password_hash)) {
      const fail = recordFailedLogin(attemptKey);
      recordAuditLog({
        userName: cleanId,
        userRole: 'unknown',
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        details: fail.locked ? 'Account login temporarily locked' : 'Invalid email/ID or password',
        ipAddress: req.ip ?? '',
      });
      res.status(401).json({
        error: fail.locked
          ? 'Too many failed attempts. Sign-in is temporarily locked for 10 minutes.'
          : 'Invalid credentials. Please check your details and try again.',
      });
      return;
    }

    clearFailedLogins(attemptKey);
    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(userRow.id);

    const session = buildUserSession(userRow.id);
    if (!session) {
      res.status(401).json({ error: 'Account is inactive or unavailable.' });
      return;
    }
    const token = signSessionToken(session.id, session.sessionVersion);
    setSessionCookie(req, res, token);

    recordAuditLog({
      userId: session.id,
      userName: session.fullName,
      userRole: session.roleKey,
      action: 'LOGIN_SUCCESS',
      entityType: 'auth',
      details: `Signed in via ${session.portal} login`,
      ipAddress: req.ip ?? '',
    });

    res.json({ token, user: session });
  });

  // Password-ONLY Login Handler for /student/login and /teacher/login
  function handlePasswordOnlyLogin(roleScope: 'student' | 'teacher') {
    return (req: AuthRequest, res: import('express').Response): void => {
      const db = getDb();
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!rawPassword) {
        res.status(400).json({ error: 'Please enter your assigned password.' });
        return;
      }

      const attemptKey = `${roleScope}:${req.ip || 'unknown'}`;
      const lock = checkLoginLockout(attemptKey);
      if (lock.locked) {
        res.status(429).json({
          error: `Too many failed attempts. Please wait ${Math.ceil(lock.retryAfterSeconds / 60)} minute(s) before trying again.`,
        });
        return;
      }

      let matchedUserId: number | null = null;

      // Fast path via HMAC blind index when PEPPER is configured
      const lookupHash = computeLoginLookupHash(rawPassword, roleScope);
      if (lookupHash) {
        const candidate = db
          .prepare(
            `SELECT id, password_hash FROM users
             WHERE role_key = ? AND login_lookup_hash = ? AND is_active = 1 AND deleted_at IS NULL`,
          )
          .get(roleScope, lookupHash) as { id: number; password_hash: string } | undefined;
        if (candidate && verifyPassword(rawPassword, candidate.password_hash)) {
          matchedUserId = candidate.id;
        }
      }

      // Fallback constant-time scrypt scan across active accounts in the same role
      // Ensures password-only login works reliably even across dev restarts without env pepper.
      if (!matchedUserId) {
        const candidates = db
          .prepare(
            `SELECT id, password_hash FROM users
             WHERE role_key = ? AND is_active = 1 AND deleted_at IS NULL`,
          )
          .all(roleScope) as Array<{ id: number; password_hash: string }>;

        for (const c of candidates) {
          if (verifyPassword(rawPassword, c.password_hash)) {
            matchedUserId = c.id;
            break;
          }
        }
      }

      if (!matchedUserId) {
        const fail = recordFailedLogin(attemptKey);
        recordAuditLog({
          userName: `${roleScope}-portal`,
          userRole: roleScope,
          action: 'LOGIN_FAILED',
          entityType: 'auth',
          details: fail.locked ? `Locked ${roleScope} password-only login` : `Invalid ${roleScope} password`,
          ipAddress: req.ip ?? '',
        });
        res.status(401).json({
          error: fail.locked
            ? 'Too many incorrect passwords. Please wait 10 minutes before trying again.'
            : 'Invalid password. Please use the password assigned by your school administrator.',
        });
        return;
      }

      clearFailedLogins(attemptKey);
      db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(matchedUserId);
      const session = buildUserSession(matchedUserId);
      if (!session) {
        res.status(401).json({ error: 'Account is currently inactive.' });
        return;
      }
      const token = signSessionToken(session.id, session.sessionVersion);
      setSessionCookie(req, res, token);

      recordAuditLog({
        userId: session.id,
        userName: session.fullName,
        userRole: session.roleKey,
        action: 'LOGIN_SUCCESS',
        entityType: 'auth',
        details: `Signed in via password-only ${roleScope} portal`,
        ipAddress: req.ip ?? '',
      });

      res.json({ token, user: session });
    };
  }

  router.post('/auth/student-login', handlePasswordOnlyLogin('student'));
  router.post('/auth/teacher-login', handlePasswordOnlyLogin('teacher'));

  // Dedicated Warden Portal login (Email or Employee ID + Password, role-verified)
  router.post('/auth/warden-login', (req, res) => {
    const db = getDb();
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    const cleanId = (identifier || '').trim().toLowerCase();
    const rawPassword = password || '';

    if (!cleanId || !rawPassword) {
      res.status(400).json({ error: 'Warden email or employee ID and password are required.' });
      return;
    }

    const attemptKey = `warden:${req.ip || 'unknown'}:${cleanId}`;
    const lock = checkLoginLockout(attemptKey);
    if (lock.locked) {
      res.status(429).json({
        error: `Too many failed sign-in attempts. Please wait ${Math.ceil(lock.retryAfterSeconds / 60)} minute(s).`,
      });
      return;
    }

    const userRow = db
      .prepare(
        `SELECT id, full_name, role_key, password_hash, is_active, deleted_at, session_version
         FROM users
         WHERE (LOWER(email) = ? OR LOWER(identifier) = ?) AND deleted_at IS NULL`,
      )
      .get(cleanId, cleanId) as
      | {
          id: number;
          full_name: string;
          role_key: string;
          password_hash: string;
          is_active: number;
          deleted_at: string | null;
          session_version: number;
        }
      | undefined;

    if (!userRow || userRow.is_active !== 1 || !verifyPassword(rawPassword, userRow.password_hash)) {
      const fail = recordFailedLogin(attemptKey);
      recordAuditLog({
        userName: cleanId,
        userRole: 'warden',
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        details: fail.locked ? 'Warden login temporarily locked' : 'Invalid warden credentials',
        ipAddress: req.ip ?? '',
      });
      res.status(401).json({
        error: fail.locked
          ? 'Too many failed attempts. Sign-in is temporarily locked for 10 minutes.'
          : 'Invalid warden credentials. Please check your details and try again.',
      });
      return;
    }

    if (userRow.role_key !== 'hostel_warden' && !isAdminRoleKey(userRow.role_key)) {
      recordAuditLog({
        userId: userRow.id,
        userName: userRow.full_name,
        userRole: userRow.role_key,
        action: 'LOGIN_DENIED_PORTAL',
        entityType: 'auth',
        details: 'Attempted to access Warden Portal without hostel_warden or admin role',
        ipAddress: req.ip ?? '',
      });
      res.status(403).json({
        error: 'This account is not authorized for the Warden Portal. Please use your assigned portal login.',
      });
      return;
    }

    clearFailedLogins(attemptKey);
    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(userRow.id);

    const session = buildUserSession(userRow.id);
    if (!session) {
      res.status(401).json({ error: 'Account is inactive or unavailable.' });
      return;
    }
    const token = signSessionToken(session.id, session.sessionVersion);
    setSessionCookie(req, res, token);

    recordAuditLog({
      userId: session.id,
      userName: session.fullName,
      userRole: session.roleKey,
      action: 'LOGIN_SUCCESS',
      entityType: 'auth',
      details: 'Signed in via Warden Portal login',
      ipAddress: req.ip ?? '',
    });

    res.json({ token, user: session });
  });

  router.post('/auth/logout', (req: AuthRequest, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.authUser });
  });

  router.patch('/auth/profile', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const { fullName, photoUrl } = req.body as { fullName?: string; photoUrl?: string | null };
    const cleanName = typeof fullName === 'string' && fullName.trim() ? fullName.trim() : user.fullName;
    const cleanPhoto = photoUrl === undefined ? user.photoUrl : photoUrl;

    db.prepare(
      `UPDATE users SET full_name = ?, photo_url = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(cleanName, cleanPhoto, user.id);

    if (user.linkedStudentId) {
      db.prepare('UPDATE students SET full_name = ?, photo_url = ? WHERE id = ?').run(
        cleanName,
        cleanPhoto,
        user.linkedStudentId,
      );
    }
    if (user.linkedTeacherId) {
      db.prepare('UPDATE teachers SET full_name = ?, photo_url = ? WHERE id = ?').run(
        cleanName,
        cleanPhoto,
        user.linkedTeacherId,
      );
    }
    if (user.linkedStaffId) {
      db.prepare('UPDATE staff SET full_name = ?, photo_url = ? WHERE id = ?').run(
        cleanName,
        cleanPhoto,
        user.linkedStaffId,
      );
    }

    res.json({ user: buildUserSession(user.id) });
  });

  // Self-service password change (used for mandatory first-login temporary password updates)
  router.post('/auth/change-own-password', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const { currentPassword, newPassword, confirmPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    };

    const rawCurrent = typeof currentPassword === 'string' ? currentPassword : '';
    const rawNext = typeof newPassword === 'string' ? newPassword : '';
    const rawConfirm = typeof confirmPassword === 'string' ? confirmPassword : '';

    if (!rawCurrent) {
      res.status(400).json({ error: 'Current password is required.' });
      return;
    }

    const strength = validatePasswordStrength(rawNext, 8);
    if (!strength.valid) {
      res.status(400).json({ error: strength.error });
      return;
    }
    if (rawNext !== rawConfirm) {
      res.status(400).json({ error: 'New password and confirmation do not match.' });
      return;
    }
    if (rawNext === rawCurrent) {
      res.status(400).json({ error: 'Please choose a new password different from your temporary password.' });
      return;
    }

    const attemptKey = `pwchange:${user.id}`;
    const lock = checkLoginLockout(attemptKey);
    if (lock.locked) {
      res.status(429).json({
        error: `Too many incorrect password attempts. Please wait ${Math.ceil(lock.retryAfterSeconds / 60)} minute(s).`,
      });
      return;
    }

    const row = db
      .prepare('SELECT password_hash, role_key FROM users WHERE id = ? AND deleted_at IS NULL')
      .get(user.id) as { password_hash: string; role_key: string } | undefined;

    if (!row || !verifyPassword(rawCurrent, row.password_hash)) {
      const fail = recordFailedLogin(attemptKey);
      recordAuditLog({
        userId: user.id,
        userName: user.fullName,
        userRole: user.roleKey,
        action: 'PASSWORD_CHANGE_FAILED',
        entityType: 'auth',
        entityId: user.id,
        details: fail.locked ? 'Locked password change after repeated failures' : 'Incorrect current password supplied during password change',
        ipAddress: req.ip ?? '',
      });
      res.status(401).json({
        error: fail.locked
          ? 'Too many incorrect attempts. Password update is temporarily locked for 10 minutes.'
          : 'Current password is incorrect.',
      });
      return;
    }
    clearFailedLogins(attemptKey);

    if (row.role_key === 'student' || row.role_key === 'teacher') {
      if (!isPasswordUniqueForRole(rawNext, row.role_key, user.id)) {
        res.status(409).json({
          error: `This password is already assigned to another active ${row.role_key}. Please choose a unique password.`,
        });
        return;
      }
    }

    const newHash = hashPassword(rawNext);
    const lookupHash =
      row.role_key === 'student' || row.role_key === 'teacher'
        ? computeLoginLookupHash(rawNext, row.role_key)
        : null;

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `UPDATE users
         SET password_hash = ?,
             login_lookup_hash = ?,
             must_change_password = 0,
             session_version = session_version + 1,
             updated_at = datetime('now')
         WHERE id = ?`,
      ).run(newHash, lookupHash, user.id);

      // Do not retain recoverable plaintext admin passwords in the staff credential vault
      if (isAdminRoleKey(row.role_key)) {
        db.prepare('DELETE FROM account_credentials WHERE user_id = ?').run(user.id);
      } else {
        saveUserCredential(user.id, rawNext, user.id);
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update password.' });
      return;
    }

    const updatedSession = buildUserSession(user.id);
    if (!updatedSession) {
      res.status(500).json({ error: 'Unable to refresh session after password change.' });
      return;
    }

    const token = signSessionToken(updatedSession.id, updatedSession.sessionVersion);
    setSessionCookie(req, res, token);

    recordAuditLog({
      userId: updatedSession.id,
      userName: updatedSession.fullName,
      userRole: updatedSession.roleKey,
      action: 'PASSWORD_CHANGED_SELF',
      entityType: 'auth',
      entityId: updatedSession.id,
      details: 'Updated own password and cleared temporary password requirement',
      ipAddress: req.ip ?? '',
    });

    res.json({ token, user: updatedSession });
  });

  // Administrator re-authentication (required before revealing credentials)
  router.post('/auth/reauth', requireAuth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (!isAdminRoleKey(user.roleKey) && !user.permissions['credentials']?.read) {
      res.status(403).json({ error: 'Not authorized for credential management.' });
      return;
    }
    const { password } = req.body as { password?: string };
    const db = getDb();
    const row = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(user.id) as { password_hash: string } | undefined;

    if (!row || !password || !verifyPassword(password, row.password_hash)) {
      recordAuditLog({
        userId: user.id,
        userName: user.fullName,
        userRole: user.roleKey,
        action: 'REAUTH_FAILED',
        entityType: 'credentials',
        details: 'Failed administrator re-authentication attempt',
        ipAddress: req.ip ?? '',
      });
      res.status(401).json({ error: 'Incorrect administrator password.' });
      return;
    }

    const reauthToken = signReauthToken(user.id, user.sessionVersion);
    recordAuditLog({
      userId: user.id,
      userName: user.fullName,
      userRole: user.roleKey,
      action: 'REAUTH_SUCCESS',
      entityType: 'credentials',
      details: 'Verified identity for encrypted credential access',
      ipAddress: req.ip ?? '',
    });
    res.json({ reauthToken, expiresInSeconds: 300 });
  });

  // Reveal current assigned password from AES-256-GCM vault (requires re-auth!)
  router.post(
    '/credentials/:userId/reveal',
    requireAuth,
    requirePermission('credentials', 'read'),
    requireReauth,
    (req: AuthRequest, res) => {
      const targetUserId = Number(req.params['userId']);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      const db = getDb();
      const targetUser = db
        .prepare('SELECT id, full_name, role_key, identifier FROM users WHERE id = ? AND deleted_at IS NULL')
        .get(targetUserId) as { id: number; full_name: string; role_key: string; identifier: string | null } | undefined;

      if (!targetUser) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const cred = db
        .prepare(
          `SELECT ciphertext_b64, iv_b64, auth_tag_b64, key_fingerprint, updated_at
           FROM account_credentials WHERE user_id = ?`,
        )
        .get(targetUserId) as
        | {
            ciphertext_b64: string;
            iv_b64: string;
            auth_tag_b64: string;
            key_fingerprint: string;
            updated_at: string;
          }
        | undefined;

      if (!cred) {
        res.json({
          recoverable: false,
          reason:
            'No encrypted credential is stored for this account. Set a new password to store it securely for future reveals.',
        });
        return;
      }

      const result = decryptCredential(cred);
      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'CREDENTIAL_REVEALED',
        entityType: 'credentials',
        entityId: targetUserId,
        details: `Revealed assigned credential for ${targetUser.full_name} (${targetUser.role_key})`,
        ipAddress: req.ip ?? '',
      });

      if (!result.ok) {
        res.json({ recoverable: false, reason: result.reason });
        return;
      }

      res.json({
        recoverable: true,
        password: result.password,
        updatedAt: cred.updated_at,
        persistentVault: isCredentialVaultPersistent(),
      });
    },
  );

  // Audit log when admin copies a credential
  router.post(
    '/credentials/:userId/audit-copy',
    requireAuth,
    requirePermission('credentials', 'read'),
    (req: AuthRequest, res) => {
      const targetUserId = Number(req.params['userId']);
      const db = getDb();
      const targetUser = db
        .prepare('SELECT full_name, role_key FROM users WHERE id = ?')
        .get(targetUserId) as { full_name: string; role_key: string } | undefined;

      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'CREDENTIAL_COPIED',
        entityType: 'credentials',
        entityId: targetUserId,
        details: `Copied assigned credential for ${targetUser?.full_name ?? 'account'} (${targetUser?.role_key ?? 'user'})`,
        ipAddress: req.ip ?? '',
      });
      res.json({ ok: true });
    },
  );

  // Manually change password for Student / Teacher / Staff (atomic hash + encrypted vault update)
  router.post(
    '/credentials/:userId/change-password',
    requireAuth,
    requirePermission('credentials', 'write'),
    (req: AuthRequest, res) => {
      const targetUserId = Number(req.params['userId']);
      const { password, confirmPassword, revokeSessions = true } = req.body as {
        password?: string;
        confirmPassword?: string;
        revokeSessions?: boolean;
      };

      const check = validatePasswordStrength(password || '', 8);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'Passwords do not match.' });
        return;
      }

      const db = getDb();
      const target = db
        .prepare('SELECT id, full_name, role_key FROM users WHERE id = ? AND deleted_at IS NULL')
        .get(targetUserId) as { id: number; full_name: string; role_key: string } | undefined;

      if (!target) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      if (target.role_key === 'student' || target.role_key === 'teacher') {
        if (!isPasswordUniqueForRole(password!, target.role_key, targetUserId)) {
          res.status(409).json({
            error: `This password is already assigned to another active ${target.role_key}. Please choose a unique password.`,
          });
          return;
        }
      }

      const newHash = hashPassword(password!);
      const lookupHash =
        target.role_key === 'student' || target.role_key === 'teacher'
          ? computeLoginLookupHash(password!, target.role_key)
          : null;

      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare(
          `UPDATE users
           SET password_hash = ?,
               login_lookup_hash = ?,
               session_version = session_version + ?,
               updated_at = datetime('now')
           WHERE id = ?`,
        ).run(newHash, lookupHash, revokeSessions ? 1 : 0, targetUserId);

        saveUserCredential(targetUserId, password!, req.authUser!.id);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update password.' });
        return;
      }

      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'PASSWORD_CHANGED',
        entityType: 'credentials',
        entityId: targetUserId,
        details: `Updated password for ${target.full_name} (${target.role_key})${revokeSessions ? ' and revoked active sessions' : ''}`,
        ipAddress: req.ip ?? '',
      });

      res.json({ ok: true, persistentVault: isCredentialVaultPersistent() });
    },
  );

  // Revoke active sessions for any account
  router.post(
    '/credentials/:userId/revoke-sessions',
    requireAuth,
    requirePermission('credentials', 'write'),
    (req: AuthRequest, res) => {
      const targetUserId = Number(req.params['userId']);
      const db = getDb();
      const target = db
        .prepare('SELECT id, full_name, role_key FROM users WHERE id = ? AND deleted_at IS NULL')
        .get(targetUserId) as { id: number; full_name: string; role_key: string } | undefined;

      if (!target) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      db.prepare(
        `UPDATE users SET session_version = session_version + 1, updated_at = datetime('now') WHERE id = ?`,
      ).run(targetUserId);

      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'SESSIONS_REVOKED',
        entityType: 'credentials',
        entityId: targetUserId,
        details: `Revoked active login sessions for ${target.full_name} (${target.role_key})`,
        ipAddress: req.ip ?? '',
      });

      res.json({ ok: true });
    },
  );

  return router;
}
