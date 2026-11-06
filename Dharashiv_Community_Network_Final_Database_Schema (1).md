# Dharashiv Foundation — Final V1 Database Schema

**Cloud-Based Regional Community Network | PostgreSQL + Supabase**

This is the consolidated V1 database design derived from the supplied functional requirements and the three candidate schemas. It is the proposed database contract for the Node.js backend.

**Important:** the source explicitly leaves three decisions unresolved: Student/Professional/Member event creation, Idea Submission eligibility, and whether community joining requires approval. Those are marked TO CONFIRM instead of being invented.

## 1. Architecture

```text
Supabase Auth → users → profiles
                     ├── student_profiles
                     ├── professional_profiles
                     └── business_profiles → business_categories

users → connections
users → jobs → job_applications
users → events → event_registrations
users → announcements
users → notifications
users → student_ideas → idea_status_history
users → files → Supabase Storage
```

### Authentication

Supabase Auth owns authentication, login/logout, passwords, sessions/tokens, and email verification when enabled. Passwords, OTPs, reset tokens, session tokens, and authentication secrets must not be stored in application tables.

## 2. Application Roles

```text
BUSINESS, STUDENT, PROFESSIONAL, MEMBER, ADMIN

Business / Entrepreneur → BUSINESS
Student → STUDENT
Service / Salaried Professional → PROFESSIONAL
Government Service → MEMBER
Self-Employed / Freelancer → MEMBER
Other → MEMBER

ADMIN is never a public registration choice.
```

## 3. Database Tables

