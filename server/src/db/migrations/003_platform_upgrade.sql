BEGIN;

ALTER TABLE profiles
    ADD COLUMN biography TEXT,
    ADD COLUMN interests TEXT,
    ADD COLUMN profile_visibility JSONB NOT NULL
        DEFAULT '{"profile":true,"email":false,"phone":false,"professional":false,"education":false}'::jsonb,
    ADD COLUMN resume_file_id UUID REFERENCES files(id) ON DELETE SET NULL,
    ADD CONSTRAINT profiles_visibility_object_check
        CHECK (
            jsonb_typeof(profile_visibility) = 'object'
            AND COALESCE(jsonb_typeof(profile_visibility -> 'profile') = 'boolean', FALSE)
            AND COALESCE(jsonb_typeof(profile_visibility -> 'email') = 'boolean', FALSE)
            AND COALESCE(jsonb_typeof(profile_visibility -> 'phone') = 'boolean', FALSE)
            AND COALESCE(jsonb_typeof(profile_visibility -> 'professional') = 'boolean', FALSE)
            AND COALESCE(jsonb_typeof(profile_visibility -> 'education') = 'boolean', FALSE)
        );

ALTER TABLE business_profiles
    ADD COLUMN business_description TEXT,
    ADD COLUMN website VARCHAR(2000);

ALTER TABLE jobs
    ADD COLUMN responsibilities TEXT,
    ADD COLUMN required_qualifications TEXT,
    ADD COLUMN required_skills TEXT,
    ADD COLUMN employment_type VARCHAR(30),
    ADD COLUMN experience_requirement VARCHAR(150),
    ADD COLUMN compensation VARCHAR(255),
    ADD COLUMN application_deadline TIMESTAMPTZ,
    ADD COLUMN total_vacancies INTEGER,
    ADD COLUMN hired_count INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT jobs_employment_type_check
        CHECK (employment_type IS NULL OR employment_type IN
            ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'TEMPORARY', 'INTERNSHIP', 'FREELANCE')),
    ADD CONSTRAINT jobs_total_vacancies_check
        CHECK (total_vacancies IS NULL OR total_vacancies >= 0),
    ADD CONSTRAINT jobs_hired_count_check
        CHECK (hired_count >= 0 AND
            (total_vacancies IS NULL OR hired_count <= total_vacancies));

ALTER TABLE job_applications
    ADD COLUMN reviewer_notes TEXT,
    ADD COLUMN resume_file_id UUID REFERENCES files(id) ON DELETE SET NULL;

CREATE TABLE job_application_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
    previous_status VARCHAR(30),
    new_status VARCHAR(30) NOT NULL
        CHECK (new_status IN ('APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'REJECTED', 'HIRED', 'WITHDRAWN')),
    changed_by UUID NOT NULL REFERENCES users(id),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT job_application_history_previous_status_check
        CHECK (previous_status IS NULL OR previous_status IN
            ('APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'REJECTED', 'HIRED', 'WITHDRAWN'))
);

INSERT INTO job_application_status_history
    (application_id, previous_status, new_status, changed_by, changed_at)
SELECT id, NULL, status, applicant_id, created_at
FROM job_applications
WHERE status = 'APPLIED';

ALTER TABLE events
    DROP CONSTRAINT events_status_check,
    ADD CONSTRAINT events_status_check
        CHECK (status IN ('DRAFT', 'UPCOMING', 'ONGOING', 'COMPLETED', 'CANCELLED')),
    ADD COLUMN registration_deadline TIMESTAMPTZ,
    ADD COLUMN capacity INTEGER,
    ADD COLUMN is_paid BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN registration_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD CONSTRAINT events_capacity_check CHECK (capacity IS NULL OR capacity >= 0),
    ADD CONSTRAINT events_registration_fee_check
        CHECK (registration_fee >= 0 AND
            (is_paid OR registration_fee = 0));

ALTER TABLE announcements
    ADD COLUMN is_pinned BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE event_registrations
    ADD COLUMN payment_status VARCHAR(20) NOT NULL DEFAULT 'NOT_REQUIRED'
        CHECK (payment_status IN ('NOT_REQUIRED', 'PENDING', 'PAID', 'FAILED', 'REFUNDED'));

CREATE TABLE event_payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_id UUID NOT NULL
        REFERENCES event_registrations(id) ON DELETE CASCADE,
    transaction_reference VARCHAR(80) NOT NULL UNIQUE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    provider VARCHAR(20) NOT NULL DEFAULT 'SIMULATED'
        CHECK (provider = 'SIMULATED'),
    status VARCHAR(30) NOT NULL DEFAULT 'SIMULATED_SUCCESS'
        CHECK (status = 'SIMULATED_SUCCESS'),
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE system_role_change_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_user_id UUID NOT NULL REFERENCES users(id),
    changed_by UUID NOT NULL REFERENCES users(id),
    previous_role VARCHAR(20) NOT NULL
        CHECK (previous_role IN ('SYSTEM_ADMIN', 'GENERAL_MEMBER')),
    new_role VARCHAR(20) NOT NULL
        CHECK (new_role IN ('SYSTEM_ADMIN', 'GENERAL_MEMBER')),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT system_role_change_not_same_check CHECK (previous_role <> new_role)
);

CREATE INDEX job_application_status_history_application_changed_idx
    ON job_application_status_history (application_id, changed_at DESC);
CREATE INDEX job_application_status_history_changed_by_idx
    ON job_application_status_history (changed_by);
CREATE INDEX profiles_resume_file_id_idx
    ON profiles (resume_file_id) WHERE resume_file_id IS NOT NULL;
CREATE INDEX job_applications_resume_file_id_idx
    ON job_applications (resume_file_id) WHERE resume_file_id IS NOT NULL;
CREATE INDEX jobs_application_deadline_idx
    ON jobs (application_deadline) WHERE status = 'OPEN';
CREATE INDEX jobs_employment_type_status_idx
    ON jobs (employment_type, status);
CREATE INDEX events_registration_deadline_idx
    ON events (registration_deadline) WHERE status IN ('UPCOMING', 'ONGOING');
CREATE INDEX event_registrations_payment_status_idx
    ON event_registrations (payment_status, event_id);
CREATE INDEX event_payment_transactions_created_by_idx
    ON event_payment_transactions (created_by, created_at DESC);
CREATE INDEX event_payment_transactions_registration_idx
    ON event_payment_transactions (registration_id, created_at DESC);
CREATE INDEX system_role_change_audit_target_changed_idx
    ON system_role_change_audit (target_user_id, changed_at DESC);
CREATE INDEX system_role_change_audit_actor_changed_idx
    ON system_role_change_audit (changed_by, changed_at DESC);

COMMIT;
