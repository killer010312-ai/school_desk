import { Router } from 'express';
import { EMPTY_SITE_CONTENT, sanitizeMediaUrl, validatePublicEnquiry } from '../../shared/siteContent.ts';
import { type AuthRequest, requireAuth, requirePermission } from '../auth.ts';
import { broadcastNotificationToRole, getDb, recordAuditLog } from '../db.ts';

const enquiryRateLimit = new Map<string, { count: number; resetAt: number }>();

function checkEnquiryRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = enquiryRateLimit.get(ip);
  if (!entry || now > entry.resetAt) {
    enquiryRateLimit.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 12) return false;
  entry.count += 1;
  return true;
}

function mapContentRow(row: Record<string, unknown> | undefined) {
  if (!row) return { ...EMPTY_SITE_CONTENT };
  return {
    overview: String(row['overview'] ?? ''),
    vision: String(row['vision'] ?? ''),
    mission: String(row['mission'] ?? ''),
    philosophy: String(row['philosophy'] ?? ''),
    residentialLife: String(row['residential_life'] ?? ''),
    academicExcellence: String(row['academic_excellence'] ?? ''),
    studentDevelopment: String(row['student_development'] ?? ''),
    disciplineValues: String(row['discipline_values'] ?? ''),
    heroVideoUrl: String(row['hero_video_url'] ?? '/videos/school-campus-loop.mp4'),
    contactAddress: String(row['contact_address'] ?? ''),
    contactPhone: String(row['contact_phone'] ?? ''),
    contactEmail: String(row['contact_email'] ?? ''),
    officeHours: String(row['office_hours'] ?? ''),
    mapNote: String(row['map_note'] ?? ''),
    updatedAt: row['updated_at'] ? String(row['updated_at']) : undefined,
  };
}

function mapFacilityRow(r: Record<string, unknown>) {
  return {
    id: Number(r['id']),
    slug: String(r['slug'] ?? ''),
    title: String(r['title'] ?? ''),
    category: String(r['category'] ?? 'Campus'),
    summary: String(r['summary'] ?? ''),
    details: String(r['details'] ?? ''),
    imageUrl: r['image_url'] ? String(r['image_url']) : null,
    sortOrder: Number(r['sort_order'] ?? 0),
    isVisible: Boolean(r['is_visible']),
  };
}

function mapHighlightRow(r: Record<string, unknown>) {
  return {
    id: Number(r['id']),
    kind: (r['kind'] === 'gallery' ? 'gallery' : 'achievement') as 'achievement' | 'gallery',
    title: String(r['title'] ?? ''),
    subtitle: String(r['subtitle'] ?? ''),
    description: String(r['description'] ?? ''),
    dateLabel: String(r['date_label'] ?? ''),
    category: String(r['category'] ?? 'General'),
    imageUrl: r['image_url'] ? String(r['image_url']) : null,
    sortOrder: Number(r['sort_order'] ?? 0),
    createdAt: r['created_at'] ? String(r['created_at']) : undefined,
  };
}

