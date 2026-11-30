# Platform Upgrade Implementation Plan

## Audit findings

### Existing functionality to preserve

- Next.js 16 / React 19 frontend, separate Express 5 backend, PostgreSQL application data, Supabase Cloud Auth.
- Authenticated API middleware resolves local account role/status from the database; route middleware protects member/admin routes server-side.
- Migrations are manually applied SQL files. The repository has `001_initial_schema.sql` and `002_member_connections.sql`; there is no migration runner or applied-migration ledger.
- The current schema contains the original V1 entities plus `connections`. Profiles already have student, professional, and business subprofiles; image and resume uploads use private filesystem storage and authenticated `/api/files/:fileId` retrieval.
- Connections, notifications/read state, admin member management/status transitions, job applications, admin job review, event registration/attendance, announcements, and attachments are already implemented.
- Frontend member/admin pages and feature panels are API-backed. Recent uncommitted frontend restoration work in the working tree is retained and integrated, not overwritten.
- Backend tests use `node:test`, with service tests and PostgreSQL integration tests requiring a configured isolated test database.

### Missing or incomplete requirements

- Discovery returns only member ID, full name, and relationship status. There is no public profile API, profile visibility policy, bio/interests fields, or member-category filtering contract. The self-profile API includes private contact data, so it must not be reused for public profiles.
- Existing job records have only title, description, organization, location, status, and timestamps. There are no structured requirements, employment type, deadline, vacancy count, or hiring progress fields. Application status changes lack reviewer notes/history and admin-wide application search.
- Existing event registrations have no capacity, deadline, fee/payment status, or transaction record. Registration is transactional and duplicate-safe, but does not check capacity.
- Admin member/status tools exist; role promotion/audit and member analytics do not.
- The admin navigation/pages do not expose distinct application, registration, analytics, or role-management sections.
- Admin job/event forms lack preview and the newly requested structured fields. Notifications already support unread counts, single/bulk read and existing workflow notifications.
- The current full lint command includes numerous pre-existing failures under `scratch/` and other untouched files.

## Planned implementation

### Database

Create one additive sequential migration, `003_platform_upgrade.sql`, for:

- Profile biography/interests, privacy settings, and profile-resume file linkage.
- Structured job attributes, deadline, vacancy count, and hiring progress support.
- Application reviewer notes plus append-only status history with actor and timestamp.
- Event registration deadline/capacity/payment configuration; registration payment state and an auditable simulated-payment transaction table.
- System-admin role-change audit records.
- Indexes and constraints for new foreign keys, statuses, deadlines, and lookup/filter paths.

No existing migration will be edited or run. Before applying the new migration to any database, an operator must check the actual schema/migration state, back it up, and review it; this repository has no ledger proving which migrations have run in a particular environment.

### Backend

- Add a privacy-filtered public member lookup/discovery API while retaining current member-only connection authorization.
- Extend profile editing to support optional public fields, visibility controls, and a private profile resume.
- Extend admin job APIs to create/edit/preview structured details, track vacancies/hiring, search applications globally, and record reviewer notes/status history. Resume downloads remain authorized and private.
- Enforce event deadline and capacity under a row lock; add per-event fee configuration and simulated payment records only (no real gateway).
- Add admin registration queries, analytics, and audited General Member-to-System Admin promotion. Do not expose a demotion path; preserve at least one active administrator.
- Reuse notifications, authentication, rate limiting, parameterized SQL, and current upload validation/storage patterns.

### Frontend

- Preserve the current member dashboard, Discover, Network, role guards, and existing API client.
- Extend discovery/profile editor with supported profile data and visibility controls, and use only privacy-filtered profile responses.
- Add admin applications, registrations, analytics, and role-management pages using existing layouts and real endpoints.
- Upgrade job/event forms and member application/registration flows for new fields and mock-payment disclosure.
- Replace redundant admin navigation entries only where a new dedicated page supersedes them; do not remove existing account-status workflows.
- Preserve responsive, loading, empty, error, success, and destructive-confirmation behavior.

### Security and privacy

- Keep all admin actions behind `SYSTEM_ADMIN` middleware and member actions behind `GENERAL_MEMBER` middleware.
- Never return Supabase identifiers, credentials, internal notes, or private profile fields in public discovery/profile responses.
- Apply visibility settings on the server; default newly added sensitive-field visibility to private.
- Keep resume bytes outside public static directories and require owner/admin authorization at download time.
- Validate all client-provided enum, status, numeric, date, and profile values; parameterize SQL; enforce capacity, hiring limits, and uniqueness transactionally.
- Simulated payment records must be explicitly identified as simulated and must not imply real money movement.

## Implementation and verification checklist

- [x] Inspect current repository, schema, auth, API patterns, UI and tests.
- [x] Document the audit and implementation approach before coding.
- [x] Add and review a backward-compatible migration; do not execute it against an unknown/live database.
- [x] Implement and unit test server-side privacy, role/audit, job, application, event-capacity, simulated-payment, and announcement-pinning rules.
- [x] Implement member/admin screens and navigation using the existing API/auth architecture.
- [x] Run backend tests against the configured test database. Service/auth/connections tests pass; the announcement PostgreSQL integration test requires migration 003 and currently fails because `announcements.is_pinned` is absent.
- [x] Run changed-file ESLint, TypeScript, production build, and `git diff --check`.
- [x] Update README and `UPGRADE_IMPLEMENTATION_REPORT.md` with actual outcomes and remaining migration/manual steps.
- [ ] After review and backup, apply migration 003 to the intended database, then rerun the complete backend integration suite against that migrated database.
