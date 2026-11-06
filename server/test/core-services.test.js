const assert = require("node:assert/strict");
const { test } = require("node:test");
const express = require("express");
const admin = require("../src/services/admin");
const announcements = require("../src/services/announcements");
const events = require("../src/services/events");
const jobs = require("../src/services/jobs");
const notifications = require("../src/services/notifications");
const profile = require("../src/services/profile");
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

test("event registration rejects an existing registration and rolls back", async () => {
  const pool = fakePool(() => ({ rows: [] }), (sql) => {
    if (sql.includes("SELECT id, title FROM events")) return { rows: [{ id: "event-id", title: "Meetup" }] };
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
