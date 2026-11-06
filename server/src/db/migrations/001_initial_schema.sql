BEGIN;

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    supabase_uid UUID NOT NULL UNIQUE,
    role VARCHAR(20) NOT NULL
        CHECK (role IN ('SYSTEM_ADMIN', 'GENERAL_MEMBER')),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE profiles (
    id UUID PRIMARY KEY REFERENCES users(id),
    registration_category VARCHAR(50) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    village VARCHAR(150) NOT NULL,
    taluka VARCHAR(150) NOT NULL,
    district VARCHAR(150) NOT NULL,
    current_city VARCHAR(150) NOT NULL,
    date_of_birth DATE NOT NULL,
    gender VARCHAR(30) NOT NULL,
    whatsapp_mobile VARCHAR(20) NOT NULL,
    calling_mobile VARCHAR(20) NOT NULL,
    email VARCHAR(255) NOT NULL,
    profile_completion_percent SMALLINT NOT NULL DEFAULT 0
        CHECK (profile_completion_percent BETWEEN 0 AND 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE student_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    college_institution VARCHAR(255),
    course_degree VARCHAR(255),
    branch_department VARCHAR(255),
    class_year VARCHAR(100),
    profile_completion_percent SMALLINT NOT NULL DEFAULT 0
        CHECK (profile_completion_percent BETWEEN 0 AND 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE professional_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    designation VARCHAR(255),
    organization VARCHAR(255),
    professional_category VARCHAR(150),
    experience VARCHAR(100),
    skills TEXT,
    profile_completion_percent SMALLINT NOT NULL DEFAULT 0
        CHECK (profile_completion_percent BETWEEN 0 AND 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE business_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE business_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES business_categories(id),
    business_type VARCHAR(150),
    business_name VARCHAR(255),
    profile_completion_percent SMALLINT NOT NULL DEFAULT 0
        CHECK (profile_completion_percent BETWEEN 0 AND 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    posted_by UUID NOT NULL REFERENCES users(id),
    business_profile_id UUID REFERENCES business_profiles(id),
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    organization_name VARCHAR(255),
    location VARCHAR(255),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'OPEN', 'CLOSED', 'REJECTED', 'EXPIRED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE job_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    applicant_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL,
    resume_link TEXT NOT NULL,
    cover_letter TEXT NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'APPLIED'
        CHECK (
            status IN (
                'APPLIED',
                'UNDER_REVIEW',
                'SHORTLISTED',
                'REJECTED',
                'HIRED',
                'WITHDRAWN'
            )
        ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT job_applications_job_id_applicant_id_key
        UNIQUE (job_id, applicant_id)
);

CREATE TABLE events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by UUID NOT NULL REFERENCES users(id),
    title VARCHAR(255) NOT NULL,
    description TEXT,
    organizer VARCHAR(255),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ,
    location VARCHAR(255),
    registration_info TEXT,
    banner_url TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'UPCOMING'
        CHECK (status IN ('UPCOMING', 'ONGOING', 'COMPLETED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE event_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'REGISTERED'
        CHECK (status IN ('REGISTERED', 'ATTENDED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT event_registrations_event_id_user_id_key
        UNIQUE (event_id, user_id)
);

CREATE TABLE announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by UUID NOT NULL REFERENCES users(id),
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    published_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'EXPIRED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    notification_type VARCHAR(50) NOT NULL,
    entity_type VARCHAR(50),
    entity_id UUID,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    storage_path TEXT NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100),
    size_bytes BIGINT,
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX profiles_registration_category_idx
    ON profiles (registration_category);
CREATE INDEX users_role_status_idx
    ON users (role, status);
CREATE INDEX business_profiles_category_id_idx
    ON business_profiles (category_id);
CREATE INDEX jobs_posted_by_idx
    ON jobs (posted_by);
CREATE INDEX jobs_business_profile_id_idx
    ON jobs (business_profile_id);
CREATE INDEX jobs_status_created_at_idx
    ON jobs (status, created_at DESC);
CREATE INDEX job_applications_applicant_id_idx
    ON job_applications (applicant_id);
CREATE INDEX events_created_by_idx
    ON events (created_by);
CREATE INDEX events_status_start_at_idx
    ON events (status, start_at);
CREATE INDEX event_registrations_user_id_idx
    ON event_registrations (user_id);
CREATE INDEX announcements_created_by_idx
    ON announcements (created_by);
CREATE INDEX announcements_status_published_at_idx
    ON announcements (status, published_at);
CREATE INDEX notifications_user_read_created_idx
    ON notifications (user_id, read_at, created_at DESC);
CREATE INDEX files_uploaded_by_idx
    ON files (uploaded_by);
CREATE INDEX files_entity_type_entity_id_idx
    ON files (entity_type, entity_id);

COMMIT;
