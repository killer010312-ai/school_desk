import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type QueryConstraint,
} from 'firebase/firestore';
import type { UserSession } from '../shared/types.ts';
import { OperationType, db, handleFirestoreError } from './firebase.ts';

export type AnyRecord = Record<string, unknown>;

export function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'seconds' in val) {
    const s = Number((val as { seconds: number }).seconds);
    if (!Number.isNaN(s)) return new Date(s * 1000).toISOString();
  }
  return new Date().toISOString();
}

export function cleanRecord<T = AnyRecord>(raw: AnyRecord | undefined): T {
  if (!raw) return {} as T;
  const out: AnyRecord = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v instanceof Timestamp) {
      out[k] = v.toDate().toISOString();
    } else if (v && typeof v === 'object' && 'seconds' in v && 'nanoseconds' in v) {
      out[k] = toIso(v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

/**
 * Strip undefined values because Firestore rejects explicit undefined fields.
 */
export function stripUndefined(obj: AnyRecord): AnyRecord {
  const out: AnyRecord = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export async function nextId(counterName: string): Promise<number> {
  const safeName = counterName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const ref = doc(db, 'counters', safeName);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists() ? Number(snap.data()?.['value'] ?? 0) : 0;
      const next = current + 1;
      tx.set(ref, { value: next, updatedAt: serverTimestamp() });
      return next;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `counters/${safeName}`);
  }
}

export async function getDocData<T = AnyRecord>(col: string, id: string | number): Promise<T | null> {
  const docId = String(id);
  try {
    const snap = await getDoc(doc(db, col, docId));
    if (!snap.exists()) return null;
    return cleanRecord<T>(snap.data() as AnyRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${col}/${docId}`);
  }
}

export async function listDocs<T = AnyRecord>(
  col: string,
  constraints: QueryConstraint[] = [],
  maxItems = 300,
): Promise<T[]> {
  try {
    const q = query(collection(db, col), ...constraints, limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => cleanRecord<T>(d.data() as AnyRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, col);
  }
}

export async function createDocWithId<T = AnyRecord>(
  col: string,
  data: AnyRecord,
  explicitId?: string | number,
): Promise<{ id: number; data: T }> {
  const numericId =
    explicitId !== undefined && !Number.isNaN(Number(explicitId))
      ? Number(explicitId)
      : await nextId(col);
  const docId = explicitId !== undefined ? String(explicitId) : String(numericId);
  const payload = stripUndefined({
    ...data,
    id: numericId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, col, docId), payload);
    return {
      id: numericId,
      data: cleanRecord<T>({
        ...data,
        id: numericId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${col}/${docId}`);
  }
}

export async function upsertDoc(
  col: string,
  docId: string | number,
  data: AnyRecord,
  isNew = false,
): Promise<void> {
  const idStr = String(docId);
  const payload = stripUndefined({
    ...data,
    ...(isNew ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, col, idStr), payload, { merge: !isNew });
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `${col}/${idStr}`);
  }
}

export async function patchDoc(col: string, docId: string | number, data: AnyRecord): Promise<void> {
  const idStr = String(docId);
  const payload = stripUndefined({
    ...data,
    updatedAt: serverTimestamp(),
  });
  try {
    await updateDoc(doc(db, col, idStr), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${col}/${idStr}`);
  }
}

export async function removeDoc(col: string, docId: string | number): Promise<void> {
  const idStr = String(docId);
  try {
    await deleteDoc(doc(db, col, idStr));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${col}/${idStr}`);
  }
}

export async function recordAudit(
  actor: UserSession | null,
  action: string,
  entityType: string,
  entityId: string | number = '',
  details = '',
  actorAuthUid = '',
): Promise<void> {
  try {
    if (!actorAuthUid) return;
    const id = await nextId('audit_logs');
    await setDoc(doc(db, 'audit_logs', String(id)), {
      id,
      actorAuthUid,
      userId: actor?.id ?? 0,
      userName: String(actor?.fullName ?? 'System').slice(0, 160),
      userRole: String(actor?.roleKey ?? 'system').slice(0, 64),
      action: String(action).slice(0, 100),
      entityType: String(entityType).slice(0, 80),
      entityId: String(entityId).slice(0, 80),
      details: String(details).slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-critical audit write failure should never break primary user action
  }
}

export async function createNotificationForUser(
  userId: number,
  title: string,
  message: string,
  category = 'general',
  recipientAuthUid = '',
): Promise<void> {
  try {
    const id = await nextId('notifications');
    await setDoc(doc(db, 'notifications', String(id)), {
      id,
      userId,
      recipientAuthUid: recipientAuthUid || '',
      title: String(title).slice(0, 160),
      message: String(message).slice(0, 1000),
      category: String(category).slice(0, 64),
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-critical notification failure
  }
}

export async function broadcastNotificationToRole(
  roleKey: string,
  title: string,
  message: string,
  category = 'general',
): Promise<void> {
  try {
    const users = await listDocs<AnyRecord>('users', [where('roleKey', '==', roleKey)], 50);
    await Promise.all(
      users
        .filter((u) => u['isActive'] === true && !u['deletedAt'])
        .map((u) =>
          createNotificationForUser(
            Number(u['id']),
            title,
            message,
            category,
            String(u['authUid'] ?? ''),
          ),
        ),
    );
  } catch {
    // Non-critical
  }
}

export async function syncPublicStats(): Promise<void> {
  try {
    const [students, teachers, staff, classes, hostels, events] = await Promise.all([
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('teachers', [], 300).catch(() => []),
      listDocs<AnyRecord>('staff', [], 300).catch(() => []),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
      listDocs<AnyRecord>('hostels', [], 100).catch(() => []),
      listDocs<AnyRecord>('school_events', [], 200).catch(() => []),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    await setDoc(
      doc(db, 'public_config', 'site_stats'),
      {
        initialized: true,
        students: students.filter((s) => !s['deletedAt']).length,
        teachers: teachers.filter((t) => !t['deletedAt']).length,
        staff: staff.filter((s) => !s['deletedAt']).length,
        classes: classes.filter((c) => !c['isArchived']).length,
        hostels: hostels.length,
        events: events.filter((e) => String(e['eventDate'] ?? '') >= today).length,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch {
    // Non-critical aggregate refresh
  }
}

export { where, limit, query, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp };
