# Dharashiv Foundation

Dharashiv Foundation is a community network for people connected to Dharashiv. Its V1 application supports account registration and profile completion, member opportunities and events, announcements, and administrative management.

## Technology and architecture

- **Frontend:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4.
- **Backend:** Node.js and Express.js in the separate `server/` package.
- **Identity:** Supabase Cloud Auth provides email/password, email verification, password reset, and Google OAuth. Express verifies access tokens with Supabase.
- **Application data:** PostgreSQL stores local accounts and application data. `users.supabase_uid` contains the Supabase identity UUID; it is not a foreign key to Supabase's remote database.
- **Files:** Express stores uploaded bytes on the Hostinger VPS filesystem. PostgreSQL's `files` table stores metadata. Files are not served from Next.js `public/`.

The browser calls the Express API with a Supabase bearer token. The backend derives the local user ID, role, and account status from the verified token and PostgreSQL; frontend role checks are only for navigation and UX.

## Repository structure

```text
src/
  app/                 Next.js routes and auth callback
  components/          Layout, profile and API-backed feature components
  context/             Supabase session and application identity state
  lib/                 API client and Supabase browser/server helpers
server/
  src/config/          PostgreSQL and Supabase configuration
  src/controllers/     Express request handlers
  src/db/migrations/   Manually executed SQL migrations
  src/middleware/      Authentication, authorization, upload and errors
  src/routes/          Express API routes
  src/services/        Database-backed application operations
  src/storage/         Private filesystem upload and retrieval
  test/                Backend integration and service tests
```

## Authentication and account lifecycle

1. Supabase Auth creates and verifies the identity and manages its session.
2. The `/auth/callback` route exchanges OAuth/email verification codes for a session.
3. New users complete their local profile using `POST /api/auth/complete-registration`; the backend requires a verified email, takes identity/email from Supabase, and creates the PostgreSQL account and profile transactionally.
4. Protected APIs verify the bearer token, load the local account, require `ACTIVE`, and enforce role and ownership rules.
5. Password resets are requested through Supabase Auth and return through the same callback route.

Google OAuth and email delivery require Supabase provider and SMTP configuration. Supabase's redirect allowlist must include the local callback during development and the production callback described in [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md).

## Database

The V1 base schema contains exactly 13 tables: `users`, `profiles`, `student_profiles`, `professional_profiles`, `business_categories`, `business_profiles`, `jobs`, `job_applications`, `events`, `event_registrations`, `announcements`, `notifications`, and `files`. Phase 3 extends that schema with one separate `connections` table.

Migration [`001_initial_schema.sql`](./server/src/db/migrations/001_initial_schema.sql) creates the initial schema in a transaction. It is **not run automatically** by the server. Review and back up the target PostgreSQL database before running it manually; it is intended for an empty database and is not an upgrade script.

Phase 3 adds the separate, additive migration [`002_member_connections.sql`](./server/src/db/migrations/002_member_connections.sql). It creates only the `connections` table and its indexes; run it manually once against a database that already has the V1 tables. The migration stores requester/recipient, `PENDING` / `ACCEPTED` / `REJECTED` / `CANCELLED` state, and timestamps. A unique expression index over the unordered user pair prevents duplicate or reverse-direction relationships, and a check constraint prevents self-connections. Deleting either application account cascades its connection rows.

Migration [`003_platform_upgrade.sql`](./server/src/db/migrations/003_platform_upgrade.sql) is an additive upgrade for an existing database that has migrations 001 and 002 applied. It adds profile biography/interests/visibility and private resume linkage; structured job requirements, deadlines, vacancy limits, hiring counts and application status history/reviewer notes; event draft/deadline/capacity and explicitly simulated payments; pinned announcements; and an audit log for admin role promotions. It creates supporting history/payment/audit tables without recreating the original 13 tables. This migration is not run by the server and has not been applied automatically.

Before applying migration 003, verify that the target has both prior migrations, take a tested backup, and review the SQL. For an existing installation with 001 and 002 applied, apply 003 manually:

```powershell
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f server/src/db/migrations/003_platform_upgrade.sql
```

For a fresh database, apply 001, 002, then 003 in that order. Do not run a migration already applied to the database. Do not run it against production or an unknown/shared database without an approved maintenance and rollback plan.

