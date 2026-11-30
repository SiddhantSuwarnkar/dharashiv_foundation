const crypto = require("node:crypto");
const { HttpError } = require("../lib/errors");
const { optionalText, pagination, paginated, queryFilter, queryText, requiredText, sortOrder, uuid } = require("../lib/validation");
const { notifyUser } = require("./notifications");
const { removeStoredFile, writeUpload } = require("../storage/files");

const jobStatuses = new Set(["PENDING", "OPEN", "CLOSED", "REJECTED", "EXPIRED"]);
const applicationStatuses = new Set(["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "REJECTED", "HIRED", "WITHDRAWN"]);
const employmentTypes = new Set(["FULL_TIME", "PART_TIME", "CONTRACT", "TEMPORARY", "INTERNSHIP", "FREELANCE"]);

function optionalNonNegativeInteger(value, field) {
  if (value === undefined || value === null || value === "") return null;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new HttpError(400, `invalid_${field}`, `${field} must be a non-negative whole number.`);
  }
  return value;
}

function optionalDate(value, field) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new HttpError(400, `invalid_${field}`, `${field} must be a valid ISO date/time.`);
  }
  return new Date(value).toISOString();
}

function validateJob(input, partial = false) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpError(400, "invalid_job", "Job details are required.");
  const job = {};
  for (const [key, column, max, required] of [
    ["title", "title", 255, true],
    ["description", "description", 10000, true],
    ["organizationName", "organization_name", 255, false],
    ["location", "location", 255, false],
    ["responsibilities", "responsibilities", 10000, false],
    ["requiredQualifications", "required_qualifications", 10000, false],
    ["requiredSkills", "required_skills", 5000, false],
    ["experienceRequirement", "experience_requirement", 150, false],
    ["compensation", "compensation", 255, false],
  ]) {
    if (!partial || Object.hasOwn(input, key)) {
      job[column] = required ? requiredText(input[key], key, max) : optionalText(input[key], key, max);
    }
    if (Object.hasOwn(input, "employmentType")) {
      if (input.employmentType !== null && !employmentTypes.has(input.employmentType)) {
        throw new HttpError(400, "invalid_employment_type", "Select a supported employment type.");
      }
      job.employment_type = input.employmentType;
    }
    if (Object.hasOwn(input, "applicationDeadline")) {
      job.application_deadline = optionalDate(input.applicationDeadline, "application_deadline");
    }
    if (Object.hasOwn(input, "totalVacancies")) {
      job.total_vacancies = optionalNonNegativeInteger(input.totalVacancies, "total_vacancies");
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
  const employmentType = query.employmentType === undefined || query.employmentType === ""
    ? null
    : query.employmentType;
  if (employmentType && !employmentTypes.has(employmentType)) {
    throw new HttpError(400, "invalid_employment_type", "Select a supported employment type.");
  }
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
  if (employmentType) { params.push(employmentType); filters.push(`j.employment_type = $${params.length}`); }
  if (user.role !== "SYSTEM_ADMIN") filters.push("(j.application_deadline IS NULL OR j.application_deadline > NOW())");
  if (search) {
    params.push(`%${search}%`);
    filters.push(`(j.title ILIKE $${params.length} OR j.description ILIKE $${params.length} OR j.organization_name ILIKE $${params.length} OR j.location ILIKE $${params.length})`);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT j.id, j.title, j.description, j.responsibilities, j.required_qualifications,
              j.required_skills, j.employment_type, j.experience_requirement, j.compensation,
              j.application_deadline, j.total_vacancies, j.hired_count,
              j.organization_name, j.location, j.status, j.posted_by, j.business_profile_id,
              j.created_at, j.updated_at,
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
    `SELECT j.id, j.title, j.description, j.responsibilities, j.required_qualifications,
            j.required_skills, j.employment_type, j.experience_requirement, j.compensation,
            j.application_deadline, j.total_vacancies, j.hired_count,
            j.organization_name, j.location, j.status, j.posted_by, j.business_profile_id,
            j.created_at, j.updated_at,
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
    `INSERT INTO jobs
       (posted_by,business_profile_id,title,description,organization_name,location,status,
        responsibilities,required_qualifications,required_skills,employment_type,
        experience_requirement,compensation,application_deadline,total_vacancies)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     RETURNING id,title,description,responsibilities,required_qualifications,required_skills,
       employment_type,experience_requirement,compensation,application_deadline,total_vacancies,
       hired_count,organization_name,location,status,posted_by,business_profile_id,created_at,updated_at`,
    [
      user.localUserId, job.business_profile_id ?? null, job.title, job.description,
      job.organization_name ?? null, job.location ?? null, job.status ?? "OPEN",
      job.responsibilities ?? null, job.required_qualifications ?? null, job.required_skills ?? null,
      job.employment_type ?? null, job.experience_requirement ?? null, job.compensation ?? null,
      job.application_deadline ?? null, job.total_vacancies ?? null,
    ]
  );
  return rows[0];
}

async function updateJob(pool, id, input) {
  const job = validateJob(input, true);
  const entries = Object.entries(job);
  if (!entries.length) throw new HttpError(400, "empty_update", "At least one job field must be provided.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: currentRows } = await client.query(
      "SELECT id,hired_count FROM jobs WHERE id=$1 FOR UPDATE",
      [uuid(id)]
    );
    if (!currentRows[0]) throw new HttpError(404, "job_not_found", "Job not found.");
    if (Object.hasOwn(job, "total_vacancies") && job.total_vacancies !== null &&
        job.total_vacancies < currentRows[0].hired_count) {
      throw new HttpError(409, "vacancies_below_hired", "Total vacancies cannot be lower than the current hired count.");
    }
    const values = entries.map(([, value]) => value);
    const assignments = entries.map(([column], index) => `${column} = $${index + 1}`);
    assignments.push("updated_at = NOW()");
    values.push(currentRows[0].id);
    const { rows } = await client.query(
      `UPDATE jobs SET ${assignments.join(", ")} WHERE id = $${values.length}
       RETURNING id,title,description,responsibilities,required_qualifications,required_skills,
         employment_type,experience_requirement,compensation,application_deadline,total_vacancies,
         hired_count,organization_name,location,status,posted_by,business_profile_id,created_at,updated_at`,
      values
    );
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Job update rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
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
  const phone = optionalText(input.phone, "phone", 20);
  const college = optionalText(input.college, "college", 255);
  const passOutYear = optionalText(input.passOutYear, "passOutYear", 50);
  const qualification = optionalText(input.qualification, "qualification", 255);
  const skills = optionalText(input.skills, "skills", 5000);
  const experienceLevel = optionalText(input.experienceLevel, "experienceLevel", 100);
  const coverLetter = requiredText(input.coverLetter, "coverLetter", 10000);
  let resumeUrl = optionalText(input.resumeLink, "resumeLink", 2000);
  const resumeSource = input.resumeSource ?? (resumeFile ? "UPLOAD" : resumeUrl ? "LINK" : "PROFILE");
  if (!new Set(["PROFILE", "UPLOAD", "LINK"]).has(resumeSource)) {
    throw new HttpError(400, "invalid_resume_source", "Select a valid resume source.");
  }
  if (resumeSource === "UPLOAD" && !resumeFile) {
    throw new HttpError(400, "resume_required", "Upload a resume for this application.");
  }
  if (resumeSource === "LINK" && (!resumeUrl || !/^https:\/\//i.test(resumeUrl))) {
    throw new HttpError(400, "resume_required", "Upload a resume or provide an HTTPS resume link.");
  }
  if (resumeSource === "PROFILE" && (resumeFile || resumeUrl)) {
    throw new HttpError(400, "invalid_resume_source", "Use only one resume source per application.");
  }
  let stored = null;
  let client;
  try {
    if (resumeFile) stored = await writeUpload(resumeFile, "job-resume");
    client = await pool.connect();
    await client.query("BEGIN");
    const job = await client.query("SELECT id FROM jobs WHERE id = $1 AND status = 'OPEN' FOR UPDATE", [id]);
    if (!job.rowCount) throw new HttpError(404, "job_not_found", "Open job not found.");
    const deadline = await client.query(
      "SELECT application_deadline FROM jobs WHERE id=$1",
      [id]
    );
    if (deadline.rows[0].application_deadline && new Date(deadline.rows[0].application_deadline) <= new Date()) {
      throw new HttpError(409, "application_deadline_passed", "The application deadline has passed.");
    }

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
    } else if (resumeSource === "PROFILE") {
      const { rows } = await client.query(
        `SELECT f.id FROM profiles p JOIN files f ON f.id=p.resume_file_id
          WHERE p.id=$1 AND f.uploaded_by=$1 AND f.entity_type='MEMBER_RESUME'`,
        [user.localUserId]
      );
      if (!rows[0]) throw new HttpError(400, "profile_resume_required", "Upload a profile resume or choose an application-specific file.");
      fileId = rows[0].id;
      resumeUrl = `/api/files/${fileId}`;
    }
    const { rows } = await client.query(
      `INSERT INTO job_applications
         (id,job_id,applicant_id,full_name,email,phone,college,pass_out_year,qualification,skills,experience_level,resume_link,cover_letter,resume_file_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING id,job_id,applicant_id,full_name,email,phone,college,pass_out_year,qualification,skills,experience_level,resume_link,cover_letter,
         resume_file_id,status,created_at,updated_at`,
      [applicationId, id, user.localUserId, fullName, email, phone, college, passOutYear, qualification, skills, experienceLevel, resumeUrl, coverLetter, fileId]
    );
    await client.query(
      `INSERT INTO job_application_status_history
         (application_id,previous_status,new_status,changed_by,changed_at)
       VALUES ($1,NULL,'APPLIED',$2,NOW())`,
      [applicationId, user.localUserId]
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
  const filterJobId = jobId ?? query.jobId;
  if (filterJobId) { values.push(uuid(filterJobId, "jobId")); clauses.push(`ja.job_id = $${values.length}`); }
  if (status) { values.push(status); clauses.push(`ja.status=$${values.length}`); }
  if (search) {
    values.push(`%${search}%`);
    clauses.push(`(ja.full_name ILIKE $${values.length} OR ja.email ILIKE $${values.length}
      OR ja.college ILIKE $${values.length} OR ja.skills ILIKE $${values.length}
      OR ja.qualification ILIKE $${values.length} OR ja.cover_letter ILIKE $${values.length}
      OR j.title ILIKE $${values.length})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const { rows } = await pool.query(
    `SELECT ja.id, ja.job_id, ja.applicant_id, ja.full_name, ja.email, ja.phone,
            ja.college, ja.pass_out_year, ja.qualification, ja.skills, ja.experience_level,
            ja.resume_link, ja.resume_file_id, ja.cover_letter, ja.status, ja.created_at, ja.updated_at,
            ${user.role === "SYSTEM_ADMIN" ? "ja.reviewer_notes," : ""}
            j.title AS job_title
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

async function updateApplicationStatus(pool, applicationId, status, adminId, reviewerNotes) {
  if (!applicationStatuses.has(status) || status === "WITHDRAWN") {
    throw new HttpError(400, "invalid_status", "Select a valid application status.");
  }
  const notesProvided = reviewerNotes !== undefined;
  const notes = notesProvided ? optionalText(reviewerNotes, "reviewerNotes", 10000) : undefined;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: currentRows } = await client.query(
      `SELECT ja.id,ja.job_id,ja.applicant_id,ja.full_name,ja.status,j.hired_count,j.total_vacancies
         FROM job_applications ja JOIN jobs j ON j.id=ja.job_id
        WHERE ja.id=$1 FOR UPDATE OF ja,j`,
      [uuid(applicationId, "applicationId")]
    );
    const current = currentRows[0];
    if (!current) throw new HttpError(404, "application_not_found", "Job application not found.");
    const delta = Number(status === "HIRED") - Number(current.status === "HIRED");
    const nextHiredCount = current.hired_count + delta;
    if (delta > 0 && current.total_vacancies !== null && nextHiredCount > current.total_vacancies) {
      throw new HttpError(409, "vacancies_filled", "The job's available vacancies have been filled.");
    }
    if (status !== current.status || notesProvided) {
      const { rows } = await client.query(
        `UPDATE job_applications SET status=$1,
           reviewer_notes=CASE WHEN $2::boolean THEN $3 ELSE reviewer_notes END,
           updated_at=NOW()
         WHERE id=$4
         RETURNING id,job_id,applicant_id,full_name,status,reviewer_notes`,
        [status, notesProvided, notes ?? null, current.id]
      );
      if (delta) {
        await client.query("UPDATE jobs SET hired_count=$1,updated_at=NOW() WHERE id=$2", [nextHiredCount, current.job_id]);
      }
      if (status !== current.status) {
        await client.query(
          `INSERT INTO job_application_status_history
             (application_id,previous_status,new_status,changed_by,changed_at)
           VALUES ($1,$2,$3,$4,NOW())`,
          [current.id, current.status, status, adminId]
        );
        await notifyUser(client, current.applicant_id, "Job application update", `Your application status is now ${status.toLowerCase().replace("_", " ")}.`, "JOB_APPLICATION_UPDATE", "JOB_APPLICATION", current.id);
      }
      await client.query("COMMIT");
      const { reviewer_notes, ...publicResult } = rows[0];
      return publicResult;
    }
    const { reviewer_notes, ...publicResult } = current;
    await client.query("COMMIT");
    return publicResult;
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Application status update rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally { client.release(); }
}

async function updateJobHiring(pool, jobId, hiredCount) {
  const requestedCount = optionalNonNegativeInteger(hiredCount, "hired_count");
  if (requestedCount === null) throw new HttpError(400, "invalid_hired_count", "hiredCount is required.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT id,total_vacancies FROM jobs WHERE id=$1 FOR UPDATE`,
      [uuid(jobId, "jobId")]
    );
    if (!rows[0]) throw new HttpError(404, "job_not_found", "Job not found.");
    if (rows[0].total_vacancies !== null && requestedCount > rows[0].total_vacancies) {
      throw new HttpError(409, "vacancies_exceeded", "Hired candidates cannot exceed the total vacancies.");
    }
    const { rows: hiredRows } = await client.query(
      "SELECT COUNT(*)::int AS count FROM job_applications WHERE job_id=$1 AND status='HIRED'",
      [rows[0].id]
    );
    if (requestedCount < hiredRows[0].count) {
      throw new HttpError(409, "hired_count_below_selected", "Hired count cannot be lower than applications marked as hired.");
    }
    const { rows: updated } = await client.query(
      "UPDATE jobs SET hired_count=$1,updated_at=NOW() WHERE id=$2 RETURNING id,total_vacancies,hired_count",
      [requestedCount, rows[0].id]
    );
    await client.query("COMMIT");
    return updated[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Hiring progress update rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

async function listApplicationHistory(pool, applicationId) {
  const { rows } = await pool.query(
    `SELECT h.id,h.application_id,h.previous_status,h.new_status,h.changed_at,
            p.full_name AS changed_by_name
       FROM job_application_status_history h
       JOIN profiles p ON p.id=h.changed_by
      WHERE h.application_id=$1 ORDER BY h.changed_at ASC,h.id ASC`,
    [uuid(applicationId, "applicationId")]
  );
  if (!rows.length) {
    const { rowCount } = await pool.query("SELECT 1 FROM job_applications WHERE id=$1", [uuid(applicationId, "applicationId")]);
    if (!rowCount) throw new HttpError(404, "application_not_found", "Job application not found.");
  }
  return rows;
}

async function withdrawApplication(pool, userId, applicationId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: currentRows } = await client.query(
      `SELECT id,status FROM job_applications
        WHERE id=$1 AND applicant_id=$2 FOR UPDATE`,
      [uuid(applicationId, "applicationId"), userId]
    );
    const current = currentRows[0];
    if (!current || !["APPLIED", "UNDER_REVIEW"].includes(current.status)) {
      throw new HttpError(404, "application_not_found", "Application not found or can no longer be withdrawn.");
    }
    await client.query(
      "UPDATE job_applications SET status='WITHDRAWN',updated_at=NOW() WHERE id=$1",
      [current.id]
    );
    await client.query(
      `INSERT INTO job_application_status_history
         (application_id,previous_status,new_status,changed_by,changed_at)
       VALUES ($1,$2,'WITHDRAWN',$3,NOW())`,
      [current.id, current.status, userId]
    );
    await client.query("COMMIT");
    return { id: current.id, status: "WITHDRAWN" };
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Application withdrawal rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  applyForJob, createJob, deleteJob, getJob, listApplications, listJobs,
  listApplicationHistory, updateApplicationStatus, updateJob, updateJobHiring, withdrawApplication,
};
