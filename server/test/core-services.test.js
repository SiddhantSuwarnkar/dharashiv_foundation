const assert = require("node:assert/strict");
const { test } = require("node:test");
const express = require("express");
const admin = require("../src/services/admin");
const announcements = require("../src/services/announcements");
const events = require("../src/services/events");
const jobs = require("../src/services/jobs");
const members = require("../src/services/members");
const notifications = require("../src/services/notifications");
const profile = require("../src/services/profile");
const { computeProfileCompletion } = profile;
const { handleError, HttpError } = require("../src/lib/errors");
const { pool } = require("../src/config/db");
const announcementRoutes = require("../src/routes/announcements");
const {
  MAX_FILE_SIZE,
  purgeStagedFile,
  readStoredFile,
  restoreStagedFile,
  stageStoredFile,
  validateUpload,
  writeUpload,
} = require("../src/storage/files");

function fakePool(queryHandler, clientHandler) {
  const queries = [];
  const pool = {
    queries,
    async query(sql, values) {
      queries.push({ sql, values });
      return queryHandler(sql, values);
    },
    async connect() {
      return {
        async query(sql, values) {
          queries.push({ sql, values });
          return clientHandler(sql, values);
        },
        release() {},
      };
    },
  };
  return pool;
}

test("profile retrieval maps optional profiles without inventing records", async () => {
  const pool = fakePool(() => ({
    rows: [{
      id: "local-user",
      registration_category: "student",
      full_name: "Test Member",
      profile_completion_percent: 100,
      college_institution: null,
      course_degree: null,
      branch_department: null,
      class_year: null,
      student_completion: null,
      designation: null,
      organization: null,
      professional_category: null,
      experience: null,
      skills: null,
      professional_completion: null,
      business_profile_id: null,
      category_id: null,
      business_category: null,
      business_type: null,
      business_name: null,
      business_completion: null,
    }],
  }));
  const result = await profile.getProfile(pool, "local-user");
  assert.equal(result.full_name, "Test Member");
  assert.equal(result.student_profile, null);
  assert.equal(result.professional_profile, null);
  assert.equal(result.business_profile, null);
  assert.match(pool.queries[0].sql, /WHERE p\.id = \$1/);
});

test("member job browsing is restricted to open jobs and uses parameterized search", async () => {
  const pool = fakePool((sql) => sql.includes("COUNT(*)")
    ? { rows: [{ total: 0 }] }
    : { rows: [] });
  const result = await jobs.listJobs(pool, { localUserId: "member-id", role: "GENERAL_MEMBER" }, { search: "x' OR 1=1 --" });
  assert.equal(result.pagination.total, 0);
  const records = pool.queries.find(({ sql }) => sql.includes("FROM jobs j"));
  assert.match(records.sql, /j\.status = \$1/);
  assert.equal(records.values[0], "OPEN");
  assert.ok(records.values.includes("%x' OR 1=1 --%"));
});

test("public member results redact fields according to visibility settings", async () => {
  const pool = fakePool((sql) => sql.includes("COUNT(*)")
    ? { rows: [{ total: 1 }] }
    : { rows: [{
        member_id: "member-id",
        full_name: "Public Member",
        joined_at: "2026-01-01T00:00:00Z",
        registration_category: "professional",
        current_city: "Dharashiv",
        district: "Dharashiv",
        profile_image_file_id: null,
        profile_visibility: { profile: true, email: false, phone: false, professional: false, education: false },
        email: "private@example.test",
        whatsapp_mobile: "9999999999",
        designation: "Private designation",
        college_institution: "Private college",
        biography: "Visible intro",
        interests: "Visible interests",
        connection_status: null,
      }] });
  const result = await members.listPublicMembers(pool, "9d3e8b99-1716-4d3e-83c0-25cc8443d6c6", {});
  assert.equal(result.data[0].email, null);
  assert.equal(result.data[0].phone, null);
  assert.equal(result.data[0].professional_profile, null);
  assert.equal(result.data[0].education, null);
  assert.equal(result.data[0].biography, "Visible intro");
  const query = pool.queries[0].sql;
  assert.match(query, /u\.role='GENERAL_MEMBER'/);
  assert.match(query, /u\.status='ACTIVE'/);
  assert.match(query, /p\.profile_visibility->>'profile' = 'true'/);
});

