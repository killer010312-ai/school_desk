import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { BUILT_IN_ROLES, DEFAULT_GRADING_SCALE, hasPermission } from '../shared/rbac.ts';
import type { PortalKey, RoleRecord, UserSession } from '../shared/types.ts';
import { ADMIN_EMAIL, OperationType, auth, db, googleProvider, handleFirestoreError } from './firebase.ts';
import { type AnyRecord, cleanRecord, getDocData, listDocs, nextId, recordAudit } from './firebaseDb.ts';

let cachedSession: UserSession | null = null;
let cachedFirebaseUser: FirebaseUser | null = null;

export function getCachedSession(): UserSession | null {
  return cachedSession;
}

export function getCachedFirebaseUser(): FirebaseUser | null {
  return cachedFirebaseUser;
}

export function setCachedSession(session: UserSession | null): void {
  cachedSession = session;
}

export async function waitForAuthReady(): Promise<FirebaseUser | null> {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      cachedFirebaseUser = fbUser;
      unsub();
      resolve(fbUser);
    });
  });
}

export function subscribeToAuth(cb: (fbUser: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, (fbUser) => {
    cachedFirebaseUser = fbUser;
    cb(fbUser);
  });
}

export async function ensureSystemRoles(): Promise<void> {
  const existing = await listDocs<AnyRecord>('roles', [], 50).catch(() => []);
  if (existing.length >= BUILT_IN_ROLES.length) return;
  for (let i = 0; i < BUILT_IN_ROLES.length; i++) {
    const r = BUILT_IN_ROLES[i];
    const ref = doc(db, 'roles', r.key);
    const snap = await getDoc(ref).catch(() => null);
    if (!snap || !snap.exists()) {
      await setDoc(ref, {
        id: i + 1,
        roleKey: r.key,
        label: r.label,
        portal: r.portal,
        description: r.description,
        isSystem: true,
        permissions: r.permissions,
        updatedAt: serverTimestamp(),
      });
    }
  }
}

export async function getRoleMap(): Promise<Map<string, RoleRecord>> {
  const rows = await listDocs<RoleRecord>('roles', [], 100).catch(() => []);
  const map = new Map<string, RoleRecord>();
  for (const r of rows) {
    map.set(r.roleKey, r);
  }
  if (map.size === 0) {
    BUILT_IN_ROLES.forEach((b, idx) => {
      map.set(b.key, {
        id: idx + 1,
        roleKey: b.key,
        label: b.label,
        portal: b.portal,
        description: b.description,
        isSystem: true,
        permissions: b.permissions as Record<string, { read: boolean; write: boolean }>,
      });
    });
  }
  return map;
}

export async function checkPublicSchoolStatus(): Promise<{
  needsSetup: boolean;
  schoolName: string;
  tagline: string;
  logoUrl: string | null;
}> {
  try {
    const [settingsSnap, statsSnap] = await Promise.all([
      getDoc(doc(db, 'public_config', 'school_settings')),
      getDoc(doc(db, 'public_config', 'site_stats')),
    ]);
    const settings = settingsSnap.exists() ? settingsSnap.data() : null;
    const stats = statsSnap.exists() ? statsSnap.data() : null;
    return {
      needsSetup: !(stats?.['initialized'] === true),
      schoolName: String(settings?.['schoolName'] || 'SCHOOLDESK'),
      tagline: String(settings?.['tagline'] || 'One School. One Connected System.'),
      logoUrl: settings?.['logoUrl'] ? String(settings['logoUrl']) : null,
    };
  } catch {
    return {
      needsSetup: true,
      schoolName: 'SCHOOLDESK',
      tagline: 'One School. One Connected System.',
      logoUrl: null,
    };
  }
}

export async function signInWithGooglePopup(): Promise<FirebaseUser> {
  const cred = await signInWithPopup(auth, googleProvider);
  cachedFirebaseUser = cred.user;
  return cred.user;
}