### `users`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Internal application user ID |
| supabase_uid | UUID | UNIQUE, NOT NULL, FK → auth.users.id | Supabase Auth identity |
| role | VARCHAR(20) | NOT NULL; BUSINESS/STUDENT/PROFESSIONAL/MEMBER/ADMIN | Authorization role |
| status | VARCHAR(20) | NOT NULL, DEFAULT PENDING; PENDING/ACTIVE/SUSPENDED/REJECTED | Account state |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `profiles`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, FK → users.id | Common profile |
| registration_category | VARCHAR(50) | NOT NULL | Original registration choice |
| full_name | VARCHAR(150) | NOT NULL | Full name |
| village | VARCHAR(150) | NOT NULL | Gaon / village |
| taluka | VARCHAR(150) | NOT NULL | Taluka |
| district | VARCHAR(150) | NOT NULL | District |
| current_city | VARCHAR(150) | NOT NULL | Current city |
| date_of_birth | DATE | NOT NULL | Date of birth |
| gender | VARCHAR(30) | NOT NULL | Gender |
| whatsapp_mobile | VARCHAR(20) | NOT NULL | WhatsApp number |
| calling_mobile | VARCHAR(20) | NOT NULL | Calling/mobile number |
| email | VARCHAR(255) | NOT NULL | Email address |
| profile_completion_percent | SMALLINT | NOT NULL, DEFAULT 0, CHECK 0..100 | Common profile completion |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `student_profiles`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| user_id | UUID | PK, FK → users.id ON DELETE CASCADE | Student owner |
| college_institution | VARCHAR(255) | NULL | College / institution |
| course_degree | VARCHAR(255) | NULL | Course / degree |
| branch_department | VARCHAR(255) | NULL | Branch / department |
| class_year | VARCHAR(100) | NULL | Class / year |
| profile_completion_percent | SMALLINT | NOT NULL, DEFAULT 0, CHECK 0..100 | Student profile completion |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `professional_profiles`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| user_id | UUID | PK, FK → users.id ON DELETE CASCADE | Professional owner |
| designation | VARCHAR(255) | NULL | Designation |
| organization | VARCHAR(255) | NULL | Organization/company |
| professional_category | VARCHAR(150) | NULL | Professional category |
| experience | VARCHAR(100) | NULL | Experience |
| skills | TEXT | NULL | Skills |
| profile_completion_percent | SMALLINT | NOT NULL, DEFAULT 0, CHECK 0..100 | Professional profile completion |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `business_categories`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Category ID |
| name | VARCHAR(150) | UNIQUE, NOT NULL | Business/professional category |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `business_profiles`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Business profile ID |
| user_id | UUID | UNIQUE, NOT NULL, FK → users.id ON DELETE CASCADE | Owning BUSINESS user |
| category_id | UUID | NOT NULL, FK → business_categories.id | Business category |
| business_type | VARCHAR(150) | NULL | Business type |
| business_name | VARCHAR(255) | NULL | Business name if present in frontend |
| profile_completion_percent | SMALLINT | NOT NULL, DEFAULT 0, CHECK 0..100 | Business profile completion |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `connections`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Connection ID |
| requester_id | UUID | NOT NULL, FK → users.id ON DELETE CASCADE | Request sender |
| receiver_id | UUID | NOT NULL, FK → users.id ON DELETE CASCADE | Request receiver |
| status | VARCHAR(20) | NOT NULL, DEFAULT PENDING; PENDING/ACCEPTED/REJECTED/BLOCKED | Connection state |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Request time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `jobs`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Job ID |
| posted_by | UUID | NOT NULL, FK → users.id | Poster; BUSINESS or ADMIN by permission |
| business_profile_id | UUID | NULL, FK → business_profiles.id | Business context |
| title | VARCHAR(255) | NOT NULL | Job title |
| description | TEXT | NOT NULL | Job description |
| organization_name | VARCHAR(255) | NULL | Organization/business information |
| location | VARCHAR(255) | NULL | Job location |
| status | VARCHAR(20) | NOT NULL, DEFAULT PENDING; PENDING/OPEN/CLOSED/REJECTED/EXPIRED | Job state |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `job_applications`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Application ID |
| job_id | UUID | NOT NULL, FK → jobs.id ON DELETE CASCADE | Applied job |
| applicant_id | UUID | NOT NULL, FK → users.id ON DELETE CASCADE | Applicant |
| full_name | VARCHAR(150) | NOT NULL | Submitted full name |
| email | VARCHAR(255) | NOT NULL | Submitted email |
| resume_link | TEXT | NOT NULL | Resume Link / Portfolio |
| cover_letter | TEXT | NOT NULL | Cover letter |
| status | VARCHAR(30) | NOT NULL, DEFAULT APPLIED; APPLIED/UNDER_REVIEW/SHORTLISTED/REJECTED/HIRED/WITHDRAWN | Application status |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Submission time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `events`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Event ID |
| created_by | UUID | NOT NULL, FK → users.id | Creator; BUSINESS and ADMIN confirmed; other roles TO CONFIRM |
| title | VARCHAR(255) | NOT NULL | Event title |
| description | TEXT | NULL | Description |
| organizer | VARCHAR(255) | NULL | Organizer |
| start_at | TIMESTAMPTZ | NOT NULL | Start date/time |
| end_at | TIMESTAMPTZ | NULL | End date/time |
| location | VARCHAR(255) | NULL | Location |
| registration_info | TEXT | NULL | Registration information |
| banner_url | TEXT | NULL | Banner/image reference |
| status | VARCHAR(20) | NOT NULL, DEFAULT UPCOMING; UPCOMING/ONGOING/COMPLETED/CANCELLED | Event status |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `event_registrations`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Registration ID |
| event_id | UUID | NOT NULL, FK → events.id ON DELETE CASCADE | Event |
| user_id | UUID | NOT NULL, FK → users.id ON DELETE CASCADE | Registered user |
| status | VARCHAR(20) | NOT NULL, DEFAULT REGISTERED; REGISTERED/ATTENDED/CANCELLED | Registration state |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Registration time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `announcements`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Announcement ID |
| created_by | UUID | NOT NULL, FK → users.id | Admin author |
| title | VARCHAR(255) | NOT NULL | Title |
| content | TEXT | NOT NULL | Content |
| published_at | TIMESTAMPTZ | NULL | Publication time |
| expires_at | TIMESTAMPTZ | NULL | Optional expiry |
| status | VARCHAR(20) | NOT NULL, DEFAULT DRAFT; DRAFT/PUBLISHED/UNPUBLISHED/EXPIRED | Status |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `notifications`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Notification ID |
| user_id | UUID | NOT NULL, FK → users.id ON DELETE CASCADE | Recipient |
| title | VARCHAR(255) | NOT NULL | Title |
| body | TEXT | NOT NULL | Body |
| notification_type | VARCHAR(50) | NOT NULL | Notification type |
| entity_type | VARCHAR(50) | NULL | Related entity type |
| entity_id | UUID | NULL | Related entity |
| read_at | TIMESTAMPTZ | NULL | NULL means unread |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation time |