test("event registration rejects an existing registration and rolls back", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id,title,status,registration_deadline,capacity,is_paid,registration_fee")) {
      return { rows: [{ id: "event-id", title: "Meetup", status: "UPCOMING", is_paid: false, capacity: null }] };
    }
    if (sql.includes("SELECT status FROM event_registrations")) return { rows: [{ status: "REGISTERED" }] };
    if (sql.includes("INSERT INTO event_registrations")) return { rows: [] };
    return { rows: [] };
  });
  await assert.rejects(
    events.registerForEvent(pool, { localUserId: "member-id" }, "9d3e8b99-1716-4d3e-83c0-25cc8443d6c6"),
    (error) => error instanceof HttpError && error.status === 409
  );
  assert.ok(pool.queries.some(({ sql }) => sql === "ROLLBACK"));
  assert.ok(!pool.queries.some(({ sql }) => sql.includes("INSERT INTO notifications")));
});

test("paid event registration requires explicit simulated-payment confirmation", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id,title,status,registration_deadline,capacity,is_paid,registration_fee")) {
      return { rows: [{ id: "event-id", title: "Fundraiser", status: "UPCOMING", is_paid: true, registration_fee: "50.00", capacity: null }] };
    }
    return { rows: [] };
  });
  await assert.rejects(
    events.registerForEvent(pool, { localUserId: "member-id" }, "9d3e8b99-1716-4d3e-83c0-25cc8443d6c6", {}),
    (error) => error instanceof HttpError && error.status === 402
  );
  assert.ok(pool.queries.some(({ sql }) => sql === "ROLLBACK"));
  assert.ok(!pool.queries.some(({ sql }) => sql.includes("INSERT INTO event_registrations")));
});

test("confirmed paid event registration returns an explicitly simulated transaction", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id,title,status,registration_deadline,capacity,is_paid,registration_fee")) {
      return { rows: [{ id: "event-id", title: "Fundraiser", status: "UPCOMING", is_paid: true, registration_fee: "50.00", capacity: null }] };
    }
    if (sql.includes("SELECT COUNT(*)::int AS count FROM event_registrations")) return { rows: [{ count: 0 }] };
    if (sql.includes("INSERT INTO event_registrations")) {
      return { rows: [{ id: "registration-id", event_id: "event-id", user_id: "member-id", status: "REGISTERED", payment_status: "PAID" }] };
    }
    if (sql.includes("INSERT INTO event_payment_transactions")) {
      return { rows: [{ transaction_reference: "SIM-TEST", amount: "50.00", provider: "SIMULATED", status: "SIMULATED_SUCCESS" }] };
    }
    return { rows: [] };
  });
  const result = await events.registerForEvent(
    pool,
    { localUserId: "member-id" },
    "9d3e8b99-1716-4d3e-83c0-25cc8443d6c6",
    { confirmMockPayment: true }
  );
  assert.equal(result.payment_simulated, true);
  assert.equal(result.payment.provider, "SIMULATED");
  assert.equal(result.payment.status, "SIMULATED_SUCCESS");
  assert.ok(pool.queries.some(({ sql }) => sql === "COMMIT"));
});

test("job deletion locks the job and preserves jobs with applications", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id FROM jobs")) return { rows: [{ id: "job-id" }], rowCount: 1 };
    if (sql.includes("FROM job_applications")) return { rows: [{ "?column?": 1 }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
  await assert.rejects(
    jobs.deleteJob(pool, "b5a7655e-14af-4e16-bc37-1573c820b80d"),
    (error) => error.status === 409
  );
  assert.match(pool.queries[1].sql, /FOR UPDATE/);
  assert.ok(pool.queries.some(({ sql }) => sql === "ROLLBACK"));
  assert.ok(!pool.queries.some(({ sql }) => sql.startsWith("DELETE FROM jobs")));
});

test("duplicate job applications return conflict without trusting client ownership", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id FROM jobs")) return { rows: [{ id: "job-id" }], rowCount: 1 };
    if (sql.includes("SELECT application_deadline FROM jobs")) return { rows: [{ application_deadline: null }] };
    if (sql.includes("INSERT INTO job_applications")) {
      const error = new Error("duplicate key");
      error.code = "23505";
      throw error;
    }
    return { rows: [] };
  });
  await assert.rejects(
    jobs.applyForJob(
      pool,
      { localUserId: "verified-local-user" },
      "b5a7655e-14af-4e16-bc37-1573c820b80d",
      { fullName: "Member", email: "member@example.test", coverLetter: "I am interested.", resumeLink: "https://example.test/resume" },
      null
    ),
    (error) => error instanceof HttpError && error.status === 409
  );
  const insert = pool.queries.find(({ sql }) => sql.includes("INSERT INTO job_applications"));
  assert.equal(insert.values[2], "verified-local-user");
});

