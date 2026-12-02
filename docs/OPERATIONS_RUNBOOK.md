# Operations Runbook & Production Readiness

## 1. Service Level Objectives (SLOs)
- **Availability SLO:** 99.9% monthly successful responses (`non-5xx`) across `/api/ready`, authentication, member discovery, jobs, events, and announcements.
- **Latency SLOs:**
  - Core reads (`/api/members/recommendations`, `/api/profile/me`): `p95 < 350ms`, `p99 < 800ms`.
  - Health probes (`/api/live`, `/api/ready`): `p99 < 100ms`.

## 2. Health Probes & Graceful Shutdown
- **Liveness:** `GET /api/live` verifies the Node.js process is responsive without querying external dependencies.
- **Readiness:** `GET /api/ready` verifies PostgreSQL (`SELECT 1`) and returns `503` immediately once `SIGTERM`/`SIGINT` begins graceful draining.
- **Log Correlation:** Every response includes `X-Request-ID` echoed in structured single-line JSON logs with automatic PII redaction.

## 3. Incident Response Runbooks
### A. PostgreSQL Connection Saturation / High Latency
1. Check `/api/ready` status and DB active connections (`SELECT state, count(*) FROM pg_stat_activity GROUP BY state;`).
2. Inspect structured logs for `"level":"error"` and `statement_timeout` (`57014`) codes.
3. Verify `EXPLAIN ANALYZE` on slow queries and confirm non-blocking `CREATE INDEX CONCURRENTLY` builds are not stalled on locks.

### B. Supabase Auth Outage / Circuit Breaker Open
1. Watch logs for `"Circuit breaker tripped open"` on `supabase-auth`.
2. Verify outbound latency/status from the VPS to `SUPABASE_URL`.
3. The breaker automatically tests half-open recovery every 30s while protecting Express worker capacity.

### C. Backup Restore Drill Checklist
1. Take an encrypted dump (`pg_dump --format=custom --no-owner "$DATABASE_URL"`) and record UTC timestamp.
2. Restore into an isolated staging database (`pg_restore --exit-on-error --no-owner --dbname "$RESTORE_DATABASE_URL"`).
3. Verify row counts, `SELECT 1`, and file storage checksum consistency within target RTO (`< 30m`) and RPO (`<= 24h` daily / PITR continuous WAL).

### D. Release Rollback Procedure (Target < 2 Minutes)
1. Identify the last known-good commit SHA or Vercel deployment ID (`git log --oneline -n 10`).
2. Promote the previous stable Vercel deployment for frontend, and check out the prior release tag on API host, run `npm ci --prefix server`, and `pm2 reload dharashiv-api`.
3. Verify `/api/live` (`200`) and `/api/ready` (`200`), and watch structured logs for 5xx error spikes or schema mismatches.

### E. Disk Full / File Storage Cleanup
1. Inspect `FILE_STORAGE_DIR` disk usage (`df -h`) and count orphaned `.pending-delete-*` files older than 1 hour.
2. Remove stale `.pending-delete-*` temporary files only (never delete referenced upload UUID directories without DB audit).

### F. Escalation & Blameless Postmortem Template
- **Severity 1 (Site/Auth Down):** Acknowledge within 15 minutes; mitigate via Supabase status check, circuit-breaker verification, or rollback.
- **Postmortem Sections:** Summary & Customer Impact · Timeline (UTC) · Root Cause & Contributing Factors · What Went Well / Gaps · Concrete Preventive Action Items (Owner + Due Date).
