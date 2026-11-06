const crypto = require("node:crypto");
const { HttpError } = require("../lib/errors");
const { optionalText, pagination, paginated, queryFilter, queryText, requiredText, sortOrder, uuid } = require("../lib/validation");
const { notifyUser } = require("./notifications");
const { removeStoredFile, writeUpload } = require("../storage/files");

const jobStatuses = new Set(["PENDING", "OPEN", "CLOSED", "REJECTED", "EXPIRED"]);
const applicationStatuses = new Set(["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "REJECTED", "HIRED", "WITHDRAWN"]);

function validateJob(input, partial = false) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpError(400, "invalid_job", "Job details are required.");
  const job = {};
  for (const [key, column, max, required] of [
    ["title", "title", 255, true],
    ["description", "description", 10000, true],
    ["organizationName", "organization_name", 255, false],
    ["location", "location", 255, false],
  ]) {
    if (!partial || Object.hasOwn(input, key)) {
      job[column] = required ? requiredText(input[key], key, max) : optionalText(input[key], key, max);
    }
  }
  if (Object.hasOwn(input, "status")) {
    if (!jobStatuses.has(input.status)) throw new HttpError(400, "invalid_status", "Select a valid job status.");
    job.status = input.status;
  }
  if (Object.hasOwn(input, "businessProfileId")) {
    job.business_profile_id = input.businessProfileId === null ? null : uuid(input.businessProfileId, "businessProfileId");
  }
  return job;
}

async function listJobs(pool, user, query) {
  const { page, limit, offset } = pagination(query);
  const requestedStatus = queryFilter(query, "status", jobStatuses);
  if (user.role !== "SYSTEM_ADMIN" && requestedStatus && requestedStatus !== "OPEN") {
    throw new HttpError(400, "invalid_status", "Members may only browse open jobs.");
  }
  const status = user.role === "SYSTEM_ADMIN" ? requestedStatus : "OPEN";
  const search = queryText(query, "search");
  const ordering = sortOrder(query, {
    created_at: "j.created_at",
    location: "j.location",
    organization_name: "j.organization_name",
    status: "j.status",
    title: "j.title",
  }, "created_at");
  const params = [];
  const filters = [];
  if (status) { params.push(status); filters.push(`j.status = $${params.length}`); }
  if (search) {
    params.push(`%${search}%`);
    filters.push(`(j.title ILIKE $${params.length} OR j.description ILIKE $${params.length} OR j.organization_name ILIKE $${params.length} OR j.location ILIKE $${params.length})`);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT j.id, j.title, j.description, j.organization_name, j.location, j.status,
              j.posted_by, j.business_profile_id, j.created_at, j.updated_at,
              p.full_name AS posted_by_name,
              (SELECT ja.status FROM job_applications ja
                WHERE ja.job_id = j.id AND ja.applicant_id = $${params.length + 1}) AS my_application_status
         FROM jobs j JOIN profiles p ON p.id = j.posted_by
         ${where} ORDER BY ${ordering.column} ${ordering.direction},j.id ASC
         LIMIT $${params.length + 2} OFFSET $${params.length + 3}`,
      [...params, user.localUserId, limit, offset]
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM jobs j ${where}`, params),
  ]);
  return paginated(records.rows, count.rows[0].total, page, limit);
}

async function getJob(pool, user, id) {
  const { rows } = await pool.query(
    `SELECT j.id, j.title, j.description, j.organization_name, j.location, j.status,
            j.posted_by, j.business_profile_id, j.created_at, j.updated_at,
            p.full_name AS posted_by_name
       FROM jobs j JOIN profiles p ON p.id = j.posted_by WHERE j.id = $1`,
    [uuid(id)]
  );
  const job = rows[0];
  if (!job || (user.role !== "SYSTEM_ADMIN" && job.status !== "OPEN")) {
    throw new HttpError(404, "job_not_found", "Job not found.");
  }
  return job;
}

