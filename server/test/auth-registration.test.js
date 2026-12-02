const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { after, before, test } = require("node:test");
const express = require("express");
const { pool } = require("../src/config/db");
const {
  createAuthenticateUser,
} = require("../src/middleware/auth");
const { createAuthRouter } = require("../src/routes/auth");

const users = new Map();
const testSupabaseIds = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const testEmail = `registration-test-${randomUUID()}@example.invalid`;
const businessCategory = "Other";
let categoryWasCreatedByTest = false;
let server;
let baseUrl;

const profile = {
  fullName: "Registration Test",
  village: "Test Village",
  taluka: "Test Taluka",
  district: "Test District",
  currentCity: "Test City",
  dateOfBirth: "1990-01-02",
  gender: "Prefer not to say",
  whatsappMobile: "9876543210",
  callingMobile: "9876543211",
  registrationCategory: "business",
  businessCategory,
  businessType: "Testing",
  termsAccepted: true,
};

function registerToken(token, id, email, emailConfirmedAt, userMetadata = {}) {
  users.set(token, {
    id,
    email,
    email_confirmed_at: emailConfirmedAt,
    user_metadata: userMetadata,
  });
}

async function postRegistration(token, body = profile) {
  return fetch(`${baseUrl}/api/auth/complete-registration`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

before(async () => {
  const category = await pool.query(
    "SELECT id FROM business_categories WHERE name = $1",
    [businessCategory]
  );
  categoryWasCreatedByTest = category.rows.length === 0;
  if (categoryWasCreatedByTest) {
    await pool.query(
      "INSERT INTO business_categories (name) VALUES ($1) ON CONFLICT (name) DO NOTHING",
      [businessCategory]
    );
  }

  registerToken("unverified-test-token", testSupabaseIds[0], testEmail, null);
  registerToken(
    "verified-test-token",
    testSupabaseIds[1],
    `verified-${testEmail}`,
    new Date().toISOString(),
    { role: "SYSTEM_ADMIN" }
  );
  registerToken(
    "admin-test-token",
    testSupabaseIds[2],
    `admin-${testEmail}`,
    new Date().toISOString(),
    { role: "GENERAL_MEMBER" }
  );
  registerToken(
    "invalid-test-token",
    testSupabaseIds[3],
    `invalid-${testEmail}`,
    new Date().toISOString()
  );
  registerToken(
    "inactive-test-token",
    testSupabaseIds[4],
    `inactive-${testEmail}`,
    new Date().toISOString()
  );
  registerToken(
    "pending-test-token",
    testSupabaseIds[5],
    `pending-${testEmail}`,
    new Date().toISOString()
  );
  registerToken(
    "rejected-test-token",
    testSupabaseIds[6],
    `rejected-${testEmail}`,
    new Date().toISOString()
  );

  await pool.query(
    `INSERT INTO users (supabase_uid, role, status)
     VALUES ($1, 'SYSTEM_ADMIN', 'ACTIVE'),
            ($2, 'GENERAL_MEMBER', 'SUSPENDED'),
            ($3, 'GENERAL_MEMBER', 'PENDING'),
            ($4, 'GENERAL_MEMBER', 'REJECTED')`,
    [testSupabaseIds[2], testSupabaseIds[4], testSupabaseIds[5], testSupabaseIds[6]]
  );

  const app = express();
  app.use(express.json());
  app.locals.databasePool = pool;
  const handleError = require("../src/middleware/error-handler");
  const authenticate = createAuthenticateUser({
    auth: {
      async getUser(token) {
        const user = users.get(token);
        return user
          ? { data: { user }, error: null }
          : { data: { user: null }, error: new Error("Invalid token") };
      },
    },
  });
  app.use("/api/auth", createAuthRouter({ databasePool: pool, authenticate }));
  const { authorizeRoles, requireActiveAccount } =
    require("../src/middleware/auth").createAuthorizationMiddleware(pool);
  app.get(
    "/test/member",
    authenticate,
    authorizeRoles("GENERAL_MEMBER"),
    (_req, res) => res.json({ ok: true })
  );
  app.get(
    "/test/admin",
    authenticate,
    authorizeRoles("SYSTEM_ADMIN"),
    (_req, res) => res.json({ ok: true })
  );
  app.get(
    "/test/member-dashboard",
    authenticate,
    authorizeRoles("GENERAL_MEMBER"),
    (_req, res) => res.json({ dashboard: "member" })
  );
  app.get(
    "/test/admin-dashboard",
    authenticate,
    authorizeRoles("SYSTEM_ADMIN"),
    (_req, res) => res.json({ dashboard: "admin" })
  );
  app.get(
    "/test/active",
    authenticate,
    requireActiveAccount,
    (_req, res) => res.json({ ok: true })
  );
  app.use(
    "/test/admin-routes",
    authenticate,
    requireActiveAccount,
    require("../src/routes/admin")
  );
  app.use(handleError);

  server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }

    await pool.query(
      `DELETE FROM profiles
        WHERE id IN (
          SELECT id FROM users WHERE supabase_uid = ANY($1::uuid[])
        )`,
      [testSupabaseIds]
    );
    await pool.query(
      "DELETE FROM users WHERE supabase_uid = ANY($1::uuid[])",
      [testSupabaseIds]
    );
    if (categoryWasCreatedByTest) {
      await pool.query(
        `DELETE FROM business_categories bc
          WHERE bc.name = $1
            AND NOT EXISTS (
              SELECT 1 FROM business_profiles bp WHERE bp.category_id = bc.id
            )`,
        [businessCategory]
      );
    }

    const remaining = await pool.query(
      "SELECT count(*)::int AS count FROM users WHERE supabase_uid = ANY($1::uuid[])",
      [testSupabaseIds]
    );
    assert.equal(remaining.rows[0].count, 0);
  } finally {
    await pool.end();
  }
});