test("announcement publication transaction targets active general members", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("INSERT INTO announcements")) {
      return { rows: [{ id: "announcement-id", status: "PUBLISHED", title: "Update" }] };
    }
    return { rows: [], rowCount: 0 };
  });
  const result = await announcements.createAnnouncement(pool, "admin-id", {
    title: "Update",
    content: "Published update",
    status: "PUBLISHED",
  });
  assert.equal(result.status, "PUBLISHED");
  const broadcast = pool.queries.find(({ sql }) => sql.includes("INSERT INTO notifications"));
  assert.match(broadcast.sql, /role = 'GENERAL_MEMBER' AND status = 'ACTIVE'/);
});

test("announcement drafts persist without generating notifications", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("INSERT INTO announcements")) {
      return { rows: [{ id: "announcement-id", status: "DRAFT", title: "Draft" }] };
    }
    return { rows: [] };
  });
  const result = await announcements.createAnnouncement(pool, "admin-id", {
    title: "Draft",
    content: "Not published",
  });
  assert.equal(result.status, "DRAFT");
  assert.ok(!pool.queries.some(({ sql }) => sql.includes("INSERT INTO notifications")));
  assert.ok(pool.queries.some(({ sql }) => sql === "COMMIT"));
});

test("announcement publication notifies once across repeated publish requests", async () => {
  let status = "DRAFT";
  const pool = fakePool(() => ({ rows: [] }), (sql, values) => {
    if (sql.includes("SELECT id,status,expires_at")) {
      return { rows: [{ id: "announcement-id", status, expires_at: null }] };
    }
    if (sql.includes("UPDATE announcements SET")) {
      status = values[0];
      return { rows: [{ id: "announcement-id", status, title: "Update" }] };
    }
    return { rows: [] };
  });
  await announcements.updateAnnouncement(pool, "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c", { status: "PUBLISHED" });
  await announcements.updateAnnouncement(pool, "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c", { status: "PUBLISHED" });
  assert.equal(pool.queries.filter(({ sql }) => sql.includes("INSERT INTO notifications")).length, 1);
});

test("announcement unpublishing clears its current publication timestamp", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql, values) => {
    if (sql.includes("SELECT id,status,expires_at")) {
      return { rows: [{ id: "announcement-id", status: "PUBLISHED", expires_at: null }] };
    }
    if (sql.includes("UPDATE announcements SET")) {
      assert.match(sql, /published_at=NULL/);
      return { rows: [{ id: "announcement-id", status: values[0], published_at: null }] };
    }
    return { rows: [] };
  });
  const result = await announcements.updateAnnouncement(pool, "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c", {
    status: "UNPUBLISHED",
  });
  assert.equal(result.published_at, null);
});

test("announcements without author profiles remain visible and expired items stay private", async () => {
  const pool = fakePool((sql) => sql.includes("COUNT(*)")
    ? { rows: [{ total: 0 }] }
    : { rows: [] });
  await announcements.listAnnouncements(pool, { role: "GENERAL_MEMBER" }, {});
  const records = pool.queries.find(({ sql }) => sql.includes("FROM announcements a"));
  assert.match(records.sql, /LEFT JOIN profiles p/);
  assert.match(records.sql, /a\.status='PUBLISHED'/);
  assert.match(records.sql, /a\.expires_at IS NULL OR a\.expires_at > NOW\(\)/);
});

test("announcement input rejects invalid expiration dates and unsupported fields", async () => {
  const pool = fakePool(() => ({ rows: [] }));
  await assert.rejects(
    announcements.createAnnouncement(pool, "admin-id", {
      title: "Invalid",
      content: "Invalid date",
      expiresAt: "next week",
    }),
    (error) => error instanceof HttpError && error.status === 400
  );
  await assert.rejects(
    announcements.createAnnouncement(pool, "admin-id", {
      title: "Invalid",
      content: "Client-supplied ownership is ignored",
      createdBy: "another-user",
    }),
    (error) => error instanceof HttpError && error.status === 400
  );
  assert.equal(pool.queries.length, 0);
});

