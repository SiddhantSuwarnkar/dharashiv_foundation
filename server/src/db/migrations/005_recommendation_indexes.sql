BEGIN;

-- Stage 1 Candidate Generation indexes for scalable member recommendations
CREATE INDEX IF NOT EXISTS users_active_role_id_idx
    ON users (status, role, id)
    WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS profiles_visible_location_idx
    ON profiles (LOWER(current_city), LOWER(district), LOWER(taluka))
    WHERE profile_visibility->>'profile' = 'true';

CREATE INDEX IF NOT EXISTS profiles_visible_reg_category_idx
    ON profiles (registration_category, profile_completion_percent DESC, id)
    WHERE profile_visibility->>'profile' = 'true';

CREATE INDEX IF NOT EXISTS student_profiles_college_lower_idx
    ON student_profiles (LOWER(college_institution), user_id);

CREATE INDEX IF NOT EXISTS student_profiles_branch_lower_idx
    ON student_profiles (LOWER(branch_department), user_id);

CREATE INDEX IF NOT EXISTS professional_profiles_category_lower_idx
    ON professional_profiles (LOWER(professional_category), user_id);

CREATE INDEX IF NOT EXISTS business_profiles_category_user_idx
    ON business_profiles (category_id, user_id);

CREATE INDEX IF NOT EXISTS event_registrations_user_active_idx
    ON event_registrations (user_id, event_id)
    WHERE status IN ('REGISTERED', 'ATTENDED');

CREATE INDEX IF NOT EXISTS event_registrations_event_active_idx
    ON event_registrations (event_id, user_id)
    WHERE status IN ('REGISTERED', 'ATTENDED');

CREATE INDEX IF NOT EXISTS jobs_posted_by_created_idx
    ON jobs (posted_by, created_at DESC);

CREATE INDEX IF NOT EXISTS announcements_created_by_published_idx
    ON announcements (created_by, published_at DESC)
    WHERE status = 'PUBLISHED';

CREATE INDEX IF NOT EXISTS job_applications_applicant_created_idx
    ON job_applications (applicant_id, created_at DESC);

COMMIT;
