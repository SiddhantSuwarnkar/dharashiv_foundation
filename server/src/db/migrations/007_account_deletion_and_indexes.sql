-- Additive migration: support account erasure cascades, audit immutability, and files lookup index.
-- Note: CREATE INDEX CONCURRENTLY cannot execute inside an explicit BEGIN...COMMIT transaction block.

SET lock_timeout = '5s';

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_id_fkey;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE files DROP CONSTRAINT IF EXISTS files_uploaded_by_fkey;
ALTER TABLE files
  ADD CONSTRAINT files_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE jobs ALTER COLUMN posted_by DROP NOT NULL;
ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_posted_by_fkey;
ALTER TABLE jobs
  ADD CONSTRAINT jobs_posted_by_fkey FOREIGN KEY (posted_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE events ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_created_by_fkey;
ALTER TABLE events
  ADD CONSTRAINT events_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE announcements ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE announcements DROP CONSTRAINT IF EXISTS announcements_created_by_fkey;
ALTER TABLE announcements
  ADD CONSTRAINT announcements_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE job_application_status_history ALTER COLUMN changed_by DROP NOT NULL;
ALTER TABLE job_application_status_history DROP CONSTRAINT IF EXISTS job_application_status_history_changed_by_fkey;
ALTER TABLE job_application_status_history
  ADD CONSTRAINT job_application_status_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE event_payment_transactions ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE event_payment_transactions DROP CONSTRAINT IF EXISTS event_payment_transactions_created_by_fkey;
ALTER TABLE event_payment_transactions
  ADD CONSTRAINT event_payment_transactions_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

-- Preserve immutable audit rows without foreign-key cascade UPDATEs when an account is deleted.
ALTER TABLE admin_audit_logs DROP CONSTRAINT IF EXISTS admin_audit_logs_actor_user_id_fkey;
ALTER TABLE system_role_change_audit DROP CONSTRAINT IF EXISTS system_role_change_audit_target_user_id_fkey;
ALTER TABLE system_role_change_audit DROP CONSTRAINT IF EXISTS system_role_change_audit_changed_by_fkey;

DROP TRIGGER IF EXISTS trg_job_application_status_history_immutable ON job_application_status_history;
CREATE TRIGGER trg_job_application_status_history_immutable
  BEFORE UPDATE OR DELETE ON job_application_status_history
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_event_payment_transactions_immutable ON event_payment_transactions;
CREATE TRIGGER trg_event_payment_transactions_immutable
  BEFORE UPDATE OR DELETE ON event_payment_transactions
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_files_entity_created_at
  ON files (entity_type, entity_id, created_at DESC);
