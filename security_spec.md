# SCHOOLDESK Firestore Security Specification

## 1. Data Invariants
1. Default-deny catch-all: Any path not explicitly matched is denied.
2. Verified identity gate: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`, except strictly public homepage reads (`public_config`, `site_facilities`, `site_highlights`, `school_events`, `announcements` where `audience == 'all'`) and validated public enquiry submissions (`enquiries` create).
3. Bootstrapped Super Administrator: `killer010312@gmail.com` (only when `email_verified == true`) or any UID registered in `/admins/{uid}`.
4. Privilege escalation prevention: Non-admin users can never write to `/admins/{uid}` or `/roles/{roleKey}`, and can never alter `roleKey`, `portal`, or `isActive` on `/auth_profiles/{uid}` or `/users/{userId}`.
5. PII/PHI isolation: `/users`, `/students`, `/teachers`, `/staff`, `/student_medical_info`, and `/enquiries` restrict reads to authorized RBAC roles or the matching owner.
6. Immutable timestamps & audit integrity: `createdAt` and `updatedAt` require `request.time`. `/audit_logs` are strictly append-only (no client update or delete).
7. Personal notebook isolation: `/notebooks` and `/notebook_pages` enforce `ownerAuthUid == request.auth.uid` on both single-doc access and `list` queries.
8. Strict ID and payload validation: Single-document operations validate `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and every string/list checks `.size()` bounds.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Spoof**: `auth.token.email = "killer010312@gmail.com"`, `email_verified = false` attempting to read `/students/1` -> `PERMISSION_DENIED`.
2. **Self-Role Escalation on Profile Create**: Non-admin creating `/auth_profiles/{uid}` with `roleKey: "super_admin"` when their `/users/{userId}` record has `roleKey: "student"` -> `PERMISSION_DENIED`.
3. **Admin Marker Injection**: Non-admin creating `/admins/{uid}` -> `PERMISSION_DENIED`.
4. **Shadow Field Update on Enquiry**: Anonymous caller creating `/enquiries/1` with extra field `isApproved: true` -> `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: Creating `/enquiries/1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Reading or creating `/students/` with a 200-character document ID containing spaces/symbols -> `PERMISSION_DENIED`.
7. **PII Blanket List**: Unauthenticated or student user running `list` on `/users` or `/enquiries` -> `PERMISSION_DENIED`.
8. **Cross-User Notebook Read**: Student A reading or listing Student B's `/notebooks` -> `PERMISSION_DENIED`.
9. **Audit Log Tampering**: Any user (even staff) attempting `update` or `delete` on `/audit_logs/1` -> `PERMISSION_DENIED`.
10. **Medical Record Leak**: Student or unprivileged staff attempting to read `/student_medical_info/1` -> `PERMISSION_DENIED`.
11. **Oversized String Poisoning**: Submitting `/enquiries/1` with a 5,000-char `message` (exceeds `2000`) -> `PERMISSION_DENIED`.
12. **Role Permission Tampering**: Non-admin updating `/roles/student` to grant `settings.write: true` -> `PERMISSION_DENIED`.
