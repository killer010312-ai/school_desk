import { doc, getDoc, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { EMPTY_SITE_CONTENT, sanitizeMediaUrl, validatePublicEnquiry } from '../../shared/siteContent.ts';
import { db } from '../firebase.ts';
import {
  checkPublicSchoolStatus,
  getCachedFirebaseUser,
  initializeSchoolWithFirebase,
  logoutFirebase,
  resolveUserSession,
} from '../firebaseAuth.ts';
import {
  type AnyRecord,
  broadcastNotificationToRole,
  createDocWithId,
  getDocData,
  listDocs,
  nextId,
  patchDoc,
  recordAudit,
  removeDoc,
  upsertDoc,
} from '../firebaseDb.ts';
import { HttpError, type RouteContext, matchPattern, num, requireUser, str } from './routerTypes.ts';

function mapContent(raw: AnyRecord | null) {
  if (!raw) return { ...EMPTY_SITE_CONTENT };
  return {
    overview: String(raw['overview'] ?? ''),
    vision: String(raw['vision'] ?? ''),
    mission: String(raw['mission'] ?? ''),
    philosophy: String(raw['philosophy'] ?? ''),
    residentialLife: String(raw['residentialLife'] ?? ''),
    academicExcellence: String(raw['academicExcellence'] ?? ''),
    studentDevelopment: String(raw['studentDevelopment'] ?? ''),
    disciplineValues: String(raw['disciplineValues'] ?? ''),
    heroVideoUrl: String(raw['heroVideoUrl'] ?? '/videos/school-campus-loop.mp4'),
    contactAddress: String(raw['contactAddress'] ?? ''),
    contactPhone: String(raw['contactPhone'] ?? ''),
    contactEmail: String(raw['contactEmail'] ?? ''),
    officeHours: String(raw['officeHours'] ?? ''),
    mapNote: String(raw['mapNote'] ?? ''),
    updatedAt: raw['updatedAt'] ? String(raw['updatedAt']) : undefined,
  };
}

export async function handlePublicAndAuthRoutes(ctx: RouteContext): Promise<{ matched: true; data: unknown } | { matched: false }> {
  const { method, path, body } = ctx;

  // /auth/status
  if (method === 'GET' && path === '/auth/status') {
    const status = await checkPublicSchoolStatus();
    const fbUser = getCachedFirebaseUser();
    return {
      matched: true,
      data: {
        needsSetup: status.needsSetup,
        authenticated: Boolean(fbUser && ctx.user),
        schoolName: status.schoolName,
        tagline: status.tagline,
        logoUrl: status.logoUrl,
        credentialVaultPersistent: true,
      },
    };
  }

  // /auth/setup
  if (method === 'POST' && path === '/auth/setup') {
    const fbUser = getCachedFirebaseUser();
    if (!fbUser) {
      throw new HttpError('Please sign in with Google first to initialize your school.', 401);
    }
    const session = await initializeSchoolWithFirebase({
      fbUser,
      schoolName: str(body['schoolName'], 200) || 'SCHOOLDESK',
      fullName: str(body['fullName'], 160),
    });
    return { matched: true, data: { token: 'firebase', user: session } };
  }

  // /auth/me
  if (method === 'GET' && path === '/auth/me') {
    const fbUser = getCachedFirebaseUser();
    if (fbUser && !ctx.user) {
      const resolved = await resolveUserSession(fbUser);
      if (resolved) return { matched: true, data: { user: resolved } };
    }
    const user = requireUser(ctx);
    return { matched: true, data: { user } };
  }

  // /auth/logout
  if (method === 'POST' && path === '/auth/logout') {
    await logoutFirebase();
    return { matched: true, data: { ok: true } };
  }

  // /auth/profile
  if (method === 'PATCH' && path === '/auth/profile') {
    const user = requireUser(ctx);
    const fullName = str(body['fullName'], 160) || user.fullName;
    const photoUrl = body['photoUrl'] !== undefined ? (sanitizeMediaUrl(body['photoUrl'], true) || null) : user.photoUrl;
    await patchDoc('users', user.id, { fullName, photoUrl });
    await patchDoc('auth_profiles', ctx.authUid, { fullName });
    return { matched: true, data: { ok: true } };
  }

  // /auth/reauth (verified Google session already proves identity)
  if (method === 'POST' && path === '/auth/reauth') {
    requireUser(ctx);
    return { matched: true, data: { reauthToken: 'firebase-verified' } };
  }

  // /public/site
  if (method === 'GET' && path === '/public/site') {
    const today = new Date().toISOString().slice(0, 10);
    const [settingsSnap, contentSnap, statsSnap, facilities, achievements, gallery, events, announcements] =
      await Promise.all([
        getDoc(doc(db, 'public_config', 'school_settings')).catch(() => null),
        getDoc(doc(db, 'public_config', 'site_content')).catch(() => null),
        getDoc(doc(db, 'public_config', 'site_stats')).catch(() => null),
        listDocs<AnyRecord>('site_facilities', [where('isVisible', '==', true)], 50).catch(() => []),
        listDocs<AnyRecord>('site_highlights', [where('kind', '==', 'achievement')], 24).catch(() => []),
        listDocs<AnyRecord>('site_highlights', [where('kind', '==', 'gallery')], 48).catch(() => []),
        listDocs<AnyRecord>('school_events', [where('isPublic', '==', true)], 50).catch(() => []),
        listDocs<AnyRecord>('announcements', [where('audience', '==', 'all')], 6).catch(() => []),
      ]);

    const settings = settingsSnap?.exists() ? (settingsSnap.data() as AnyRecord) : null;
    const content = mapContent(contentSnap?.exists() ? (contentSnap.data() as AnyRecord) : null);
    if (!content.contactAddress && settings?.['address']) content.contactAddress = String(settings['address']);
    if (!content.contactPhone && settings?.['phone']) content.contactPhone = String(settings['phone']);
    if (!content.contactEmail && settings?.['email']) content.contactEmail = String(settings['email']);

    const stats = statsSnap?.exists() ? (statsSnap.data() as AnyRecord) : null;

    facilities.sort((a, b) => num(a['sortOrder']) - num(b['sortOrder']) || num(a['id']) - num(b['id']));
    achievements.sort((a, b) => num(a['sortOrder']) - num(b['sortOrder']) || num(b['id']) - num(a['id']));
    gallery.sort((a, b) => num(a['sortOrder']) - num(b['sortOrder']) || num(b['id']) - num(a['id']));
    const upcomingEvents = events
      .filter((e) => String(e['eventDate'] ?? '') >= today)
      .sort((a, b) => String(a['eventDate']).localeCompare(String(b['eventDate'])))
      .slice(0, 8);
    announcements.sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')));

    return {
      matched: true,
      data: {
        schoolName: String(settings?.['schoolName'] || 'SCHOOLDESK'),
        tagline: String(settings?.['tagline'] || 'One School. One Connected System.'),
        logoUrl: settings?.['logoUrl'] ? String(settings['logoUrl']) : null,
        needsSetup: !(stats?.['initialized'] === true),
        content,
        facilities: facilities.map((r) => ({
          id: num(r['id']),
          slug: String(r['slug'] ?? ''),
          title: String(r['title'] ?? ''),
          category: String(r['category'] ?? 'Campus'),
          summary: String(r['summary'] ?? ''),
          details: String(r['details'] ?? ''),
          imageUrl: r['imageUrl'] ? String(r['imageUrl']) : null,
          sortOrder: num(r['sortOrder']),
          isVisible: Boolean(r['isVisible']),
        })),
        achievements: achievements.map((r) => ({
          id: num(r['id']),
          kind: 'achievement' as const,
          title: String(r['title'] ?? ''),
          subtitle: String(r['subtitle'] ?? ''),
          description: String(r['description'] ?? ''),
          dateLabel: String(r['dateLabel'] ?? ''),
          category: String(r['category'] ?? 'Academic'),
          imageUrl: r['imageUrl'] ? String(r['imageUrl']) : null,
          sortOrder: num(r['sortOrder']),
          createdAt: r['createdAt'] ? String(r['createdAt']) : undefined,
        })),
        gallery: gallery.map((r) => ({
          id: num(r['id']),
          kind: 'gallery' as const,
          title: String(r['title'] ?? ''),
          subtitle: String(r['subtitle'] ?? ''),
          description: String(r['description'] ?? ''),
          dateLabel: String(r['dateLabel'] ?? ''),
          category: String(r['category'] ?? 'Campus Life'),
          imageUrl: r['imageUrl'] ? String(r['imageUrl']) : null,
          sortOrder: num(r['sortOrder']),
          createdAt: r['createdAt'] ? String(r['createdAt']) : undefined,
        })),
        upcomingEvents: upcomingEvents.map((r) => ({
          id: num(r['id']),
          title: String(r['title'] ?? ''),
          description: String(r['description'] ?? ''),
          eventDate: String(r['eventDate'] ?? ''),
          startTime: String(r['startTime'] ?? ''),
          endTime: String(r['endTime'] ?? ''),
          location: String(r['location'] ?? ''),
          category: String(r['category'] ?? 'Academic'),
        })),
        announcements: announcements.map((r) => ({
          id: num(r['id']),
          title: String(r['title'] ?? ''),
          body: String(r['body'] ?? ''),
          priority: String(r['priority'] ?? 'normal'),
          createdAt: String(r['createdAt'] ?? new Date().toISOString()),
        })),
        liveCounts: {
          students: num(stats?.['students']),
          teachers: num(stats?.['teachers']),
          staff: num(stats?.['staff']),
          classes: num(stats?.['classes']),
          hostels: num(stats?.['hostels']),
          events: upcomingEvents.length,
        },
      },
    };
  }

  // /public/enquiries
  if (method === 'POST' && path === '/public/enquiries') {
    const validated = validatePublicEnquiry(body);
    if (!validated.ok) throw new HttpError(validated.error, 400);
    const { callerName, email, phone, enquiryType, message } = validated.data;
    const refId = Math.floor(Date.now() % 1_000_000_000);
    const docId = `enq-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await setDoc(doc(db, 'enquiries', docId), {
      id: refId,
      callerName,
      phone,
      email,
      enquiryType,
      message,
      followUpDate: '',
      status: 'open',
      createdAt: serverTimestamp(),
    });
    const notifMsg = `${callerName} submitted a ${enquiryType.toLowerCase()} enquiry via the website.`;
    if (ctx.user) {
      await Promise.all([
        broadcastNotificationToRole('super_admin', `New ${enquiryType} Enquiry`, notifMsg, 'enquiry'),
        broadcastNotificationToRole('principal', `New ${enquiryType} Enquiry`, notifMsg, 'enquiry'),
        broadcastNotificationToRole('receptionist', `New ${enquiryType} Enquiry`, notifMsg, 'enquiry'),
      ]);
    }
    return {
      matched: true,
      data: {
        id: refId,
        referenceNo: `ENQ-${String(refId).slice(-4).padStart(4, '0')}`,
        message: 'Your enquiry has been received by the school office.',
      },
    };
  }

  // CMS: /site/content
  if (method === 'GET' && path === '/site/content') {
    requireUser(ctx);
    const data = await getDocData<AnyRecord>('public_config', 'site_content');
    return { matched: true, data: mapContent(data) };
  }
  if (method === 'PUT' && path === '/site/content') {
    const user = requireUser(ctx);
    const heroVideoUrl = sanitizeMediaUrl(body['heroVideoUrl'] ?? '/videos/school-campus-loop.mp4', false) || '/videos/school-campus-loop.mp4';
    await upsertDoc('public_config', 'site_content', {
      overview: str(body['overview'], 3000),
      vision: str(body['vision'], 3000),
      mission: str(body['mission'], 3000),
      philosophy: str(body['philosophy'], 3000),
      residentialLife: str(body['residentialLife'], 3000),
      academicExcellence: str(body['academicExcellence'], 3000),
      studentDevelopment: str(body['studentDevelopment'], 3000),
      disciplineValues: str(body['disciplineValues'], 3000),
      heroVideoUrl,
      contactAddress: str(body['contactAddress'], 300),
      contactPhone: str(body['contactPhone'], 60),
      contactEmail: str(body['contactEmail'], 160),
      officeHours: str(body['officeHours'], 160),
      mapNote: str(body['mapNote'], 400),
    });
    await recordAudit(user, 'SITE_CONTENT_UPDATED', 'site_content', 1, 'Updated public website content', ctx.authUid);
    return { matched: true, data: { ok: true } };
  }

  // CMS: /site/facilities
  if (method === 'GET' && path === '/site/facilities') {
    requireUser(ctx);
    const rows = await listDocs<AnyRecord>('site_facilities', [], 100);
    rows.sort((a, b) => num(a['sortOrder']) - num(b['sortOrder']) || num(a['id']) - num(b['id']));
    return { matched: true, data: rows };
  }
  if (method === 'POST' && path === '/site/facilities') {
    const user = requireUser(ctx);
    const title = str(body['title'], 120);
    if (!title) throw new HttpError('Facility title is required.', 400);
    const slug = (str(body['slug'] || title, 80).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `facility-${Date.now()}`);
    const id = await nextId('site_facilities');
    await setDoc(doc(db, 'site_facilities', String(id)), {
      id,
      slug,
      title,
      category: str(body['category'] || 'Campus', 60),
      summary: str(body['summary'], 500),
      details: str(body['details'], 2000),
      imageUrl: sanitizeMediaUrl(body['imageUrl'], true) || '',
      sortOrder: num(body['sortOrder']),
      isVisible: body['isVisible'] !== false,
      updatedAt: serverTimestamp(),
    });
    await recordAudit(user, 'SITE_FACILITY_SAVED', 'site_facilities', id, `Added facility "${title}"`, ctx.authUid);
    return { matched: true, data: { id } };
  }
  const facMatch = matchPattern('/site/facilities/:id', path);
  if (facMatch && method === 'PUT') {
    const user = requireUser(ctx);
    const id = num(facMatch['id']);
    const existing = await getDocData<AnyRecord>('site_facilities', id);
    if (!existing) throw new HttpError('Facility not found.', 404);
    const title = str(body['title'], 120) || String(existing['title']);
    await upsertDoc('site_facilities', id, {
      id,
      slug: String(existing['slug']),
      title,
      category: str(body['category'] ?? existing['category'], 60),
      summary: str(body['summary'] ?? existing['summary'], 500),
      details: str(body['details'] ?? existing['details'], 2000),
      imageUrl: sanitizeMediaUrl(body['imageUrl'], true) || '',
      sortOrder: num(body['sortOrder'] ?? existing['sortOrder']),
      isVisible: body['isVisible'] !== false,
    });
    await recordAudit(user, 'SITE_FACILITY_UPDATED', 'site_facilities', id, `Updated facility "${title}"`, ctx.authUid);
    return { matched: true, data: { ok: true } };
  }
  if (facMatch && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('site_facilities', facMatch['id']);
    return { matched: true, data: { ok: true } };
  }

  // CMS: /site/highlights
  if (method === 'GET' && path === '/site/highlights') {
    requireUser(ctx);
    const kind = ctx.query.get('kind');
    const rows =
      kind === 'achievement' || kind === 'gallery'
        ? await listDocs<AnyRecord>('site_highlights', [where('kind', '==', kind)], 100)
        : await listDocs<AnyRecord>('site_highlights', [], 100);
    rows.sort((a, b) => num(a['sortOrder']) - num(b['sortOrder']) || num(b['id']) - num(a['id']));
    return { matched: true, data: rows };
  }
  if (method === 'POST' && path === '/site/highlights') {
    const user = requireUser(ctx);
    const kind = body['kind'] === 'gallery' ? 'gallery' : 'achievement';
    const title = str(body['title'], 140);
    if (!title) throw new HttpError('Title is required.', 400);
    const created = await createDocWithId('site_highlights', {
      kind,
      title,
      subtitle: str(body['subtitle'], 180),
      description: str(body['description'], 1500),
      dateLabel: str(body['dateLabel'], 60),
      category: str(body['category'] || (kind === 'gallery' ? 'Campus Life' : 'Academic'), 60),
      imageUrl: sanitizeMediaUrl(body['imageUrl'], true) || '',
      sortOrder: num(body['sortOrder']),
    });
    await recordAudit(user, kind === 'gallery' ? 'GALLERY_PHOTO_ADDED' : 'ACHIEVEMENT_PUBLISHED', 'site_highlights', created.id, title, ctx.authUid);
    return { matched: true, data: { id: created.id } };
  }
  const hlMatch = matchPattern('/site/highlights/:id', path);
  if (hlMatch && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('site_highlights', hlMatch['id']);
    return { matched: true, data: { ok: true } };
  }

  return { matched: false };
}