test("rejects unverified users without creating local records", async () => {
  const categoriesResponse = await fetch(`${baseUrl}/api/auth/business-categories`);
  const categories = await categoriesResponse.json();
  assert.equal(categoriesResponse.status, 200);
  assert.ok(categories.data.some((category) => category.name === businessCategory));

  const response = await postRegistration("unverified-test-token");
  const body = await response.json();

  assert.equal(response.status, 403);
  assert.equal(body.error.code, "email_not_confirmed");
  const { rows } = await pool.query(
    "SELECT id FROM users WHERE supabase_uid = $1",
    [testSupabaseIds[0]]
  );
  assert.equal(rows.length, 0);
});

test("does not create records from GET /me and rejects invalid profile data", async () => {
  const meResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: "Bearer invalid-test-token" },
  });
  const me = await meResponse.json();
  assert.equal(meResponse.status, 200);
  assert.equal(me.id, null);
  assert.equal(me.userId, null);
  assert.equal(me.supabaseUserId, undefined);
  assert.equal(me.role, null);
  assert.equal(me.status, null);
  assert.equal(me.applicationUser, null);
  assert.equal(me.profile, null);
  assert.equal(me.profileCompletionRequired, true);

  const invalidResponse = await postRegistration("invalid-test-token", {
    ...profile,
    gender: "administrator",
  });
  const invalidBody = await invalidResponse.json();
  assert.equal(invalidResponse.status, 400);
  assert.equal(invalidBody.error.code, "invalid_registration");
  const { rows } = await pool.query(
    "SELECT id FROM users WHERE supabase_uid = $1",
    [testSupabaseIds[3]]
  );
  assert.equal(rows.length, 0);
});

test("creates a verified member and is idempotent on repeated callbacks", async () => {
  const attemptedPrivilegeEscalation = {
    ...profile,
    supabase_uid: randomUUID(),
    role: "SYSTEM_ADMIN",
    status: "SUSPENDED",
  };
  const response = await postRegistration(
    "verified-test-token",
    attemptedPrivilegeEscalation
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.supabaseUserId, undefined);
  assert.equal(body.role, "GENERAL_MEMBER");
  assert.equal(body.status, "ACTIVE");
  assert.equal(body.profile.full_name, profile.fullName);
  assert.equal(body.profile.business_profile.category_name, businessCategory);

  const repeatedResponse = await postRegistration(
    "verified-test-token",
    attemptedPrivilegeEscalation
  );
  const repeatedBody = await repeatedResponse.json();
  assert.equal(repeatedResponse.status, 200);
  assert.equal(repeatedBody.userId, body.userId);

  const { rows } = await pool.query(
    `SELECT u.role, u.status, p.id AS profile_id, bp.id AS business_profile_id
       FROM users u
       JOIN profiles p ON p.id = u.id
       JOIN business_profiles bp ON bp.user_id = u.id
      WHERE u.supabase_uid = $1`,
    [testSupabaseIds[1]]
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].role, "GENERAL_MEMBER");
  assert.equal(rows[0].status, "ACTIVE");

  const meResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: "Bearer verified-test-token" },
  });
  const me = await meResponse.json();
  assert.equal(meResponse.status, 200);
  assert.equal(me.id, body.userId);
  assert.equal(me.userId, body.userId);
  assert.equal(me.supabaseUserId, undefined);
  assert.equal(me.role, "GENERAL_MEMBER");
  assert.equal(me.status, "ACTIVE");
  assert.equal(me.applicationUser.role, "GENERAL_MEMBER");
  assert.equal(me.applicationUser.id, body.userId);
  assert.equal(me.applicationUser.supabase_uid, undefined);
  assert.equal(me.profile.full_name, profile.fullName);
  assert.equal(me.profile.id, body.userId);
  assert.equal(me.profile.registration_category, profile.registrationCategory);
  assert.equal(me.profile.email, `verified-${testEmail}`);
  assert.equal(me.profile.village, profile.village);
  assert.equal(me.profile.taluka, profile.taluka);
  assert.equal(me.profile.district, profile.district);
  assert.equal(me.profile.current_city, profile.currentCity);
  assert.equal(me.profile.date_of_birth, profile.dateOfBirth);
  assert.equal(me.profile.gender, profile.gender);
  assert.equal(me.profile.whatsapp_mobile, profile.whatsappMobile);
  assert.equal(me.profile.calling_mobile, profile.callingMobile);
  assert.equal(typeof me.profile.profile_completion_percent, "number");
  assert.equal(me.applicationUser.role, "GENERAL_MEMBER");
  assert.equal(me.applicationUser.status, "ACTIVE");
  assert.equal(me.profileCompletionRequired, false);
  assert.equal(users.get("verified-test-token").user_metadata.role, "SYSTEM_ADMIN");

  const memberAccess = await fetch(`${baseUrl}/test/member`, {
    headers: { Authorization: "Bearer verified-test-token" },
  });
  const memberAdminAccess = await fetch(`${baseUrl}/test/admin`, {
    headers: { Authorization: "Bearer verified-test-token" },
  });
  assert.equal(memberAccess.status, 200);
  assert.equal(memberAdminAccess.status, 403);
  const memberDashboard = await fetch(`${baseUrl}/test/member-dashboard`, {
    headers: { Authorization: "Bearer verified-test-token" },
  });
  const memberAdminDashboard = await fetch(`${baseUrl}/test/admin-dashboard`, {
    headers: { Authorization: "Bearer verified-test-token" },
  });
  assert.equal(memberDashboard.status, 200);
  assert.deepEqual(await memberDashboard.json(), { dashboard: "member" });
  assert.equal(memberAdminDashboard.status, 403);
  const memberAdminList = await fetch(`${baseUrl}/test/admin-routes/members`, {
    headers: { Authorization: "Bearer verified-test-token" },
  });
  const memberAdminMutation = await fetch(`${baseUrl}/test/admin-routes/members/${body.userId}/status`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer verified-test-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "SUSPENDED" }),
  });
  assert.equal(memberAdminList.status, 403);
  assert.equal(memberAdminMutation.status, 403);
  assert.equal((await memberAdminList.json()).error.code, "insufficient_permissions");
});

