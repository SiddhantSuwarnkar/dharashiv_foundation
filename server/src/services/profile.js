const { pool } = require("../config/db");
const { HttpError } = require("../lib/errors");
const { logger } = require("../lib/logger");
const { optionalText, requiredText, uuid } = require("../lib/validation");
const {
  purgeStagedFile,
  readStoredFile,
  removeStoredFile,
  restoreStagedFile,
  stageStoredFile,
  writeUpload,
} = require("../storage/files");

const profileColumns = {
  registrationCategory: ["registration_category", 50],
  fullName: ["full_name", 150],
  village: ["village", 150],
  taluka: ["taluka", 150],
  district: ["district", 150],
  currentCity: ["current_city", 150],
  gender: ["gender", 30],
  whatsappMobile: ["whatsapp_mobile", 20],
  callingMobile: ["calling_mobile", 20],
};
const profileVisibilityFields = new Set(["profile", "email", "phone", "professional", "education"]);

function hasText(value) {
  return typeof value === "string" ? value.trim().length > 0 : Boolean(value);
}

/**
 * Computes profile completion percentage (0..100) from substantive profile
 * details only — visibility preferences never inflate completion.
 * - 9 required basic fields: 45% (5% each)
 * - 4 optional core fields (photo, biography, interests, resume): 40% (10% each)
 * - Category-specific optional details: up to 15%
 */
function computeProfileCompletion(profile) {
  if (!profile) return 0;

  const coreRequired = [
    profile.full_name ?? profile.fullName,
    profile.village,
    profile.taluka,
    profile.district,
    profile.current_city ?? profile.currentCity,
    profile.date_of_birth ?? profile.dateOfBirth,
    profile.gender,
    profile.whatsapp_mobile ?? profile.whatsappMobile,
    profile.calling_mobile ?? profile.callingMobile,
  ];
  const coreScore = coreRequired.filter(hasText).length * 5;

  let optionalCoreScore = 0;
  if (hasText(profile.profile_image_file_id)) optionalCoreScore += 10;
  if (hasText(profile.biography)) optionalCoreScore += 10;
  if (hasText(profile.interests)) optionalCoreScore += 10;
  if (hasText(profile.resume_file_id)) optionalCoreScore += 10;

  const category = profile.registration_category ?? profile.registrationCategory;
  let categoryFields = [];
  if (category === "student") {
    const sp = profile.student_profile;
    categoryFields = [
      sp?.college_institution,
      sp?.course_degree,
      sp?.branch_department,
      sp?.class_year,
    ];
  } else if (category === "business") {
    const bp = profile.business_profile;
    categoryFields = [
      bp?.business_name,
      bp?.business_type,
      bp?.business_description,
      bp?.website,
    ];
  } else {
    const pp = profile.professional_profile;
    categoryFields = [
      pp?.designation,
      pp?.organization,
      pp?.professional_category,
      pp?.experience,
      pp?.skills,
    ];
  }

  const categoryFilled = categoryFields.filter(hasText).length;
  const categoryScore = categoryFields.length
    ? Math.round((categoryFilled / categoryFields.length) * 15)
    : 0;

  return Math.min(100, Math.max(0, coreScore + optionalCoreScore + categoryScore));
}

async function syncProfileCompletion(client, userId) {
  const fullProfile = await getProfile(client, userId);
  if (!fullProfile) return 0;
  const percent = computeProfileCompletion(fullProfile);
  await client.query(
    "UPDATE profiles SET profile_completion_percent = $1 WHERE id = $2",
    [percent, userId]
  );
  return percent;
}

function validateDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, "invalid_date", "Date of birth must use YYYY-MM-DD.");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || date > new Date()) {
    throw new HttpError(400, "invalid_date", "Date of birth must be a valid past date.");
  }
  return value;
}