test("announcement pinning validates booleans and sorts pinned content first", async () => {
  const validationPool = fakePool(() => ({ rows: [] }), () => ({ rows: [] }));
  await assert.rejects(
    announcements.updateAnnouncement(validationPool, "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c", { isPinned: "yes" }),
    (error) => error instanceof HttpError && error.status === 400
  );
  assert.equal(validationPool.queries.length, 0);

  const listPool = fakePool((sql) => sql.includes("COUNT(*)")
    ? { rows: [{ total: 0 }] }
    : { rows: [] });
  await announcements.listAnnouncements(listPool, { role: "SYSTEM_ADMIN" }, {});
  assert.match(listPool.queries[0].sql, /ORDER BY a\.is_pinned DESC/);
});

test("an announcement cannot be published with an already elapsed expiry", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id,status,expires_at")) {
      return { rows: [{ id: "announcement-id", status: "DRAFT", expires_at: null }] };
    }
    return { rows: [] };
  });
  await assert.rejects(
    announcements.updateAnnouncement(pool, "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c", {
      status: "PUBLISHED",
      expiresAt: "2020-01-01T00:00:00Z",
    }),
    (error) => error instanceof HttpError && error.status === 400
  );
  assert.ok(!pool.queries.some(({ sql }) => sql.includes("UPDATE announcements SET")));
  assert.ok(pool.queries.some(({ sql }) => sql === "ROLLBACK"));
});