For a database already running V1, back up the target and apply only the new migration using an operator-configured PostgreSQL connection string, for example:

```powershell
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f server/src/db/migrations/002_member_connections.sql
```

`psql` does not automatically load `server/.env`; configure `DATABASE_URL` securely in the operator shell first. Do not rerun `001_initial_schema.sql` against an initialized database. Verify the migration target and backup before applying any migration in a shared or production environment.

## Roles and permissions

- `SYSTEM_ADMIN`: administer members and categories; manage jobs, applications, events, registrations, announcements, and administrative notifications.
- `GENERAL_MEMBER`: view and edit their own profile; upload their own profile image; browse active member names, manage their own connection requests and accepted connections, browse jobs and events, apply or register, read published announcements, and manage only their own notifications.

Student, professional, and business classifications are profile information, not authorization roles. Member discovery is limited to active General Members. Public profile fields are redacted according to each member's visibility settings; email and phone are hidden unless explicitly enabled, and professional/education details are independently opt-in. Administrator and inactive accounts are not discoverable. Connection requests are member-to-member only. Private messaging, student idea submissions, and WhatsApp broadcasts remain outside the current scope.

## Implemented functionality

- Supabase email/password and Google OAuth flows, email verification, password reset, logout, and account-status checks.
- PostgreSQL registration, profile retrieval/editing, optional student/professional/business profile details, and database-backed business category choices.
- Private uploads and authenticated downloads for profile images, reusable member resumes, job application resumes, and announcement attachments.
- Member discovery and a basic connection request lifecycle: send, accept, reject, cancel, list accepted connections, and remove a connection.
- Admin-managed structured jobs and application status history/internal reviewer notes; admin-managed events and capacity-aware registrations with clearly simulated payment records; admin announcements and user-scoped notifications.
- Admin member analytics, controlled active-member promotion with role-change audit history, and dedicated administration views for applications and registrations.
- PostgreSQL-backed admin/member dashboards, category and member management, and validated server-side search, filtering, sorting, and pagination.
- Express security headers, origin allowlisting, API request limits, authentication endpoint rate limits, centralized errors, and graceful PostgreSQL-backed startup/shutdown.

### API overview

- Auth: `GET /api/auth/me`, `POST /api/auth/complete-registration`, and public `GET /api/auth/business-categories`.
- Profile/files: `GET/PATCH /api/profile/me`, `GET /api/profile/business-categories`, profile-image and private-resume upload/removal, and authorized `GET /api/files/:fileId`.
- Jobs: `/api/jobs` and `/api/jobs/:jobId/applications`, with structured job fields, profile/upload/link resume choices, member application listing/withdrawal, and admin review/status/history/hiring operations.
- Events: `/api/events` and event registration endpoints, with deadlines/capacity, explicit confirmation for simulated payments, member-scoped registration, and admin attendance/payment-record management. Simulated transactions do not charge real money and must not be presented as payment-gateway transactions.
- Announcements: `/api/announcements` for admin publishing and member read access, including admin attachment management.
- Connections (active `GENERAL_MEMBER` only): `GET /api/connections/members`, `POST /api/connections/requests`, `GET /api/connections/requests/incoming`, `GET /api/connections/requests/outgoing`, `PATCH /api/connections/requests/:connectionId/accept`, `PATCH /api/connections/requests/:connectionId/reject`, `DELETE /api/connections/requests/:connectionId` to cancel an outgoing request, `GET /api/connections/accepted`, and `DELETE /api/connections/accepted/:connectionId` to remove an accepted connection.
- Notifications: `/api/notifications` for the authenticated account's notifications and read state.
- Public member profiles: `GET /api/members` and `GET /api/members/:memberId` return active General Members after privacy redaction.
- Admin: `/api/admin/dashboard`, `/api/admin/members`, `/api/admin/members/analytics`, `/api/admin/members/:memberId/promote`, `/api/admin/role-changes`, `/api/admin/applications`, `/api/admin/registrations`, and business-category management endpoints.

Applying `003_platform_upgrade.sql` is required before using the profile visibility/resume controls, the richer job/event APIs, member analytics, or audited role promotion. Job applications store only private reviewer notes; member responses never include those notes. Only active System Admins can promote another active General Member, and each promotion is recorded in the role-change audit table.