async function getProfile(databasePool, userId) {
  const { rows } = await databasePool.query(
    `SELECT p.id, p.registration_category, p.full_name, p.village, p.taluka,
            p.district, p.current_city,
            TO_CHAR(p.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
            p.gender, p.whatsapp_mobile, p.calling_mobile, p.email, p.biography, p.interests,
            p.profile_visibility, p.resume_file_id,
            p.profile_completion_percent, p.created_at, p.updated_at,
            (SELECT f.id FROM files f
              WHERE f.entity_type = 'PROFILE_IMAGE' AND f.entity_id = p.id
              ORDER BY f.created_at DESC LIMIT 1) AS profile_image_file_id,
            sp.college_institution, sp.course_degree, sp.branch_department,
            sp.class_year, sp.profile_completion_percent AS student_completion,
            pp.designation, pp.organization, pp.professional_category,
            pp.experience, pp.skills, pp.profile_completion_percent AS professional_completion,
            bp.id AS business_profile_id, bp.category_id,
            bc.name AS business_category, bp.business_type, bp.business_name,
            bp.business_description, bp.website,
            bp.profile_completion_percent AS business_completion
       FROM profiles p
       LEFT JOIN student_profiles sp ON sp.user_id = p.id
       LEFT JOIN professional_profiles pp ON pp.user_id = p.id
       LEFT JOIN business_profiles bp ON bp.user_id = p.id
       LEFT JOIN business_categories bc ON bc.id = bp.category_id
      WHERE p.id = $1`,
    [userId]
  );
  const row = rows[0];
  if (!row) return null;
  const {
    college_institution, course_degree, branch_department, class_year, student_completion,
    designation, organization, professional_category, experience, skills, professional_completion,
    business_profile_id, category_id, business_category, business_type, business_name,
    business_description, website, business_completion,
    ...profile
  } = row;
  return {
    ...profile,
    student_profile: college_institution !== null || course_degree !== null || branch_department !== null || class_year !== null
      ? { college_institution, course_degree, branch_department, class_year, profile_completion_percent: student_completion }
      : null,
    professional_profile: designation !== null || organization !== null || professional_category !== null || experience !== null || skills !== null
      ? { designation, organization, professional_category, experience, skills, profile_completion_percent: professional_completion }
      : null,
    business_profile: business_profile_id
      ? {
          id: business_profile_id,
          category_id,
          category_name: business_category,
          business_type,
          business_name,
          business_description,
          website,
          profile_completion_percent: business_completion,
        }
      : null,
  };
}

function validateOptionalProfile(value, fields) {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "invalid_profile", "Optional profile details must be an object or null.");
  }
  return Object.fromEntries(fields.map(([key, max]) => [key, optionalText(value[key], key, max)]));
}