### `student_ideas`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | Idea ID |
| submitter_id | UUID | NOT NULL, FK → users.id ON DELETE CASCADE | Idea owner; current Student Portal suggests Student, eligibility remains TO CONFIRM |
| title | VARCHAR(255) | NOT NULL | Idea title |
| description | TEXT | NOT NULL | Idea description |
| status | VARCHAR(40) | NOT NULL, DEFAULT UNDER_REVIEW; UNDER_REVIEW/ADMIN_RESPONDED/SHORTLISTED_FOR_MENTORSHIP/REJECTED | Idea status |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Submission time |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Last update |

### `idea_status_history`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | History ID |
| idea_id | UUID | NOT NULL, FK → student_ideas.id ON DELETE CASCADE | Idea |
| old_status | VARCHAR(40) | NULL | Previous status |
| new_status | VARCHAR(40) | NOT NULL | New status |
| changed_by | UUID | NOT NULL, FK → users.id | Actor |
| comment | TEXT | NULL | Optional comment |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Change time |

### `files`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK, default gen_random_uuid() | File metadata ID |
| uploaded_by | UUID | NOT NULL, FK → users.id | Uploader |
| storage_path | TEXT | NOT NULL | Supabase Storage path |
| original_name | VARCHAR(255) | NOT NULL | Original filename |
| mime_type | VARCHAR(100) | NULL | MIME type |
| size_bytes | BIGINT | NULL | File size |
| entity_type | VARCHAR(50) | NOT NULL | PROFILE_PHOTO / EVENT_COVER / STUDENT_IDEA_DOCUMENT if supported |
| entity_id | UUID | NULL | Related entity |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Upload time |

## 4. Conditional Community Join Requests

If community joining requires approval, enable the following table. If it does not, `users.status` is sufficient for account activation/suspension.

### `community_join_requests`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| id | UUID | PK | Request ID |
| user_id | UUID | FK → users.id | Applicant |
| status | VARCHAR(20) | PENDING / APPROVED / REJECTED | Request state |
| reviewed_by | UUID | nullable FK → users.id | Admin reviewer |
| reviewed_at | TIMESTAMPTZ | nullable | Review time |
| created_at | TIMESTAMPTZ | default NOW() | Creation time |
| updated_at | TIMESTAMPTZ | default NOW() | Last update |

## 5. Core Constraints

```sql
UNIQUE (users.supabase_uid)
UNIQUE (business_profiles.user_id)
UNIQUE (business_categories.name)
CHECK (profiles.profile_completion_percent BETWEEN 0 AND 100)
CHECK (student_profiles.profile_completion_percent BETWEEN 0 AND 100)
CHECK (professional_profiles.profile_completion_percent BETWEEN 0 AND 100)
CHECK (business_profiles.profile_completion_percent BETWEEN 0 AND 100)
CHECK (connections.requester_id <> connections.receiver_id)
UNIQUE (connections.requester_id, connections.receiver_id)
UNIQUE (job_applications.job_id, job_applications.applicant_id)
UNIQUE (event_registrations.event_id, event_registrations.user_id)
```

## 6. Authorization Matrix