Protected API errors use a consistent `{ error: { code, message } }` response shape. List APIs validate pagination, filter, search, and sort query parameters and use server-side counts and allowlisted sort columns.

### Connection request lifecycle

Only active `GENERAL_MEMBER` accounts can discover other active General Members or participate in connections. A request moves from `PENDING` to `ACCEPTED` or `REJECTED`; its requester may cancel a pending request, and either participant may remove an accepted connection (recorded as `CANCELLED`). The database allows only one row for an unordered pair. Sending again after a rejected, cancelled, or removed relationship reuses that row as a new pending request. Duplicate pending requests, reverse-direction conflicts, and duplicate accepted connections return HTTP 409. Discovery and connection lists return names only, never email addresses or phone numbers. Messaging is not implemented.

## Local setup

Prerequisites: a supported Node.js LTS release, npm, PostgreSQL, and a Supabase project.

1. Install frontend packages from the repository root:

   ```powershell
   npm install
   ```

2. Copy `.env.local.example` to `.env.local` and supply the Supabase project URL and **publishable** key. Set `NEXT_PUBLIC_API_URL=http://localhost:5000`.
3. Copy `server/.env.example` to `server/.env`; set the local PostgreSQL connection values and matching Supabase URL/publishable key. Keep secrets in `.env`, which is ignored by Git.
4. Create an empty local PostgreSQL database, then execute migrations `001_initial_schema.sql`, `002_member_connections.sql`, and `003_platform_upgrade.sql` in order, as described below. For an existing installation, execute only unapplied migrations after backing up and verifying the target.
5. Provision one trusted `SYSTEM_ADMIN` through a DBA-controlled operation after verifying the operator's Supabase UID and active local account. Public registration never grants an admin role. Use that admin UI to add business categories before business-category registration is needed.
6. Start the backend in one terminal:

   ```powershell
   Set-Location server
   npm install
   npm run dev
   ```

7. Start the frontend in a second terminal from the repository root:

   ```powershell
   npm run dev
   ```

The frontend is served at `http://localhost:3000`; Express listens on port 5000. The backend checks PostgreSQL before listening. `GET http://localhost:5000/api/health` is a liveness response; it does not expose database details.

### Environment variables

Frontend `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_API_URL`

Backend `server/.env`:

- `PORT`, `NODE_ENV`, `CORS_ORIGINS`, `TRUST_PROXY`
- `API_RATE_LIMIT`, `AUTH_RATE_LIMIT`, `MUTATION_RATE_LIMIT`
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL`, optional `DB_SSL_CA_PATH`, and `DB_POOL_MAX`
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`
- `FILE_STORAGE_DIR` (optional for local development; required as an absolute private path in production)

Never put database passwords, Supabase secret/service-role keys, or OAuth client secrets into a `NEXT_PUBLIC_` variable. The publishable key is intentionally used in the browser. See [`.env.local.example`](./.env.local.example), [`server/.env.example`](./server/.env.example), and [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md).

### Supabase local settings

For local development, add `http://localhost:3000/auth/callback` to the Supabase Auth redirect URL allowlist. Enable Google as an Auth provider only after configuring the provider credentials in Supabase. Configure SMTP in Supabase before relying on verification and password-reset email delivery.

## Migration instructions

Take and verify a database backup first. For a **new, empty** database, with `DATABASE_URL` set in the shell (do not put it in source control), run from the project root:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/src/db/migrations/001_initial_schema.sql
```

On Windows PowerShell, use `psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f 'server/src/db/migrations/001_initial_schema.sql'`. The SQL file includes its own transaction. Do not run this migration against an existing application database without a separately reviewed upgrade plan.

## Development and verification commands

From the repository root:

```powershell
npm run dev
npx tsc --noEmit
npx eslint
npm run build
```

From `server/`:

```powershell
npm run dev
npm start
npm test
```

Backend tests include service-level authorization/validation checks and PostgreSQL integration tests that create uniquely identified temporary records and clean up records created by the tests. Run them only against an isolated development/test database, never production. A live browser flow, Supabase email delivery, Google OAuth, and reset-email round trips require manual verification with configured Supabase credentials.

## Deployment preparation

See [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) for separate local and production configuration, Hostinger VPS process management, Nginx/HTTPS examples, Supabase redirect requirements, backups, migration safety, and operational logging. No deployment is performed by this repository's build or start commands.