async function updateProfile(databasePool, userId, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError(400, "invalid_profile", "Profile details are required.");
  }
  const client = await databasePool.connect();
  try {
    await client.query("BEGIN");
    const current = await getProfile(client, userId);
    if (!current) throw new HttpError(404, "profile_not_found", "Application profile not found.");

    const updates = [];
    const values = [];
    for (const [key, [column, max]] of Object.entries(profileColumns)) {
      if (Object.hasOwn(input, key)) {
        const value = requiredText(input[key], key, max);
        values.push(value);
        updates.push(`${column} = $${values.length}`);
      }
    }
    if (Object.hasOwn(input, "dateOfBirth")) {
      values.push(validateDate(input.dateOfBirth));
      updates.push(`date_of_birth = $${values.length}`);
    }
    for (const [key, column, max] of [
      ["biography", "biography", 5000],
      ["interests", "interests", 2000],
    ]) {
      if (Object.hasOwn(input, key)) {
        values.push(optionalText(input[key], key, max));
        updates.push(`${column} = $${values.length}`);
      }
    }
    if (Object.hasOwn(input, "profileVisibility")) {
      const requested = input.profileVisibility;
      if (!requested || typeof requested !== "object" || Array.isArray(requested) ||
          Object.keys(requested).some((key) => !profileVisibilityFields.has(key)) ||
          Object.values(requested).some((value) => typeof value !== "boolean")) {
        throw new HttpError(400, "invalid_profile_visibility", "Profile visibility settings must contain supported boolean values.");
      }
      const profileVisibility = { ...current.profile_visibility, ...requested };
      values.push(JSON.stringify(profileVisibility));
      updates.push(`profile_visibility = $${values.length}::jsonb`);
    }
    if (Object.hasOwn(input, "registrationCategory") &&
        !["business", "student", "professional", "government", "freelancer", "other"].includes(input.registrationCategory)) {
      throw new HttpError(400, "invalid_registration_category", "Select a valid registration category.");
    }
    if (Object.hasOwn(input, "whatsappMobile") && !/^\+?[0-9\s()-]{7,20}$/.test(input.whatsappMobile)) {
      throw new HttpError(400, "invalid_phone", "WhatsApp mobile number is invalid.");
    }
    if (Object.hasOwn(input, "callingMobile") && !/^\+?[0-9\s()-]{7,20}$/.test(input.callingMobile)) {
      throw new HttpError(400, "invalid_phone", "Calling mobile number is invalid.");
    }

    if (updates.length) {
      updates.push("updated_at = NOW()");
      values.push(userId);
      await client.query(
        `UPDATE profiles SET ${updates.join(", ")} WHERE id = $${values.length}`,
        values
      );
    }

    const optionalProfiles = [
      {
        inputKey: "studentProfile",
        table: "student_profiles",
        columns: ["college_institution", "course_degree", "branch_department", "class_year"],
        fields: [["collegeInstitution", 255], ["courseDegree", 255], ["branchDepartment", 255], ["classYear", 100]],
      },
      {
        inputKey: "professionalProfile",
        table: "professional_profiles",
        columns: ["designation", "organization", "professional_category", "experience", "skills"],
        fields: [["designation", 255], ["organization", 255], ["professionalCategory", 150], ["experience", 100], ["skills", 5000]],
      },
    ];
    for (const optional of optionalProfiles) {
      if (!Object.hasOwn(input, optional.inputKey)) continue;
      const parsed = validateOptionalProfile(input[optional.inputKey], optional.fields);
      if (parsed === null) {
        await client.query(`DELETE FROM ${optional.table} WHERE user_id = $1`, [userId]);
        continue;
      }
      const fields = optional.fields.map(([field]) => field);
      const columns = optional.columns;
      const insertColumns = ["user_id", ...columns];
      const params = [userId, ...fields.map((field) => parsed[field])];
      const placeholders = params.map((_, index) => `$${index + 1}`).join(", ");
      const assignments = columns.map((column) => `${column} = EXCLUDED.${column}`);
      await client.query(
        `INSERT INTO ${optional.table} (${insertColumns.join(", ")})
         VALUES (${placeholders})
         ON CONFLICT (user_id) DO UPDATE SET ${assignments.join(", ")}, updated_at = NOW()`,
        params
      );
    }

    if (Object.hasOwn(input, "businessProfile")) {
      const business = input.businessProfile;
      if (business === null) {
        await client.query("DELETE FROM business_profiles WHERE user_id = $1", [userId]);
      } else {
        if (!business || typeof business !== "object" || Array.isArray(business)) {
          throw new HttpError(400, "invalid_business_profile", "Business profile details must be an object or null.");
        }
        const categoryId = uuid(business.categoryId, "categoryId");
        const businessType = optionalText(business.businessType, "businessType", 150);
        const businessName = optionalText(business.businessName, "businessName", 255);
        const businessDescription = optionalText(business.businessDescription, "businessDescription", 5000);
        const website = optionalText(business.website, "website", 2000);
        if (website && !/^https:\/\//i.test(website)) {
          throw new HttpError(400, "invalid_website", "Business website must use HTTPS.");
        }
        const exists = await client.query("SELECT 1 FROM business_categories WHERE id = $1", [categoryId]);
        if (!exists.rowCount) throw new HttpError(400, "invalid_category", "The selected business category does not exist.");
        await client.query(
          `INSERT INTO business_profiles
             (user_id, category_id, business_type, business_name, business_description, website)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET category_id = EXCLUDED.category_id,
             business_type = EXCLUDED.business_type, business_name = EXCLUDED.business_name,
             business_description = EXCLUDED.business_description, website = EXCLUDED.website,
             updated_at = NOW()`,
          [userId, categoryId, businessType, businessName, businessDescription, website]
        );
      }
    }

    await syncProfileCompletion(client, userId);
    await client.query("COMMIT");
    return getProfile(databasePool, userId);
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Profile update transaction rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

async function listBusinessCategories(databasePool = pool) {
  const { rows } = await databasePool.query(
    "SELECT id, name FROM business_categories ORDER BY name"
  );
  return rows;
}

async function replaceProfileImage(databasePool, userId, file) {
  const saved = await writeUpload(file, "profile-image");
  const client = await databasePool.connect();
  let stagedOldFiles = [];
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT id, storage_path FROM files
        WHERE uploaded_by = $1 AND entity_type = 'PROFILE_IMAGE' AND entity_id = $1
        FOR UPDATE`,
      [userId]
    );
    for (const oldFile of rows) {
      const staged = await stageStoredFile(oldFile.storage_path);
      if (staged) stagedOldFiles.push(staged);
    }
    await client.query(
      `INSERT INTO files (uploaded_by, storage_path, original_name, mime_type, size_bytes, entity_type, entity_id)
       VALUES ($1, $2, $3, $4, $5, 'PROFILE_IMAGE', $1)`,
      [userId, saved.storagePath, saved.originalName, saved.mimeType, saved.sizeBytes]
    );
    if (rows.length) {
      await client.query("DELETE FROM files WHERE id = ANY($1::uuid[])", [rows.map((fileRow) => fileRow.id)]);
    }
    await syncProfileCompletion(client, userId);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Profile image transaction rollback failed.", { code: rollbackError.code || "unknown" });
    }
    for (const staged of stagedOldFiles.reverse()) {
      try { await restoreStagedFile(staged); }
      catch (restoreError) {
        console.error("Could not restore a replaced profile image.", { code: restoreError.code || "unknown" });
      }
    }
    try { await removeStoredFile(saved.storagePath); }
    catch (cleanupError) {
      console.error("Could not clean up an uncommitted profile image.", { code: cleanupError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
  for (const staged of stagedOldFiles) {
    try { await purgeStagedFile(staged); }
    catch (error) {
      console.error("Could not purge a replaced profile image.", { code: error.code || "unknown" });
    }
  }
  const { rows } = await databasePool.query(
    `SELECT id FROM files WHERE uploaded_by = $1 AND entity_type = 'PROFILE_IMAGE' AND entity_id = $1
     ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  return { fileId: rows[0].id };
}

async function deleteProfileImage(databasePool, userId, fileId) {
  const client = await databasePool.connect();
  let staged = null;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT id, storage_path FROM files
        WHERE id = $1 AND uploaded_by = $2 AND entity_type = 'PROFILE_IMAGE' AND entity_id = $2
        FOR UPDATE`,
      [uuid(fileId), userId]
    );
    if (!rows[0]) throw new HttpError(404, "file_not_found", "Profile image not found.");
    staged = await stageStoredFile(rows[0].storage_path);
    await client.query("DELETE FROM files WHERE id=$1", [rows[0].id]);
    await syncProfileCompletion(client, userId);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Profile image deletion rollback failed.", { code: rollbackError.code || "unknown" });
    }
    try { await restoreStagedFile(staged); }
    catch (restoreError) {
      console.error("Could not restore a profile image after deletion failed.", { code: restoreError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
  try { await purgeStagedFile(staged); }
  catch (error) {
    console.error("Could not purge a deleted profile image.", { code: error.code || "unknown" });
  }
}

async function replaceProfileResume(databasePool, userId, file) {
  const saved = await writeUpload(file, "job-resume");
  const client = await databasePool.connect();
  let oldFile = null;
  let stagedOldFile = null;
  let newFileId;
  try {
    await client.query("BEGIN");
    const { rows: profileRows } = await client.query(
      "SELECT resume_file_id FROM profiles WHERE id=$1 FOR UPDATE",
      [userId]
    );
    if (!profileRows[0]) throw new HttpError(404, "profile_not_found", "Application profile not found.");
    if (profileRows[0].resume_file_id) {
      const { rows } = await client.query(
        "SELECT id,storage_path FROM files WHERE id=$1 FOR UPDATE",
        [profileRows[0].resume_file_id]
      );
      oldFile = rows[0] ?? null;
    }
    const { rows: inserted } = await client.query(
      `INSERT INTO files (uploaded_by,storage_path,original_name,mime_type,size_bytes,entity_type,entity_id)
       VALUES ($1,$2,$3,$4,$5,'MEMBER_RESUME',$1) RETURNING id`,
      [userId, saved.storagePath, saved.originalName, saved.mimeType, saved.sizeBytes]
    );
    newFileId = inserted[0].id;
    await client.query("UPDATE profiles SET resume_file_id=$1,updated_at=NOW() WHERE id=$2", [newFileId, userId]);
    if (oldFile) {
      const { rowCount } = await client.query(
        "SELECT 1 FROM job_applications WHERE resume_file_id=$1 LIMIT 1",
        [oldFile.id]
      );
      if (!rowCount) {
        stagedOldFile = await stageStoredFile(oldFile.storage_path);
        await client.query("DELETE FROM files WHERE id=$1", [oldFile.id]);
      }
    }
    await syncProfileCompletion(client, userId);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Profile resume replacement rollback failed.", { code: rollbackError.code || "unknown" });
    }
    try { await restoreStagedFile(stagedOldFile); }
    catch (restoreError) {
      console.error("Could not restore a replaced profile resume.", { code: restoreError.code || "unknown" });
    }
    try { await removeStoredFile(saved.storagePath); }
    catch (cleanupError) {
      console.error("Could not clean up an uncommitted profile resume.", { code: cleanupError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
  try { await purgeStagedFile(stagedOldFile); }
  catch (cleanupError) {
    console.error("Could not purge a replaced profile resume.", { code: cleanupError.code || "unknown" });
  }
  return { fileId: newFileId };
}

async function deleteProfileResume(databasePool, userId) {
  const client = await databasePool.connect();
  let staged = null;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT f.id,f.storage_path
         FROM profiles p JOIN files f ON f.id=p.resume_file_id
        WHERE p.id=$1 FOR UPDATE OF p,f`,
      [userId]
    );
    if (!rows[0]) throw new HttpError(404, "resume_not_found", "Profile resume not found.");
    await client.query("UPDATE profiles SET resume_file_id=NULL,updated_at=NOW() WHERE id=$1", [userId]);
    const { rowCount } = await client.query(
      "SELECT 1 FROM job_applications WHERE resume_file_id=$1 LIMIT 1",
      [rows[0].id]
    );
    if (!rowCount) {
      staged = await stageStoredFile(rows[0].storage_path);
      await client.query("DELETE FROM files WHERE id=$1", [rows[0].id]);
    }
    await syncProfileCompletion(client, userId);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Profile resume deletion rollback failed.", { code: rollbackError.code || "unknown" });
    }
    try { await restoreStagedFile(staged); }
    catch (restoreError) {
      console.error("Could not restore a profile resume after deletion failed.", { code: restoreError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
  try { await purgeStagedFile(staged); }
  catch (cleanupError) {
    console.error("Could not purge a deleted profile resume.", { code: cleanupError.code || "unknown" });
  }
}

async function getAuthorizedFile(databasePool, user, fileId) {
  const { rows } = await databasePool.query(
    `SELECT id, uploaded_by, storage_path, original_name, mime_type, size_bytes, entity_type, entity_id
       FROM files WHERE id = $1`,
    [uuid(fileId)]
  );
  const file = rows[0];
  if (!file) throw new HttpError(404, "file_not_found", "File not found.");
  let mayRead = user.role === "SYSTEM_ADMIN" || file.uploaded_by === user.localUserId;
  if (file.entity_type === "PROFILE_IMAGE" && file.uploaded_by !== user.localUserId &&
      user.role !== "SYSTEM_ADMIN") {
    const { rowCount } = await databasePool.query(
      `SELECT 1 FROM profiles p JOIN users u ON u.id=p.id
        WHERE p.id=$1 AND u.role IN ('GENERAL_MEMBER', 'SYSTEM_ADMIN') AND u.status='ACTIVE'
          AND p.profile_visibility->>'profile'='true'`,
      [file.entity_id]
    );
    mayRead = rowCount > 0;
  }
  if (file.entity_type === "ANNOUNCEMENT_ATTACHMENT" && user.role !== "SYSTEM_ADMIN") {
    const { rowCount } = await databasePool.query(
      `SELECT 1 FROM announcements
        WHERE id=$1 AND status='PUBLISHED' AND (expires_at IS NULL OR expires_at>NOW())`,
      [file.entity_id]
    );
    mayRead = rowCount > 0;
  }
  if (!mayRead) throw new HttpError(403, "forbidden", "You cannot access this file.");
  const content = await readStoredFile(file.storage_path);
  return { ...file, content };
}

async function exportMyProfileData(databasePool, userId) {
  const id = uuid(userId, "userId");
  const profile = await getProfile(databasePool, id);
  const [applications, registrations, connections, files, notifications] = await Promise.all([
    databasePool.query(
      `SELECT ja.id, ja.job_id, j.title AS job_title, ja.status, ja.created_at, ja.updated_at
         FROM job_applications ja
         JOIN jobs j ON j.id = ja.job_id
        WHERE ja.applicant_id = $1
        ORDER BY ja.created_at DESC
        LIMIT 200`,
      [id]
    ),
    databasePool.query(
      `SELECT er.id, er.event_id, e.title AS event_title, er.status, er.payment_status, er.created_at
         FROM event_registrations er
         JOIN events e ON e.id = er.event_id
        WHERE er.user_id = $1
        ORDER BY er.created_at DESC
        LIMIT 200`,
      [id]
    ),
    databasePool.query(
      `SELECT id, requester_id, recipient_id, status, created_at, updated_at
         FROM connections
        WHERE requester_id = $1 OR recipient_id = $1
        ORDER BY created_at DESC
        LIMIT 200`,
      [id]
    ),
    databasePool.query(
      `SELECT id, original_name, mime_type, size_bytes, entity_type, created_at
         FROM files
        WHERE uploaded_by = $1
        ORDER BY created_at DESC
        LIMIT 200`,
      [id]
    ),
    databasePool.query(
      `SELECT id, title, body, notification_type, read_at, created_at
         FROM notifications
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 200`,
      [id]
    ),
  ]);

  await databasePool.query(
    `INSERT INTO admin_audit_logs (actor_user_id, action, target_type, target_id, metadata)
     VALUES ($1, 'MEMBER_DATA_EXPORT', 'USER', $2, $3::jsonb)`,
    [id, id, JSON.stringify({ exportedAt: new Date().toISOString() })]
  );

  return {
    exported_at: new Date().toISOString(),
    profile,
    job_applications: applications.rows,
    event_registrations: registrations.rows,
    connections: connections.rows,
    files: files.rows,
    notifications: notifications.rows,
  };
}

async function deleteMyAccount(databasePool, userId, confirmation) {
  const id = uuid(userId, "userId");
  if (typeof confirmation !== "string" || confirmation.trim().toUpperCase() !== "DELETE") {
    throw new HttpError(
      400,
      "invalid_confirmation",
      'Confirm permanent account deletion by typing "DELETE".'
    );
  }

  const client = await databasePool.connect();
  const stagedFiles = [];
  try {
    await client.query("BEGIN");
    const userRes = await client.query(
      `SELECT id, role, status
         FROM users
        WHERE id = $1
        FOR UPDATE`,
      [id]
    );
    const user = userRes.rows[0];
    if (!user) {
      throw new HttpError(404, "user_not_found", "Account not found.");
    }
    if (user.role === "SYSTEM_ADMIN" && user.status === "ACTIVE") {
      const adminCountRes = await client.query(
        `SELECT COUNT(*)::int AS active_admins
           FROM users
          WHERE role = 'SYSTEM_ADMIN' AND status = 'ACTIVE'`
      );
      if ((adminCountRes.rows[0]?.active_admins ?? 0) <= 1) {
        throw new HttpError(
          403,
          "last_admin_delete_forbidden",
          "Cannot delete the sole active system administrator account."
        );
      }
    }

    const fileRows = await client.query(
      `SELECT id, storage_path
         FROM files
        WHERE uploaded_by = $1 OR (entity_type = 'PROFILE_IMAGE' AND entity_id = $1)
           OR (entity_type = 'MEMBER_RESUME' AND entity_id = $1)`,
      [id]
    );
    for (const fileRow of fileRows.rows) {
      const staged = await stageStoredFile(fileRow.storage_path);
      if (staged) stagedFiles.push(staged);
    }

    await client.query("SAVEPOINT before_delete_audit");
    try {
      await client.query(
        `INSERT INTO admin_audit_logs (actor_user_id, action, target_type, target_id, metadata)
         VALUES ($1, 'MEMBER_ACCOUNT_DELETED', 'USER', $2, $3::jsonb)`,
        [id, id, JSON.stringify({ deletedAt: new Date().toISOString(), role: user.role })]
      );
    } catch (auditErr) {
      await client.query("ROLLBACK TO SAVEPOINT before_delete_audit");
      logger.warn("Account deletion audit entry skipped.", { code: auditErr?.code || "unknown" });
    }

    await client.query(`DELETE FROM files WHERE uploaded_by = $1`, [id]);
    await client.query(`DELETE FROM profiles WHERE id = $1`, [id]);
    await client.query(`DELETE FROM users WHERE id = $1`, [id]);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      logger.error("Account deletion rollback failed.", { code: rollbackError?.code || "unknown" });
    }
    for (const staged of stagedFiles) {
      try { await restoreStagedFile(staged); }
      catch (restoreError) {
        logger.error("Could not restore staged file after account deletion rollback.", {
          code: restoreError?.code || "unknown",
        });
      }
    }
    throw error;
  } finally {
    client.release();
  }

  for (const staged of stagedFiles) {
    try { await purgeStagedFile(staged); }
    catch (cleanupError) {
      logger.error("Could not purge deleted account file.", { code: cleanupError?.code || "unknown" });
    }
  }
  return { deleted: true };
}

module.exports = {
  computeProfileCompletion,
  deleteMyAccount,
  deleteProfileImage,
  deleteProfileResume,
  exportMyProfileData,
  getAuthorizedFile,
  getProfile,
  listBusinessCategories,
  replaceProfileImage,
  replaceProfileResume,
  updateProfile,
};