test("announcement mutation endpoints reject active general members over HTTP", async (context) => {
  const { rows } = await pool.query(
    "SELECT supabase_uid FROM users WHERE role='GENERAL_MEMBER' AND status='ACTIVE' LIMIT 1"
  );
  if (!rows[0]) {
    context.skip("No active GENERAL_MEMBER test identity is available.");
    return;
  }
  const app = express();
  app.locals.databasePool = pool;
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: rows[0].supabase_uid };
    next();
  });
  app.use("/api/announcements", announcementRoutes);
  app.use(handleError);
  const server = app.listen(0, "127.0.0.1");
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/announcements`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Must be rejected", content: "No mutation." }),
  });
  assert.equal(response.status, 403);
});

test("notification read is scoped to the authenticated local user", async () => {
  const pool = fakePool(() => ({ rows: [] }));
  await assert.rejects(
    notifications.markNotificationRead(pool, "authenticated-user", "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c"),
    (error) => error instanceof HttpError && error.status === 404
  );
  assert.equal(pool.queries[0].values[1], "authenticated-user");
  assert.match(pool.queries[0].sql, /WHERE id = \$1 AND user_id = \$2/);
});

test("marking all notifications read remains scoped to the authenticated user", async () => {
  const pool = fakePool(() => ({ rowCount: 3, rows: [] }));
  const result = await notifications.markAllNotificationsRead(pool, "authenticated-user");
  assert.deepEqual(result, { updated: 3 });
  assert.match(pool.queries[0].sql, /WHERE user_id = \$1 AND read_at IS NULL/);
  assert.deepEqual(pool.queries[0].values, ["authenticated-user"]);
});

test("member status changes preserve administrator accounts", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id,role,status FROM users")) return { rows: [{ id: "admin-id", role: "SYSTEM_ADMIN", status: "ACTIVE" }] };
    return { rows: [] };
  });
  await assert.rejects(
    admin.updateMemberStatus(pool, "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c", "SUSPENDED"),
    (error) => error instanceof HttpError && error.status === 403
  );
  assert.ok(!pool.queries.some(({ sql }) => sql.startsWith("UPDATE users")));
});

test("admin promotion requires an active member and writes a role-change audit", async () => {
  const memberId = "9d3e8b99-1716-4d3e-83c0-25cc8443d6c6";
  const adminId = "b5a7655e-14af-4e16-bc37-1573c820b80d";
  const pool = fakePool(() => ({ rows: [] }), (sql, values) => {
    if (sql.includes("SELECT id,role,status FROM users WHERE id=$1")) {
      return values[0] === memberId
        ? { rows: [{ id: memberId, role: "GENERAL_MEMBER", status: "ACTIVE" }] }
        : { rows: [{ id: adminId, role: "SYSTEM_ADMIN", status: "ACTIVE" }] };
    }
    if (sql.startsWith("INSERT INTO system_role_change_audit")) {
      return { rows: [{ id: "audit-id", previous_role: "GENERAL_MEMBER", new_role: "SYSTEM_ADMIN" }] };
    }
    return { rows: [] };
  });
  const result = await admin.promoteMember(
    pool,
    memberId,
    adminId
  );
  assert.equal(result.id, "audit-id");
  assert.ok(pool.queries.some(({ sql }) => sql.includes("UPDATE users SET role='SYSTEM_ADMIN'")));
  assert.ok(pool.queries.some(({ sql }) => sql.includes("INSERT INTO system_role_change_audit")));
  assert.ok(pool.queries.some(({ sql }) => sql === "COMMIT"));
});

test("admin demotion removes System Admin role, writes audit, and protects self or last admin", async () => {
  const targetAdminId = "9d3e8b99-1716-4d3e-83c0-25cc8443d6c6";
  const actorAdminId = "b5a7655e-14af-4e16-bc37-1573c820b80d";

  await assert.rejects(
    admin.demoteMember(fakePool(() => ({ rows: [] })), actorAdminId, actorAdminId),
    (error) => error instanceof HttpError && error.status === 400 && error.code === "self_demotion_forbidden"
  );

  const pool = fakePool(() => ({ rows: [] }), (sql, values) => {
    if (sql.includes("SELECT id,role,status FROM users WHERE id=$1")) {
      return { rows: [{ id: values[0], role: "SYSTEM_ADMIN", status: "ACTIVE" }] };
    }
    if (sql.includes("COUNT(*)::int AS admin_count")) {
      return { rows: [{ admin_count: 2 }] };
    }
    if (sql.startsWith("INSERT INTO system_role_change_audit")) {
      return { rows: [{ id: "audit-demote-id", previous_role: "SYSTEM_ADMIN", new_role: "GENERAL_MEMBER" }] };
    }
    return { rows: [] };
  });

  const result = await admin.demoteMember(pool, targetAdminId, actorAdminId);
  assert.equal(result.id, "audit-demote-id");
  assert.ok(pool.queries.some(({ sql }) => sql.includes("UPDATE users SET role='GENERAL_MEMBER'")));
  assert.ok(pool.queries.some(({ sql }) => sql.includes("INSERT INTO system_role_change_audit")));
  assert.ok(pool.queries.some(({ sql }) => sql === "COMMIT"));
});

test("profile completion ignores visibility preferences and increases incrementally with optional fields", () => {
  const baseProfile = {
    full_name: "Arjun Sutar",
    village: "Dharashiv",
    taluka: "Dharashiv",
    district: "Dharashiv",
    current_city: "Pune",
    date_of_birth: "2000-01-01",
    gender: "Male",
    whatsapp_mobile: "9999999999",
    calling_mobile: "9999999999",
    registration_category: "student",
    profile_visibility: { profile: false, email: false, phone: false, professional: false, education: false },
  };
  const initialScore = computeProfileCompletion(baseProfile);
  assert.equal(initialScore, 45);

  const afterVisibilityChange = computeProfileCompletion({
    ...baseProfile,
    profile_visibility: { profile: true, email: true, phone: true, professional: true, education: true },
  });
  assert.equal(afterVisibilityChange, 45);

  const afterBiography = computeProfileCompletion({
    ...baseProfile,
    biography: "Computer science student.",
  });
  assert.equal(afterBiography, 55);

  const fullStudent = computeProfileCompletion({
    ...baseProfile,
    profile_image_file_id: "img-id",
    biography: "Computer science student.",
    interests: "AI, Web",
    resume_file_id: "resume-id",
    student_profile: {
      college_institution: "VIT Pune",
      course_degree: "BTech",
      branch_department: "CS",
      class_year: "Third Year",
    },
  });
  assert.equal(fullStudent, 100);
});

test("profile upload validates real file signature, declared MIME, and size", () => {
  const jpeg = { buffer: Buffer.from([0xff, 0xd8, 0xff]), size: 3, mimetype: "image/jpeg" };
  assert.equal(validateUpload(jpeg, "profile-image").mimeType, "image/jpeg");
  assert.throws(
    () => validateUpload({ ...jpeg, mimetype: "image/png" }, "profile-image"),
    (error) => error instanceof HttpError && error.status === 415
  );
  assert.throws(
    () => validateUpload({ ...jpeg, size: MAX_FILE_SIZE + 1 }, "profile-image"),
    (error) => error instanceof HttpError && error.status === 413
  );
  assert.throws(
    () => validateUpload({ ...jpeg, size: 1 }, "profile-image"),
    (error) => error instanceof HttpError && error.status === 413
  );
});

test("stored file deletion can be rolled back and paths cannot escape storage", async () => {
  const contents = Buffer.from([0xff, 0xd8, 0xff]);
  const uploaded = await writeUpload(
    { buffer: contents, size: contents.length, mimetype: "image/jpeg", originalname: "..\\member.jpg" },
    "profile-image"
  );
  assert.equal(uploaded.originalName, "member.jpg");
  await assert.rejects(stageStoredFile("../.env"), (error) => error.status === 404);
  const staged = await stageStoredFile(uploaded.storagePath);
  await assert.rejects(readStoredFile(uploaded.storagePath));
  await restoreStagedFile(staged);
  assert.deepEqual(await readStoredFile(uploaded.storagePath), contents);
  const finalStage = await stageStoredFile(uploaded.storagePath);
  await purgeStagedFile(finalStage);
  await assert.rejects(readStoredFile(uploaded.storagePath));
});

test("members cannot retrieve another member's private file", async () => {
  const pool = fakePool(() => ({
    rows: [{
      id: "file-id",
      uploaded_by: "another-member",
      storage_path: "private.jpg",
      original_name: "private.jpg",
      mime_type: "image/jpeg",
      size_bytes: 3,
      entity_type: "PROFILE_IMAGE",
      entity_id: "another-member",
    }],
  }));
  await assert.rejects(
    profile.getAuthorizedFile(
      pool,
      { localUserId: "authenticated-member", role: "GENERAL_MEMBER" },
      "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c"
    ),
    (error) => error.status === 403
  );
});

test("admin member listing validates filters and parameterizes search, with allowlisted sorting", async () => {
  const pool = fakePool((sql) => sql.includes("COUNT(*)::int AS total")
    ? { rows: [{ total: 1 }] }
    : { rows: [{ id: "member-id" }] });
  const result = await admin.listMembers(pool, {
    status: "ACTIVE",
    registrationCategory: "student",
    search: "x' OR 1=1 --",
    sort: "full_name",
    order: "ASC",
  });
  assert.equal(result.pagination.total, 1);
  const records = pool.queries.find(({ sql }) => sql.includes("FROM users u JOIN profiles p"));
  assert.match(records.sql, /ORDER BY p\.full_name ASC,u\.id ASC/);
  assert.ok(records.values.includes("ACTIVE"));
  assert.ok(records.values.includes("student"));
  assert.ok(records.values.includes("%x' OR 1=1 --%"));
});

test("admin member filters reject invalid categories, sort columns, and long search terms", async () => {
  const pool = fakePool(() => ({ rows: [] }));
  await assert.rejects(admin.listMembers(pool, { registrationCategory: "administrator" }), (error) => error.status === 400);
  await assert.rejects(admin.listMembers(pool, { sort: "full_name; DROP TABLE users" }), (error) => error.status === 400);
  await assert.rejects(admin.listMembers(pool, { search: "x".repeat(101) }), (error) => error.status === 400);
  await assert.rejects(admin.listMembers(pool, { page: ["1"] }), (error) => error.status === 400);
  await assert.rejects(admin.listMembers(pool, { page: "1e10" }), (error) => error.status === 400);
  assert.equal(pool.queries.length, 0);
});

test("admin dashboard returns complete grouped counts and bounded recent records", async () => {
  const pool = fakePool((sql) => {
    if (sql.includes("FROM users")) return { rows: [{ status: "ACTIVE", count: 4 }, { status: "PENDING", count: 2 }] };
    if (sql.includes("FROM jobs")) return { rows: [{ status: "OPEN", count: 3 }] };
    if (sql.includes("SELECT status,COUNT(*)::int AS count FROM job_applications")) return { rows: [{ status: "APPLIED", count: 7 }] };
    if (sql.includes("SELECT ja.id")) return { rows: [{ id: "application-id" }] };
    if (sql.includes("FROM event_registrations er")) return { rows: [{ id: "registration-id" }] };
    if (sql.includes("SELECT COUNT(*)::int AS count FROM announcements")) return { rows: [{ count: 9 }] };
    if (sql.includes("FROM announcements")) return { rows: [{ id: "announcement-id" }] };
    if (sql.includes("FROM events")) return { rows: [{ status: "UPCOMING", count: 5 }] };
    return { rows: [] };
  });
  const result = await admin.dashboardStats(pool);
  assert.deepEqual(result.members, { total: 6, ACTIVE: 4, PENDING: 2, SUSPENDED: 0, REJECTED: 0 });
  assert.deepEqual(result.jobs, { PENDING: 0, OPEN: 3, CLOSED: 0, REJECTED: 0, EXPIRED: 0 });
  assert.equal(result.applications.APPLIED, 7);
  assert.equal(result.events.UPCOMING, 5);
  assert.equal(result.published_announcements, 9);
  assert.equal(result.upcoming_events.length, 1);
  assert.equal(result.recent_applications.length, 1);
  assert.equal(result.recent_registrations.length, 1);
});

test("member status updates enforce transition and prevent administrator self-lockout", async () => {
  const adminId = "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c";
  const selfPool = fakePool(() => ({ rows: [] }));
  await assert.rejects(
    admin.updateMemberStatus(selfPool, adminId, "SUSPENDED", adminId),
    (error) => error instanceof HttpError && error.status === 403
  );
  assert.equal(selfPool.queries.length, 0);

  const memberId = "9d3e8b99-1716-4d3e-83c0-25cc8443d6c6";
  const invalidTransitionPool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id,role,status")) return { rows: [{ id: memberId, role: "GENERAL_MEMBER", status: "PENDING" }] };
    return { rows: [] };
  });
  await assert.rejects(
    admin.updateMemberStatus(invalidTransitionPool, memberId, "SUSPENDED", adminId),
    (error) => error instanceof HttpError && error.status === 409
  );
  assert.ok(!invalidTransitionPool.queries.some(({ sql }) => sql.startsWith("UPDATE users")));
});

test("business categories use server-side search, count, sorting, and pagination", async () => {
  const pool = fakePool((sql) => sql.includes("COUNT(*)::int AS total")
    ? { rows: [{ total: 2 }] }
    : { rows: [{ id: "category-id", business_profiles_count: 3 }] });
  const result = await admin.listBusinessCategories(pool, { search: "Retail", sort: "businesses", order: "DESC", page: "2", limit: "1" });
  assert.equal(result.pagination.page, 2);
  assert.equal(result.pagination.total, 2);
  const records = pool.queries.find(({ sql }) => sql.includes("LEFT JOIN business_profiles"));
  assert.match(records.sql, /ORDER BY business_profiles_count DESC/);
  assert.equal(records.values[0], "%Retail%");
});

test("business categories with dependent profiles cannot be deleted", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id FROM business_categories")) return { rows: [{ id: "category-id" }], rowCount: 1 };
    if (sql.includes("SELECT 1 FROM business_profiles")) return { rows: [{ "?column?": 1 }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
  await assert.rejects(
    admin.deleteBusinessCategory(pool, "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c"),
    (error) => error instanceof HttpError && error.status === 409
  );
  assert.ok(pool.queries.some(({ sql }) => sql === "ROLLBACK"));
  assert.ok(!pool.queries.some(({ sql }) => sql.startsWith("DELETE FROM business_categories")));
});

test("business categories without dependent profiles are deleted transactionally", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id FROM business_categories")) return { rows: [{ id: "category-id" }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
  await admin.deleteBusinessCategory(pool, "2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c");
  assert.ok(pool.queries.some(({ sql }) => sql === "BEGIN"));
  assert.ok(pool.queries.some(({ sql }) => sql.startsWith("DELETE FROM business_categories")));
  assert.ok(pool.queries.some(({ sql }) => sql === "COMMIT"));
});

test("job and application lists validate filters and sort on allowlisted columns", async () => {
  const pool = fakePool((sql) => sql.includes("COUNT(*)::int AS total")
    ? { rows: [{ total: 0 }] }
    : { rows: [] });
  await jobs.listJobs(pool, { localUserId: "admin-id", role: "SYSTEM_ADMIN" }, { status: "OPEN", sort: "title", order: "ASC" });
  assert.match(pool.queries[0].sql, /ORDER BY j\.title ASC/);
  assert.equal(pool.queries[0].values[0], "OPEN");
  await assert.rejects(
    jobs.listJobs(pool, { localUserId: "admin-id", role: "SYSTEM_ADMIN" }, { sort: "title DESC; SELECT" }),
    (error) => error.status === 400
  );
  const applicationsPool = fakePool(() => ({ rows: [{ total: 1 }] }));
  await jobs.listApplications(applicationsPool, { localUserId: "member-id", role: "GENERAL_MEMBER" }, {
    status: "APPLIED", search: "Taylor", sort: "job_title", order: "ASC",
  });
  assert.match(applicationsPool.queries[0].sql, /ja\.applicant_id = \$1/);
  assert.match(applicationsPool.queries[0].sql, /ORDER BY j\.title ASC/);
  assert.ok(applicationsPool.queries[0].values.includes("%Taylor%"));
  assert.match(applicationsPool.queries[1].sql, /JOIN jobs j/);
});

test("event registration filters and notification filters remain user scoped", async () => {
  const registrationPool = fakePool(() => ({ rows: [{ total: 0 }] }));
  await events.listRegistrations(registrationPool, { localUserId: "member-id", role: "GENERAL_MEMBER" }, {
    search: "Meetup", status: "REGISTERED", sort: "event_start", order: "ASC",
  });
  assert.match(registrationPool.queries[0].sql, /er\.user_id=\$1/);
  assert.match(registrationPool.queries[0].sql, /ORDER BY e\.start_at ASC/);
  assert.ok(registrationPool.queries[0].values.includes("%Meetup%"));

  const notificationPool = fakePool((sql) => sql.includes("unread_count")
    ? { rows: [{ unread_count: 3 }] }
    : sql.includes("COUNT(*)::int AS total")
      ? { rows: [{ total: 1 }] }
      : { rows: [] });
  const result = await notifications.listNotifications(notificationPool, "member-id", {
    status: "UNREAD", search: "event", sort: "title", order: "ASC",
  });
  assert.equal(result.unreadCount, 3);
  const notificationRecords = notificationPool.queries.find(({ sql }) => sql.includes("FROM notifications n"));
  assert.match(notificationRecords.sql, /n\.user_id = \$1/);
  assert.match(notificationRecords.sql, /ORDER BY n\.title ASC/);
  assert.ok(notificationRecords.values.includes("%event%"));
});

test("event deletion locks the event and preserves registrations", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id FROM events")) return { rows: [{ id: "event-id" }], rowCount: 1 };
    if (sql.includes("FROM event_registrations")) return { rows: [{ "?column?": 1 }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });

  await assert.rejects(
    events.deleteEvent(pool, "9d3e8b99-1716-4d3e-83c0-25cc8443d6c6"),
    (error) => error.status === 409
  );
  assert.match(pool.queries[1].sql, /FOR UPDATE/);
  assert.ok(pool.queries.some(({ sql }) => sql === "ROLLBACK"));
  assert.ok(!pool.queries.some(({ sql }) => sql.startsWith("DELETE FROM events")));
});

test("event capacity cannot be lowered below active registrations", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id,start_at,end_at,registration_deadline,capacity,is_paid,registration_fee")) {
      return { rows: [{ id: "event-id", start_at: "2026-12-01T00:00:00Z", end_at: null, registration_deadline: null, capacity: 10, is_paid: false, registration_fee: 0 }] };
    }
    if (sql.includes("SELECT COUNT(*)::int AS count FROM event_registrations")) return { rows: [{ count: 3 }] };
    return { rows: [] };
  });
  await assert.rejects(
    events.updateEvent(pool, "9d3e8b99-1716-4d3e-83c0-25cc8443d6c6", { capacity: 2 }),
    (error) => error instanceof HttpError && error.status === 409
  );
  assert.ok(pool.queries.some(({ sql }) => sql === "ROLLBACK"));
  assert.ok(!pool.queries.some(({ sql }) => sql.startsWith("UPDATE events SET")));
});

test("application withdrawal records the previous status in history", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id,status FROM job_applications")) return { rows: [{ id: "application-id", status: "UNDER_REVIEW" }] };
    return { rows: [] };
  });
  const result = await jobs.withdrawApplication(pool, "member-id", "b5a7655e-14af-4e16-bc37-1573c820b80d");
  assert.deepEqual(result, { id: "application-id", status: "WITHDRAWN" });
  const history = pool.queries.find(({ sql }) => sql.includes("INSERT INTO job_application_status_history"));
  assert.equal(history.values[1], "UNDER_REVIEW");
  assert.equal(history.values[2], "member-id");
  assert.ok(pool.queries.some(({ sql }) => sql === "COMMIT"));
});