async function createJob(pool, user, input) {
  const job = validateJob(input);
  if (job.business_profile_id) {
    const ownBusiness = await pool.query(
      "SELECT 1 FROM business_profiles WHERE id = $1 AND user_id = $2",
      [job.business_profile_id, user.localUserId]
    );
    if (!ownBusiness.rowCount) throw new HttpError(400, "invalid_business_profile", "Selected business profile is not available.");
  }
  const { rows } = await pool.query(
    `INSERT INTO jobs (posted_by, business_profile_id, title, description, organization_name, location, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, title, description, organization_name, location, status, posted_by, business_profile_id, created_at, updated_at`,
    [user.localUserId, job.business_profile_id ?? null, job.title, job.description, job.organization_name ?? null, job.location ?? null, job.status ?? "OPEN"]
  );
  return rows[0];
}

async function updateJob(pool, id, input) {
  const job = validateJob(input, true);
  const entries = Object.entries(job);
  if (!entries.length) throw new HttpError(400, "empty_update", "At least one job field must be provided.");
  const values = entries.map(([, value]) => value);
  const assignments = entries.map(([column], index) => `${column} = $${index + 1}`);
  assignments.push("updated_at = NOW()");
  values.push(uuid(id));
  const { rows } = await pool.query(
    `UPDATE jobs SET ${assignments.join(", ")} WHERE id = $${values.length}
     RETURNING id, title, description, organization_name, location, status, posted_by, business_profile_id, created_at, updated_at`,
    values
  );
  if (!rows[0]) throw new HttpError(404, "job_not_found", "Job not found.");
  return rows[0];
}

async function deleteJob(pool, id) {
  const jobId = uuid(id);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query("SELECT id FROM jobs WHERE id = $1 FOR UPDATE", [jobId]);
    if (!existing.rowCount) throw new HttpError(404, "job_not_found", "Job not found.");
    const applications = await client.query(
      "SELECT 1 FROM job_applications WHERE job_id = $1 LIMIT 1",
      [jobId]
    );
    if (applications.rowCount) {
      throw new HttpError(409, "job_has_applications", "Jobs with applications cannot be deleted; close or expire the job instead.");
    }
    await client.query("DELETE FROM jobs WHERE id = $1", [jobId]);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Job deletion transaction rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

async function applyForJob(pool, user, jobId, input, resumeFile) {
  const id = uuid(jobId, "jobId");
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError(400, "invalid_application", "Application details are required.");
  }
  const fullName = requiredText(input.fullName, "fullName", 150);
  const email = requiredText(input.email, "email", 255);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "invalid_email", "Enter a valid email address.");
  const coverLetter = requiredText(input.coverLetter, "coverLetter", 10000);
  let resumeUrl = optionalText(input.resumeLink, "resumeLink", 2000);
  if (!resumeFile && (!resumeUrl || !/^https:\/\//i.test(resumeUrl))) {
    throw new HttpError(400, "resume_required", "Upload a resume or provide an HTTPS resume link.");
  }
  let stored = null;
  let client;
  try {
    if (resumeFile) stored = await writeUpload(resumeFile, "job-resume");
    client = await pool.connect();
    await client.query("BEGIN");
    const job = await client.query("SELECT id FROM jobs WHERE id = $1 AND status = 'OPEN' FOR UPDATE", [id]);
    if (!job.rowCount) throw new HttpError(404, "job_not_found", "Open job not found.");

    const applicationId = crypto.randomUUID();
    let fileId = null;
    if (stored) {
      fileId = crypto.randomUUID();
      resumeUrl = `/api/files/${fileId}`;
      await client.query(
        `INSERT INTO files (id, uploaded_by, storage_path, original_name, mime_type, size_bytes, entity_type, entity_id)
         VALUES ($1, $2, $3, $4, $5, $6, 'JOB_APPLICATION_RESUME', $7)`,
        [fileId, user.localUserId, stored.storagePath, stored.originalName, stored.mimeType, stored.sizeBytes, applicationId]
      );
    }
    const { rows } = await client.query(
      `INSERT INTO job_applications (id, job_id, applicant_id, full_name, email, resume_link, cover_letter)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, job_id, applicant_id, full_name, email, resume_link, cover_letter, status, created_at, updated_at`,
      [applicationId, id, user.localUserId, fullName, email, resumeUrl, coverLetter]
    );
    const { rows: admins } = await client.query(
      "SELECT id FROM users WHERE role = 'SYSTEM_ADMIN' AND status = 'ACTIVE'"
    );
    for (const admin of admins) {
      await notifyUser(client, admin.id, "New job application", `${fullName} applied for a job.`, "JOB_APPLICATION", "JOB_APPLICATION", applicationId);
    }
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); }
      catch (rollbackError) {
        console.error("Job application transaction rollback failed.", { code: rollbackError.code || "unknown" });
      }
    }
    if (stored) {
      try { await removeStoredFile(stored.storagePath); }
      catch (cleanupError) {
        console.error("Could not clean up an uncommitted job resume.", { code: cleanupError.code || "unknown" });
      }
    }
    if (error.code === "23505") throw new HttpError(409, "duplicate_application", "You have already applied for this job.");
    throw error;
  } finally {
    client?.release();
  }
}