| Module | Student | Professional | Business | Member | Admin |
|---|---|---|---|---|---|
| Discover | Yes | Yes | Yes | Yes | Yes |
| View Jobs | Yes | Yes | Yes | Yes | Yes |
| Create Job | No | No | Yes | No | Yes |
| Apply for Job | Yes | Yes | Yes | Yes | Yes, if required |
| View Events | Yes | Yes | Yes | Yes | Yes |
| Create Event | TO CONFIRM | TO CONFIRM | Yes | TO CONFIRM | Yes |
| View Announcements | Yes | Yes | Yes | Yes | Yes |
| Create Announcement | No | No | No | No | Yes |
| Idea Submission | Yes* | TO CONFIRM | TO CONFIRM | TO CONFIRM | Yes/manage |
| Manage Users | No | No | No | No | Yes |
| Approve Join Requests | No | No | No | No | Yes* |

## Phase 3 implementation addendum

The current application uses the later agreed V1 architecture and roles documented in the project README; this original candidate schema remains a historical design reference. The Phase 3 migration [`server/src/db/migrations/002_member_connections.sql`](./server/src/db/migrations/002_member_connections.sql) adds a `connections` table to the existing 13-table V1 schema without changing those tables.

The implemented table uses `recipient_id` (rather than this candidate's `receiver_id`), and the states `PENDING`, `ACCEPTED`, `REJECTED`, and `CANCELLED`. `BLOCKED` is not implemented. A unique expression index over the unordered requester/recipient UUID pair prevents duplicate or reverse-direction relationships; a check prevents self-connections. Both participant FKs cascade on user deletion. Only active `GENERAL_MEMBER` accounts may discover members or participate; discovery returns member IDs and names only, and connection lists omit administrators and inactive accounts. See the project README and Phase 3 implementation report for the API lifecycle and verification.

`*` indicates the qualification/conditional wording in the source requirements.

## 7. Storage

Binary files belong in Supabase Storage; PostgreSQL stores metadata in `files`. Current file types should be limited to features actually implemented. Do not introduce resume file storage for the current job-application flow; use `job_applications.resume_link`.

## 8. Decision Log

| Area | Final V1 decision | Basis |
|---|---|
| Roles | Five application roles are retained. | Explicitly confirmed by the requirements. |
| Registration category | Stored separately in profiles.registration_category. | The requirements distinguish registration selection from authorization role. |
| Student profile | Separate student_profiles table. | Post-login academic profile completion is explicitly described. |
| Professional profile | Separate professional_profiles table. | Post-login professional profile completion is explicitly described. |
| Business profile | Separate business_profiles + business_categories. | Business-specific registration data is explicitly separate. |
| Job application | full_name, email, resume_link, cover_letter. | The requirements explicitly specify these four fields and reject unnecessary resume upload. |
| Event creation | BUSINESS and ADMIN confirmed; Student/Professional/Member TO CONFIRM. | Directly follows the permission matrix. |
| Idea eligibility | submitter_id is retained; eligibility beyond Student Portal evidence is TO CONFIRM. | The requirements explicitly mark this unresolved. |
| Community requests | Conditional community_join_requests table. | The requirements say 'if community joining requires approval'. |
| Storage | files metadata table; no forced resume upload. | Avoids adding functionality not required by the current application form. |
| Security | Backend authorization and/or Supabase RLS. | The requirements explicitly state frontend hiding is insufficient. |

## 9. Changes From the Three Candidate Schemas

### Siddhant → final
- Restored PROFESSIONAL as a real application role.
- Separated registration category from authorization role.
- Reworked profile structure around the five-role requirement.

### Arjun → final
- Kept the stronger users/profiles/business/network/jobs/events/community architecture.
- Kept idea history, constraints, indexes, and backend/RLS security.
- Restored separate student/professional profile extensions.
- Changed `resume_file_id` to `resume_link` to match the current application form.
- Made event creation match the confirmed/TO CONFIRM matrix.
- Made community approval conditional.

### Swapnil → final
- Retained the five-role model, `registration_category`, and role-specific profiles.
- Removed unconfirmed complexity from core V1.
- Consolidated the three drafts into one source-of-truth schema.

## 10. Implementation Boundary

Before migration, confirm only the explicitly unresolved workflows and exact frontend fields where the requirements say the frontend is the source. Do not add fields simply because they are common in similar products.