export function createPublicRouter(): Router {
  const router = Router();

  // ---------------- PUBLIC HOMEPAGE PAYLOAD (NON-PII ONLY) ----------------
  router.get('/public/site', (_req, res) => {
    const db = getDb();
    const today = new Date().toISOString().slice(0, 10);

    const settings = db
      .prepare('SELECT school_name, tagline, logo_url, address, phone, email FROM school_settings WHERE id = 1')
      .get() as Record<string, unknown> | undefined;
    const contentRow = db.prepare('SELECT * FROM site_content WHERE id = 1').get() as Record<string, unknown> | undefined;
    const content = mapContentRow(contentRow);

    // Fallback contact metadata to school_settings when site_content fields are empty
    if (!content.contactAddress && settings?.['address']) content.contactAddress = String(settings['address']);
    if (!content.contactPhone && settings?.['phone']) content.contactPhone = String(settings['phone']);
    if (!content.contactEmail && settings?.['email']) content.contactEmail = String(settings['email']);

    const facilityRows = db
      .prepare('SELECT * FROM site_facilities WHERE is_visible = 1 ORDER BY sort_order ASC, id ASC')
      .all() as Array<Record<string, unknown>>;
    const achievementRows = db
      .prepare("SELECT * FROM site_highlights WHERE kind = 'achievement' ORDER BY sort_order ASC, id DESC LIMIT 24")
      .all() as Array<Record<string, unknown>>;
    const galleryRows = db
      .prepare("SELECT * FROM site_highlights WHERE kind = 'gallery' ORDER BY sort_order ASC, id DESC LIMIT 48")
      .all() as Array<Record<string, unknown>>;
    const eventRows = db
      .prepare('SELECT id, title, description, event_date, start_time, end_time, location, category FROM school_events WHERE event_date >= ? ORDER BY event_date ASC LIMIT 8')
      .all(today) as Array<Record<string, unknown>>;
    const announcementRows = db
      .prepare("SELECT id, title, body, priority, created_at FROM announcements WHERE audience = 'all' ORDER BY created_at DESC LIMIT 6")
      .all() as Array<Record<string, unknown>>;

    const count = (sql: string, ...args: Array<string | number>): number => {
      const r = db.prepare(sql).get(...args) as { cnt: number } | undefined;
      return Number(r?.cnt ?? 0);
    };

    const userCount = count('SELECT COUNT(*) AS cnt FROM users WHERE deleted_at IS NULL');

    res.json({
      schoolName: String(settings?.['school_name'] || 'SCHOOLDESK'),
      tagline: String(settings?.['tagline'] || 'One School. One Connected System.'),
      logoUrl: settings?.['logo_url'] ? String(settings['logo_url']) : null,
      needsSetup: userCount === 0,
      content,
      facilities: facilityRows.map(mapFacilityRow),
      achievements: achievementRows.map(mapHighlightRow),
      gallery: galleryRows.map(mapHighlightRow),
      upcomingEvents: eventRows.map((r) => ({
        id: Number(r['id']),
        title: String(r['title']),
        description: String(r['description'] ?? ''),
        eventDate: String(r['event_date']),
        startTime: String(r['start_time'] ?? ''),
        endTime: String(r['end_time'] ?? ''),
        location: String(r['location'] ?? ''),
        category: String(r['category'] ?? 'Academic'),
      })),
      announcements: announcementRows.map((r) => ({
        id: Number(r['id']),
        title: String(r['title']),
        body: String(r['body']),
        priority: String(r['priority'] ?? 'normal'),
        createdAt: String(r['created_at']),
      })),
      liveCounts: {
        students: count('SELECT COUNT(*) AS cnt FROM students WHERE deleted_at IS NULL'),
        teachers: count('SELECT COUNT(*) AS cnt FROM teachers WHERE deleted_at IS NULL'),
        staff: count('SELECT COUNT(*) AS cnt FROM staff WHERE deleted_at IS NULL'),
        classes: count('SELECT COUNT(*) AS cnt FROM classes WHERE is_archived = 0'),
        hostels: count('SELECT COUNT(*) AS cnt FROM hostels'),
        events: count('SELECT COUNT(*) AS cnt FROM school_events WHERE event_date >= ?', today),
      },
    });
  });

  // ---------------- PUBLIC ADMISSION & CONTACT ENQUIRY SUBMISSION ----------------
  router.post('/public/enquiries', (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkEnquiryRateLimit(ip)) {
      res.status(429).json({ error: 'Too many enquiries submitted recently. Please wait a few minutes and try again.' });
      return;
    }

    const validated = validatePublicEnquiry((req.body ?? {}) as Record<string, unknown>);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const { callerName, email, phone, enquiryType, message } = validated.data;
    const db = getDb();
    const result = db
      .prepare(
        `INSERT INTO enquiries (caller_name, phone, email, enquiry_type, message, status)
         VALUES (?, ?, ?, ?, ?, 'open')`,
      )
      .run(callerName, phone, email, enquiryType, message);

    const refId = Number(result.lastInsertRowid);
    const notifMsg = `${callerName} submitted a ${enquiryType.toLowerCase()} enquiry via the website.`;
    broadcastNotificationToRole('super_admin', `New ${enquiryType} Enquiry`, notifMsg, 'enquiry');
    broadcastNotificationToRole('school_admin', `New ${enquiryType} Enquiry`, notifMsg, 'enquiry');
    broadcastNotificationToRole('principal', `New ${enquiryType} Enquiry`, notifMsg, 'enquiry');
    broadcastNotificationToRole('receptionist', `New ${enquiryType} Enquiry`, notifMsg, 'enquiry');

    res.status(201).json({
      id: refId,
      referenceNo: `ENQ-${String(refId).padStart(4, '0')}`,
      message: 'Your enquiry has been received by the school office.',
    });
  });

  // ---------------- ADMIN CMS: WEBSITE CONTENT ----------------
  router.get('/site/content', requireAuth, requirePermission('settings', 'read'), (_req, res) => {
    const row = getDb().prepare('SELECT * FROM site_content WHERE id = 1').get() as Record<string, unknown> | undefined;
    res.json(mapContentRow(row));
  });

  router.put('/site/content', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const heroVideoUrl = sanitizeMediaUrl(b['heroVideoUrl'] ?? '/videos/school-campus-loop.mp4', false) || '/videos/school-campus-loop.mp4';
    const trim = (v: unknown, max = 3000) => String(v ?? '').trim().slice(0, max);

    getDb()
      .prepare(
        `INSERT INTO site_content (
           id, overview, vision, mission, philosophy, residential_life,
           academic_excellence, student_development, discipline_values,
           hero_video_url, contact_address, contact_phone, contact_email, office_hours, map_note, updated_at
         ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(id) DO UPDATE SET
           overview = excluded.overview,
           vision = excluded.vision,
           mission = excluded.mission,
           philosophy = excluded.philosophy,
           residential_life = excluded.residential_life,
           academic_excellence = excluded.academic_excellence,
           student_development = excluded.student_development,
           discipline_values = excluded.discipline_values,
           hero_video_url = excluded.hero_video_url,
           contact_address = excluded.contact_address,
           contact_phone = excluded.contact_phone,
           contact_email = excluded.contact_email,
           office_hours = excluded.office_hours,
           map_note = excluded.map_note,
           updated_at = datetime('now')`,
      )
      .run(
        trim(b['overview']),
        trim(b['vision']),
        trim(b['mission']),
        trim(b['philosophy']),
        trim(b['residentialLife']),
        trim(b['academicExcellence']),
        trim(b['studentDevelopment']),
        trim(b['disciplineValues']),
        heroVideoUrl,
        trim(b['contactAddress'], 300),
        trim(b['contactPhone'], 60),
        trim(b['contactEmail'], 160),
        trim(b['officeHours'], 160),
        trim(b['mapNote'], 400),
      );

    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'SITE_CONTENT_UPDATED',
      entityType: 'site_content',
      entityId: 1,
      details: 'Updated public school website introduction & contact details',
    });
    res.json({ ok: true });
  });

  // ---------------- ADMIN CMS: FACILITIES ----------------
  router.get('/site/facilities', requireAuth, requirePermission('settings', 'read'), (_req, res) => {
    const rows = getDb()
      .prepare('SELECT * FROM site_facilities ORDER BY sort_order ASC, id ASC')
      .all() as Array<Record<string, unknown>>;
    res.json(rows.map(mapFacilityRow));
  });

  router.post('/site/facilities', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const title = String(b['title'] ?? '').trim().slice(0, 120);
    if (!title) {
      res.status(400).json({ error: 'Facility title is required.' });
      return;
    }
    const slug = (String(b['slug'] ?? title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `facility-${Date.now()}`).slice(0, 80);
    const imageUrl = sanitizeMediaUrl(b['imageUrl'], true) || null;
    try {
      const r = getDb()
        .prepare(
          `INSERT INTO site_facilities (slug, title, category, summary, details, image_url, sort_order, is_visible)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          slug,
          title,
          String(b['category'] ?? 'Campus').trim().slice(0, 60),
          String(b['summary'] ?? '').trim().slice(0, 500),
          String(b['details'] ?? '').trim().slice(0, 2000),
          imageUrl,
          Number(b['sortOrder'] ?? 0),
          b['isVisible'] === false ? 0 : 1,
        );
      recordAuditLog({
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        userRole: req.authUser!.roleKey,
        action: 'SITE_FACILITY_SAVED',
        entityType: 'site_facilities',
        entityId: Number(r.lastInsertRowid),
        details: `Added campus facility "${title}"`,
      });
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'A facility with this slug already exists.' });
    }
  });

  router.put('/site/facilities/:id', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const title = String(b['title'] ?? '').trim().slice(0, 120);
    if (!title) {
      res.status(400).json({ error: 'Facility title is required.' });
      return;
    }
    const imageUrl = sanitizeMediaUrl(b['imageUrl'], true) || null;
    getDb()
      .prepare(
        `UPDATE site_facilities
         SET title = ?, category = ?, summary = ?, details = ?, image_url = ?, sort_order = ?, is_visible = ?
         WHERE id = ?`,
      )
      .run(
        title,
        String(b['category'] ?? 'Campus').trim().slice(0, 60),
        String(b['summary'] ?? '').trim().slice(0, 500),
        String(b['details'] ?? '').trim().slice(0, 2000),
        imageUrl,
        Number(b['sortOrder'] ?? 0),
        b['isVisible'] === false ? 0 : 1,
        id,
      );
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: 'SITE_FACILITY_UPDATED',
      entityType: 'site_facilities',
      entityId: id,
      details: `Updated campus facility "${title}"`,
    });
    res.json({ ok: true });
  });

  router.delete('/site/facilities/:id', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const id = Number(req.params['id']);
    getDb().prepare('DELETE FROM site_facilities WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ---------------- ADMIN CMS: ACHIEVEMENTS & GALLERY ----------------
  router.get('/site/highlights', requireAuth, requirePermission('settings', 'read'), (req, res) => {
    const kind = req.query['kind'];
    const db = getDb();
    const rows =
      kind === 'achievement' || kind === 'gallery'
        ? (db.prepare('SELECT * FROM site_highlights WHERE kind = ? ORDER BY sort_order ASC, id DESC').all(kind) as Array<Record<string, unknown>>)
        : (db.prepare('SELECT * FROM site_highlights ORDER BY kind ASC, sort_order ASC, id DESC').all() as Array<Record<string, unknown>>);
    res.json(rows.map(mapHighlightRow));
  });

  router.post('/site/highlights', requireAuth, requirePermission('settings', 'write'), (req: AuthRequest, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const kind = b['kind'] === 'gallery' ? 'gallery' : 'achievement';
    const title = String(b['title'] ?? '').trim().slice(0, 140);
    if (!title) {
      res.status(400).json({ error: 'Title is required.' });
      return;
    }
    const imageUrl = sanitizeMediaUrl(b['imageUrl'], true) || null;
    const r = getDb()
      .prepare(
        `INSERT INTO site_highlights (kind, title, subtitle, description, date_label, category, image_url, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        kind,
        title,
        String(b['subtitle'] ?? '').trim().slice(0, 180),
        String(b['description'] ?? '').trim().slice(0, 1500),
        String(b['dateLabel'] ?? '').trim().slice(0, 60),
        String(b['category'] ?? (kind === 'gallery' ? 'Campus Life' : 'Academic')).trim().slice(0, 60),
        imageUrl,
        Number(b['sortOrder'] ?? 0),
      );
    recordAuditLog({
      userId: req.authUser!.id,
      userName: req.authUser!.fullName,
      userRole: req.authUser!.roleKey,
      action: kind === 'gallery' ? 'GALLERY_PHOTO_ADDED' : 'ACHIEVEMENT_PUBLISHED',
      entityType: 'site_highlights',
      entityId: Number(r.lastInsertRowid),
      details: `Published ${kind} "${title}"`,
    });
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.delete('/site/highlights/:id', requireAuth, requirePermission('settings', 'write'), (req, res) => {
    getDb().prepare('DELETE FROM site_highlights WHERE id = ?').run(Number(req.params['id']));
    res.json({ ok: true });
  });

  return router;
}