export async function resolveUserSession(fbUser: FirebaseUser): Promise<UserSession | null> {
  const email = (fbUser.email || '').trim().toLowerCase();
  if (!fbUser.emailVerified || !email) {
    return null;
  }

  const isBootstrapped = email === ADMIN_EMAIL.toLowerCase();

  const VALID_PORTALS: PortalKey[] = ['office', 'teacher', 'student', 'staff', 'warden', 'parent'];

  // Check if auth_profiles/{uid} already exists
  let profile: AnyRecord | null = null;
  let profileExists = false;
  try {
    const profileSnap = await getDoc(doc(db, 'auth_profiles', fbUser.uid));
    if (profileSnap.exists()) {
      profileExists = true;
      profile = profileSnap.data() as AnyRecord;
    }
  } catch {
    profile = null;
  }

  if (profileExists) {
    if (!profile || profile['isActive'] !== true) {
      return null;
    }
    const roleMap = await getRoleMap();
    const roleKey = String(profile['roleKey'] || (isBootstrapped ? 'super_admin' : 'student'));
    const role = roleMap.get(roleKey);
    const portal = (role?.portal ?? profile['portal'] ?? 'office') as PortalKey;
    const userDocId = String(profile['userId'] ?? '');
    const numericUserId = Number(userDocId) || 0;

    let userDoc: AnyRecord | null = null;
    if (userDocId) {
      try {
        const userSnap = await getDoc(doc(db, 'users', userDocId));
        if (userSnap.exists()) {
          userDoc = cleanRecord<AnyRecord>(userSnap.data() as AnyRecord);
        }
      } catch {
        userDoc = null;
      }
    }

    const resolvedUserId = Number(userDoc?.['id'] ?? numericUserId) || 0;
    const findLinkedId = async (col: 'students' | 'teachers' | 'staff', shouldCheck: boolean): Promise<number | null> => {
      if (!shouldCheck || !resolvedUserId) return null;
      try {
        const snap = await getDocs(query(collection(db, col), where('userId', '==', resolvedUserId), limit(5)));
        const match = snap.docs.find((d) => !d.data()?.['deletedAt']);
        return match ? Number(match.data()?.['id'] ?? match.id) || null : null;
      } catch {
        return null;
      }
    };

    const [linkedStudentId, linkedTeacherId, linkedStaffId] = await Promise.all([
      findLinkedId('students', portal === 'student' || hasPermission(role?.permissions, 'students', 'read')),
      findLinkedId('teachers', portal === 'teacher' || hasPermission(role?.permissions, 'teachers', 'read')),
      findLinkedId('staff', portal === 'staff' || portal === 'warden' || hasPermission(role?.permissions, 'staff', 'read')),
    ]);

    const session: UserSession = {
      id: resolvedUserId,
      fullName: String(userDoc?.['fullName'] ?? profile['fullName'] ?? fbUser.displayName ?? email),
      email,
      identifier: userDoc?.['identifier'] ? String(userDoc['identifier']) : null,
      roleKey,
      roleLabel: role?.label ?? roleKey,
      portal,
      permissions: role?.permissions ?? {},
      isActive: true,
      photoUrl: userDoc?.['photoUrl'] ? String(userDoc['photoUrl']) : fbUser.photoURL ?? null,
      linkedStudentId,
      linkedTeacherId,
      linkedStaffId,
      sessionVersion: Number(userDoc?.['sessionVersion'] ?? 1),
      mustChangePassword: false,
    };
    cachedSession = session;
    return session;
  }

  // Otherwise check if a pre-created user matches this verified email
  const matchedEntry = await (async (): Promise<{ docId: string; data: AnyRecord } | null> => {
    try {
      const snap = await getDocs(query(collection(db, 'users'), where('email', '==', email), limit(10)));
      const found = snap.docs.find((d) => {
        const data = d.data() as AnyRecord;
        return data['isActive'] === true && !data['deletedAt'];
      });
      return found ? { docId: found.id, data: found.data() as AnyRecord } : null;
    } catch {
      return null;
    }
  })();

  if (matchedEntry) {
    const matched = matchedEntry.data;
    const userDocId = matchedEntry.docId;
    const roleMap = await getRoleMap();
    const roleKey = String(matched['roleKey'] || 'staff').trim();
    const role = roleMap.get(roleKey);
    const candidatePortal = (role?.portal ?? 'staff') as PortalKey;
    const portal: PortalKey = VALID_PORTALS.includes(candidatePortal) ? candidatePortal : 'staff';
    const safeFullName = String(matched['fullName'] ?? fbUser.displayName ?? email).trim().slice(0, 160) || email.slice(0, 160);

    try {
      await setDoc(doc(db, 'auth_profiles', fbUser.uid), {
        uid: fbUser.uid,
        userId: userDocId,
        email,
        fullName: safeFullName,
        roleKey,
        portal,
        isActive: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `auth_profiles/${fbUser.uid}`);
    }

    if (matched['authUid'] !== fbUser.uid) {
      try {
        await setDoc(
          doc(db, 'users', userDocId),
          { authUid: fbUser.uid, updatedAt: serverTimestamp() },
          { merge: true },
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${userDocId}`);
      }
    }

    const numericId = Number(matched['id'] ?? userDocId) || 0;
    const session: UserSession = {
      id: numericId,
      fullName: safeFullName,
      email,
      identifier: matched['identifier'] ? String(matched['identifier']) : null,
      roleKey,
      roleLabel: role?.label ?? roleKey,
      portal,
      permissions: role?.permissions ?? {},
      isActive: true,
      photoUrl: matched['photoUrl'] ? String(matched['photoUrl']) : fbUser.photoURL ?? null,
      linkedStudentId: null,
      linkedTeacherId: null,
      linkedStaffId: null,
      sessionVersion: Number(matched['sessionVersion'] ?? 1),
      mustChangePassword: false,
    };
    cachedSession = session;
    return session;
  }

  // Bootstrapped admin signing in before setup is completed
  if (isBootstrapped) {
    return null;
  }

  return null;
}

export async function initializeSchoolWithFirebase(params: {
  fbUser: FirebaseUser;
  schoolName: string;
  fullName: string;
}): Promise<UserSession> {
  const email = (params.fbUser.email || '').trim().toLowerCase();
  if (!params.fbUser.emailVerified || email !== ADMIN_EMAIL.toLowerCase()) {
    throw new Error(`Only the authorized administrator Google account (${ADMIN_EMAIL}) can initialize this school.`);
  }

  const cleanSchool = params.schoolName.trim().slice(0, 200) || 'SCHOOLDESK';
  const cleanName = params.fullName.trim().slice(0, 160) || params.fbUser.displayName || 'Super Administrator';

  // 1. Register admin marker
  await setDoc(doc(db, 'admins', params.fbUser.uid), {
    email,
    grantedAt: serverTimestamp(),
  });

  // 2. Ensure built-in RBAC roles exist
  await ensureSystemRoles();

  // 3. Create primary Super Administrator user record
  const userId = await nextId('users');
  await setDoc(doc(db, 'users', String(userId)), {
    id: userId,
    authUid: params.fbUser.uid,
    fullName: cleanName,
    email,
    identifier: 'ADMIN-001',
    roleKey: 'super_admin',
    isActive: true,
    photoUrl: params.fbUser.photoURL ?? null,
    sessionVersion: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 4. Create auth_profile mapping
  await setDoc(doc(db, 'auth_profiles', params.fbUser.uid), {
    uid: params.fbUser.uid,
    userId: String(userId),
    email,
    fullName: cleanName,
    roleKey: 'super_admin',
    portal: 'office',
    isActive: true,
    updatedAt: serverTimestamp(),
  });

  // 5. Initialize non-PII public config & stats (zero fabricated student/staff records!)
  await setDoc(doc(db, 'public_config', 'school_settings'), {
    schoolName: cleanSchool,
    tagline: 'One School. One Connected System.',
    logoUrl: null,
    address: '',
    phone: '',
    email,
    website: '',
    currency: 'USD',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    schoolStartTime: '08:00',
    schoolEndTime: '15:00',
    periodsPerDay: 7,
    periodDurationMinutes: 45,
    lowAttendanceThreshold: 75,
    gradingScale: DEFAULT_GRADING_SCALE,
    activeAcademicYearId: null,
    updatedAt: serverTimestamp(),
  });

  await setDoc(doc(db, 'public_config', 'site_content'), {
    overview: '',
    vision: '',
    mission: '',
    philosophy: '',
    residentialLife: '',
    academicExcellence: '',
    studentDevelopment: '',
    disciplineValues: '',
    heroVideoUrl: '/videos/school-campus-loop.mp4',
    contactAddress: '',
    contactPhone: '',
    contactEmail: email,
    officeHours: '',
    mapNote: '',
    updatedAt: serverTimestamp(),
  });

  await setDoc(doc(db, 'public_config', 'site_stats'), {
    initialized: true,
    students: 0,
    teachers: 0,
    staff: 0,
    classes: 0,
    hostels: 0,
    events: 0,
    updatedAt: serverTimestamp(),
  });

  const superRole = (await getRoleMap()).get('super_admin');
  const session: UserSession = {
    id: userId,
    fullName: cleanName,
    email,
    identifier: 'ADMIN-001',
    roleKey: 'super_admin',
    roleLabel: superRole?.label ?? 'Super Administrator',
    portal: 'office',
    permissions: superRole?.permissions ?? {},
    isActive: true,
    photoUrl: params.fbUser.photoURL ?? null,
    linkedStudentId: null,
    linkedTeacherId: null,
    linkedStaffId: null,
    sessionVersion: 1,
    mustChangePassword: false,
  };
  cachedSession = session;

  await recordAudit(session, 'SCHOOL_INITIALIZED', 'school_settings', 1, `Initialized ${cleanSchool} with Firebase`, params.fbUser.uid);
  return session;
}

export async function logoutFirebase(): Promise<void> {
  cachedSession = null;
  cachedFirebaseUser = null;
  await signOut(auth);
}
