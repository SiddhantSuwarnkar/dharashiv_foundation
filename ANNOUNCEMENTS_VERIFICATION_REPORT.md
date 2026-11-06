# Announcements Verification Report

## Summary

**PASS** — The announcement creation failure was reproduced against PostgreSQL, fixed, and verified through HTTP requests using isolated test records. No schema or frontend changes were required.

## 1. Root cause

Creating an announcement failed with PostgreSQL error `42P08` (`inconsistent types deduced for parameter $4`). The INSERT used `$4` both as a `VARCHAR` status value and in a comparison that inferred `text`. PostgreSQL rejected the statement, causing the API to return HTTP 500.

The status parameter in the publication timestamp expression is now explicitly cast to `VARCHAR`.

A second read-path issue was also fixed: announcements were selected with an inner join to `profiles`, which hid announcements if their author had no profile row. Reads now use a left join.

## 2. Backend files modified

- [server/src/services/announcements.js](./server/src/services/announcements.js)
- [server/test/core-services.test.js](./server/test/core-services.test.js)
- [server/test/announcements-integration.test.js](./server/test/announcements-integration.test.js)

## 3. Frontend files modified

**None.** The existing admin and member pages already use the shared [AnnouncementsPanel](./src/components/features/AnnouncementsPanel.tsx) and the existing announcement APIs. The admin page enables management actions; the member page is read-only.

## 4. Database changes

**None.** The live `announcements` and `notifications` columns, status check, defaults, and foreign keys match the existing migration:

- `announcements.created_by` references `users.id`.
- `announcements.status` defaults to `DRAFT` and permits `DRAFT`, `PUBLISHED`, `UNPUBLISHED`, and `EXPIRED`.
- Publication and expiration timestamps are nullable `TIMESTAMPTZ` values.
- `notifications.user_id` references `users.id` with cascade deletion.
- Announcement files use the existing polymorphic `files.entity_type` / `entity_id` association.

The integration test used a temporary announcement and attachments and removed its notification, metadata, and stored files after verification.

## 5. API endpoints verified

All endpoints require an active authenticated application account. Mutations require `SYSTEM_ADMIN`, except notification read operations, which are scoped to the authenticated user.

- `GET /api/announcements` — search, status filtering, sorting, and pagination.
- `GET /api/announcements/:announcementId` — details, with missing/invalid ID handling.
- `POST /api/announcements` — draft or published creation.
- `PATCH /api/announcements/:announcementId` — editing and status transitions.
- `DELETE /api/announcements/:announcementId` — announcement, attachment, and associated notification cleanup.
- `POST /api/announcements/:announcementId/files` — attachment upload.
- `DELETE /api/announcements/:announcementId/files/:fileId` — attachment removal.
- `GET /api/files/:fileId` — authorized attachment retrieval.
- `GET /api/notifications` and `PATCH /api/notifications/:notificationId/read` — announcement notification listing and read state.

There is no separate publish endpoint; publishing and unpublishing are status changes through `PATCH`.

## 6. Admin functionality

**PASS** — HTTP integration verified draft creation, admin listing/filtering, updates, publishing, unpublishing, deletion, expiration date persistence, invalid IDs, and member mutation rejection.

Repeated requests that leave an announcement in `PUBLISHED` do not generate duplicate notifications. Publishing an announcement with an already elapsed expiration date is rejected.

## 7. Member functionality

**PASS** — HTTP integration verified that members can retrieve published, unexpired announcements and cannot retrieve drafts or unpublished announcements. Expired announcements are excluded from member lists and details. Member create, update, and delete requests are rejected.

## 8. Notification functionality

**PASS** — Publishing generates database notifications for active general members. Repeated publication does not duplicate notifications. The member-facing notification list and mark-read endpoint were verified; mark-all-read remains scoped to the authenticated user in service tests. Deleting the announcement removes its associated notifications.

## 9. Attachment functionality

**PASS** — Integration verified PDF upload, database metadata, authorized retrieval only while the announcement is published and unexpired, attachment deletion, and storage cleanup when the announcement is deleted. Invalid file content/MIME is rejected with `415`; files over the existing 5 MB limit are rejected with `413`.

## 10. Verification results

- Backend automated tests: **PASS**, 35 tests.
- Announcement HTTP/PostgreSQL integration: **PASS**, isolated real database records and test Supabase-token verification.
- Database persistence and cleanup: **PASS**.
- Backend JavaScript syntax checks: **PASS**.
- Frontend TypeScript check (`npx tsc --noEmit`): **PASS**.
- ESLint on announcement frontend files: **PASS**.
- Production frontend build (`npm run build`): **PASS**.
- `git diff --check`: **PASS**.

## 11. Remaining issues and limits

- Live interactive browser testing was **NOT TESTED** because the shared browser session's access token had expired. The announcement endpoints were instead exercised directly over HTTP with a test token verifier and real PostgreSQL.
- Expiration is enforced in member-facing APIs using `expires_at`. There is no background job that automatically changes a stored `PUBLISHED` status to `EXPIRED`; administrators can set the existing `EXPIRED` status manually.
- No unrelated authentication, jobs, events, or frontend behavior was changed.