async function listApplications(pool, user, query, jobId) {
  const { page, limit, offset } = pagination(query);
  const status = queryFilter(query, "status", applicationStatuses);
  const search = queryText(query, "search");
  const ordering = sortOrder(query, {
    created_at: "ja.created_at",
    full_name: "ja.full_name",
    job_title: "j.title",
    status: "ja.status",
  }, "created_at");
  const values = [];
  const clauses = [];
  if (user.role !== "SYSTEM_ADMIN") { values.push(user.localUserId); clauses.push(`ja.applicant_id = $${values.length}`); }
  if (jobId) { values.push(uuid(jobId, "jobId")); clauses.push(`ja.job_id = $${values.length}`); }
  if (status) { values.push(status); clauses.push(`ja.status=$${values.length}`); }
  if (search) {
    values.push(`%${search}%`);
    clauses.push(`(ja.full_name ILIKE $${values.length} OR ja.email ILIKE $${values.length}
      OR ja.cover_letter ILIKE $${values.length} OR j.title ILIKE $${values.length})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const { rows } = await pool.query(
    `SELECT ja.id, ja.job_id, ja.applicant_id, ja.full_name, ja.email, ja.resume_link,
            ja.cover_letter, ja.status, ja.created_at, ja.updated_at, j.title AS job_title
       FROM job_applications ja JOIN jobs j ON j.id = ja.job_id ${where}
      ORDER BY ${ordering.column} ${ordering.direction},ja.id ASC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );
  const { rows: countRows } = await pool.query(
    `SELECT COUNT(*)::int AS total FROM job_applications ja JOIN jobs j ON j.id=ja.job_id ${where}`,
    values
  );
  return paginated(rows, countRows[0].total, page, limit);
}

async function updateApplicationStatus(pool, applicationId, status) {
  if (!applicationStatuses.has(status) || status === "WITHDRAWN") {
    throw new HttpError(400, "invalid_status", "Select a valid application status.");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `UPDATE job_applications SET status = $1, updated_at = NOW()
        WHERE id = $2
        RETURNING id, job_id, applicant_id, full_name, status`,
      [status, uuid(applicationId, "applicationId")]
    );
    if (!rows[0]) throw new HttpError(404, "application_not_found", "Job application not found.");
    await notifyUser(client, rows[0].applicant_id, "Job application update", `Your application status is now ${status.toLowerCase().replace("_", " ")}.`, "JOB_APPLICATION_UPDATE", "JOB_APPLICATION", rows[0].id);
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Application status update rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally { client.release(); }
}

async function withdrawApplication(pool, userId, applicationId) {
  const { rows } = await pool.query(
    `UPDATE job_applications SET status = 'WITHDRAWN', updated_at = NOW()
      WHERE id = $1 AND applicant_id = $2 AND status IN ('APPLIED', 'UNDER_REVIEW')
      RETURNING id, status`,
    [uuid(applicationId, "applicationId"), userId]
  );
  if (!rows[0]) throw new HttpError(404, "application_not_found", "Application not found or can no longer be withdrawn.");
  return rows[0];
}

module.exports = {
  applyForJob, createJob, deleteJob, getJob, listApplications, listJobs,
  updateApplicationStatus, updateJob, withdrawApplication,
};