test("preserves an existing SYSTEM_ADMIN role during profile completion", async () => {
  const response = await postRegistration("admin-test-token", {
    ...profile,
    registrationCategory: "other",
    businessCategory: "",
    businessType: "",
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.role, "SYSTEM_ADMIN");
  assert.equal(body.status, "ACTIVE");

  const { rows } = await pool.query(
    "SELECT role, status FROM users WHERE supabase_uid = $1",
    [testSupabaseIds[2]]
  );
  assert.deepEqual(rows[0], { role: "SYSTEM_ADMIN", status: "ACTIVE" });

  const adminAccess = await fetch(`${baseUrl}/test/admin`, {
    headers: { Authorization: "Bearer admin-test-token" },
  });
  const adminMeResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: "Bearer admin-test-token" },
  });
  const adminMe = await adminMeResponse.json();
  assert.equal(adminMeResponse.status, 200);
  assert.equal(adminMe.role, "SYSTEM_ADMIN");
  assert.equal(adminMe.applicationUser.role, "SYSTEM_ADMIN");
  assert.equal(adminMe.profile.registration_category, "other");
  assert.equal(users.get("admin-test-token").user_metadata.role, "GENERAL_MEMBER");

  const adminDashboard = await fetch(`${baseUrl}/test/admin-dashboard`, {
    headers: { Authorization: "Bearer admin-test-token" },
  });
  const adminMemberDashboard = await fetch(`${baseUrl}/test/member-dashboard`, {
    headers: { Authorization: "Bearer admin-test-token" },
  });
  assert.equal(adminDashboard.status, 200);
  assert.deepEqual(await adminDashboard.json(), { dashboard: "admin" });
  assert.equal(adminMemberDashboard.status, 403);

  const adminMemberList = await fetch(`${baseUrl}/test/admin-routes/members`, {
    headers: { Authorization: "Bearer admin-test-token" },
  });
  const adminSelfStatusChange = await fetch(`${baseUrl}/test/admin-routes/members/${body.userId}/status`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer admin-test-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "SUSPENDED" }),
  });
  const adminMemberAccess = await fetch(`${baseUrl}/test/member`, {
    headers: { Authorization: "Bearer admin-test-token" },
  });
  assert.equal(adminAccess.status, 200);
  assert.equal(adminMemberList.status, 200);
  assert.equal(adminSelfStatusChange.status, 403);
  assert.equal((await adminSelfStatusChange.json()).error.code, "self_status_change_forbidden");
  assert.equal(adminMemberAccess.status, 403);
});

test("blocks pending, suspended and rejected accounts from protected APIs", async () => {
  for (const token of [
    "pending-test-token",
    "inactive-test-token",
    "rejected-test-token",
  ]) {
    const response = await fetch(`${baseUrl}/test/member`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    assert.equal(response.status, 403);
    assert.equal(body.error.code, "account_inactive");
  }
});
