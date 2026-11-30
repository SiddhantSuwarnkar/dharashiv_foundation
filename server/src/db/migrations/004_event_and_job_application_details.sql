BEGIN;

-- Add attendee contact and confirmation details to event registrations
ALTER TABLE event_registrations
    ADD COLUMN IF NOT EXISTS full_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS email VARCHAR(255),
    ADD COLUMN IF NOT EXISTS phone VARCHAR(20),
    ADD COLUMN IF NOT EXISTS notes TEXT;

-- Add comprehensive internship / job qualification fields to job applications
ALTER TABLE job_applications
    ADD COLUMN IF NOT EXISTS phone VARCHAR(20),
    ADD COLUMN IF NOT EXISTS college VARCHAR(255),
    ADD COLUMN IF NOT EXISTS pass_out_year VARCHAR(50),
    ADD COLUMN IF NOT EXISTS qualification VARCHAR(255),
    ADD COLUMN IF NOT EXISTS skills TEXT,
    ADD COLUMN IF NOT EXISTS experience_level VARCHAR(100);

COMMIT;
