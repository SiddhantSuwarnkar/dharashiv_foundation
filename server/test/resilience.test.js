const assert = require("node:assert/strict");
const http = require("node:http");
const { test } = require("node:test");
const express = require("express");

const { redactSensitive } = require("../src/lib/logger");
const {
  CircuitBreaker,
  RetryBudget,
  computeJitterDelay,
  createLoadSheddingMiddleware,
  withRetry,
} = require("../src/lib/resilience");
const { createIdempotencyMiddleware } = require("../src/middleware/idempotency");
const requestContextMiddleware = require("../src/middleware/request-context");
const { handleError, HttpError } = require("../src/lib/errors");
const { notifyActiveAdmins } = require("../src/services/notifications");
const { deleteMyAccount, exportMyProfileData } = require("../src/services/profile");
const { RegistrationValidationError, completeRegistration } = require("../src/services/registration");
const { createAuthRouter } = require("../src/routes/auth");

test("redactSensitive scrubs PII, secrets, Bearer tokens, and JWTs", () => {
  const cleaned = redactSensitive({
    password: "super-secret-password",
    email: "member@example.com",
    phone: "9876543210",
    note: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.signature",
    nested: { authorization: "Bearer abc.def.ghi", city: "Pune" },
  });

  assert.equal(cleaned.password, "[REDACTED]");
  assert.equal(cleaned.email, "[REDACTED]");
  assert.equal(cleaned.phone, "[REDACTED]");
  assert.equal(cleaned.note, "Bearer [REDACTED]");
  assert.equal(cleaned.nested.authorization, "[REDACTED]");
  assert.equal(cleaned.nested.city, "Pune");
});

test("RetryBudget enforces max retry ratio and withRetry applies jittered backoff", async () => {
  const budget = new RetryBudget({ maxRetryRatio: 0.1, minRetryAllowance: 2 });
  for (let i = 0; i < 20; i += 1) budget.recordAttempt();
  assert.equal(budget.canRetry(), true);
  budget.recordRetry();
  budget.recordRetry();
  assert.equal(budget.canRetry(), false);

  const delay = computeJitterDelay(1, 50, 200);
  assert.ok(delay >= 0 && delay <= 200);

  let calls = 0;
  const result = await withRetry(
    async () => {
      calls += 1;
      if (calls < 2) throw new Error("transient");
      return "ok";
    },
    { maxRetries: 2, baseDelayMs: 5, maxDelayMs: 10 }
  );
  assert.equal(result, "ok");
  assert.equal(calls, 2);
});

test("CircuitBreaker opens after consecutive failures and closes on recovery", () => {
  const breaker = new CircuitBreaker({ name: "test-dep", failureThreshold: 2, resetTimeoutMs: 25 });
  assert.equal(breaker.allowRequest(), true);
  breaker.onFailure();
  assert.equal(breaker.state, "CLOSED");
  breaker.onFailure();
  assert.equal(breaker.state, "OPEN");
  assert.equal(breaker.allowRequest(), false);

  breaker.openedAt = Date.now() - 50;
  assert.equal(breaker.allowRequest(), true);
  assert.equal(breaker.state, "HALF_OPEN");
  breaker.onSuccess();
  assert.equal(breaker.state, "CLOSED");
});

test("HTTP resilience middlewares: X-Request-ID, idempotency replay, load shedding, and sanitized error handling", async () => {
  let draining = false;
  let createCalls = 0;
  const app = express();
  app.use(requestContextMiddleware);
  app.use(createLoadSheddingMiddleware({
    maxInFlight: 10,
    maxEventLoopLagMs: 5000,
    isShuttingDown: () => draining,
  }));
  app.use(express.json());
  app.use(createIdempotencyMiddleware());

  app.get("/api/live", (_req, res) => res.json({ status: "live" }));
  app.post("/api/items", (_req, res) => {
    createCalls += 1;
    res.status(201).json({ id: "item-1", count: createCalls });
  });
  app.get("/api/boom", () => {
    throw new Error("SELECT * FROM users WHERE secret = 1");
  });
  app.get("/api/client-err", () => {
    throw new HttpError(400, "bad_input", "Invalid field");
  });
  app.use(handleError);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    // 1. Request ID echo
    const res1 = await fetch(`http://127.0.0.1:${port}/api/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": "key-123", "X-Request-ID": "trace-abc-1" },
      body: JSON.stringify({ name: "Test" }),
    });
    assert.equal(res1.status, 201);
    assert.equal(res1.headers.get("x-request-id"), "trace-abc-1");
    const body1 = await res1.json();
    assert.equal(body1.count, 1);

    // 2. Idempotency replay skips handler
    const res2 = await fetch(`http://127.0.0.1:${port}/api/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": "key-123" },
      body: JSON.stringify({ name: "Test" }),
    });
    assert.equal(res2.status, 201);
    assert.equal(res2.headers.get("idempotency-replayed"), "true");
    assert.equal(createCalls, 1);

    // 3. Invalid Idempotency-Key returns 400
    const badIdem = await fetch(`http://127.0.0.1:${port}/api/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": "bad key with spaces!" },
      body: "{}",
    });
    assert.equal(badIdem.status, 400);

    // 4. Error handler hides internal SQL details on 500
    const boomRes = await fetch(`http://127.0.0.1:${port}/api/boom`);
    assert.equal(boomRes.status, 500);
    const boomBody = await boomRes.json();
    assert.equal(boomBody.error.code, "internal_error");
    assert.ok(!JSON.stringify(boomBody).includes("SELECT"));

    // 5. Draining rejects normal routes with 503 while /api/live keeps responding
    draining = true;
    const drainRes = await fetch(`http://127.0.0.1:${port}/api/client-err`);
    assert.equal(drainRes.status, 503);
    const liveRes = await fetch(`http://127.0.0.1:${port}/api/live`);
    assert.equal(liveRes.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("set-based admin notifications avoid N+1 loops and data export records immutable audit event", async () => {
  const executed = [];
  const fakeExecutor = {
    async query(sql, values) {
      executed.push({ sql, values });
      if (sql.includes("FROM users u") || sql.includes("FROM profiles")) {
        return {
          rows: [{
            id: "00000000-0000-4000-8000-000000000001",
            registration_category: "member",
            full_name: "Export User",
            profile_completion_percent: 100,
            skills: null,
          }],
        };
      }
      return { rows: [] };
    },
  };

  await notifyActiveAdmins(fakeExecutor, "Test Title", "Test Body", "EVENT_REGISTRATION", "EVENT", "e1");
  assert.equal(executed.length, 1);
  assert.match(executed[0].sql, /INSERT INTO notifications[\s\S]*SELECT id[\s\S]*role = 'SYSTEM_ADMIN'/);

  executed.length = 0;
  const exported = await exportMyProfileData(fakeExecutor, "00000000-0000-4000-8000-000000000001");
  assert.ok(exported.exported_at);
  assert.ok(executed.some(({ sql }) => sql.includes("INSERT INTO admin_audit_logs") && sql.includes("MEMBER_DATA_EXPORT")));
});

test("completeRegistration falls back cleanly via savepoint when 006 consent columns are absent", async () => {
  const queries = [];
  const client = {
    async query(sql, values) {
      queries.push({ sql, values });
      if (sql.includes("INSERT INTO users")) {
        return { rows: [{ id: "u-1", supabase_uid: "sb-1", role: "GENERAL_MEMBER", status: "ACTIVE" }] };
      }
      if (sql.includes("FROM profiles")) return { rows: [] };
      if (sql.includes("terms_accepted_at")) {
        const err = new Error('column "terms_accepted_at" does not exist');
        err.code = "42703";
        throw err;
      }
      if (sql.includes("INSERT INTO profiles")) {
        return {
          rows: [{
            id: "u-1",
            registration_category: "student",
            full_name: "Fallback Member",
          }],
        };
      }
      return { rows: [] };
    },
    release() {},
  };
  const fakePool = {
    async connect() {
      return client;
    },
  };

  const result = await completeRegistration({
    pool: fakePool,
    user: { id: "sb-1", email: "user@example.com" },
    input: {
      fullName: "Fallback Member",
      village: "Ter",
      taluka: "Dharashiv",
      district: "Dharashiv",
      currentCity: "Pune",
      dateOfBirth: "1999-05-01",
      gender: "Male",
      whatsappMobile: "9876543210",
      callingMobile: "9876543210",
      registrationCategory: "student",
      termsAccepted: true,
    },
  });

  assert.equal(result.userId, "u-1");
  assert.equal(result.profile.full_name, "Fallback Member");
  assert.ok(queries.some(({ sql }) => sql === "ROLLBACK TO SAVEPOINT before_profile_insert"));
  assert.ok(queries.some(({ sql }) => sql === "COMMIT"));
});

test("auth password verify and change endpoints require valid current password before updating", async () => {
  let updatedPassword = null;
  const router = createAuthRouter({
    databasePool: { async query() { return { rows: [] }; } },
    authenticate(req, _res, next) {
      req.user = { id: "sb-user-1", email: "user@example.com" };
      next();
    },
    async verifyPassword(email, userId, password) {
      return email === "user@example.com" && userId === "sb-user-1" && password === "OldPass123!";
    },
    async updatePassword(_token, newPassword) {
      updatedPassword = newPassword;
      return true;
    },
  });

  const app = express();
  app.use(express.json());
  app.use("/api/auth", router);
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  try {
    const wrongVerify = await fetch(`http://127.0.0.1:${port}/api/auth/verify-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-jwt" },
      body: JSON.stringify({ currentPassword: "WrongPassword" }),
    });
    assert.equal(wrongVerify.status, 400);

    const okVerify = await fetch(`http://127.0.0.1:${port}/api/auth/verify-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-jwt" },
      body: JSON.stringify({ currentPassword: "OldPass123!" }),
    });
    assert.equal(okVerify.status, 200);
    assert.deepEqual(await okVerify.json(), { verified: true });

    const bypassChange = await fetch(`http://127.0.0.1:${port}/api/auth/change-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-jwt" },
      body: JSON.stringify({ currentPassword: "WrongPassword", newPassword: "NewPass456!" }),
    });
    assert.equal(bypassChange.status, 400);
    assert.equal(updatedPassword, null);

    const samePassChange = await fetch(`http://127.0.0.1:${port}/api/auth/change-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-jwt" },
      body: JSON.stringify({ currentPassword: "OldPass123!", newPassword: "OldPass123!" }),
    });
    assert.equal(samePassChange.status, 400);

    const okChange = await fetch(`http://127.0.0.1:${port}/api/auth/change-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-jwt" },
      body: JSON.stringify({ currentPassword: "OldPass123!", newPassword: "NewPass456!" }),
    });
    assert.equal(okChange.status, 200);
    assert.equal(updatedPassword, "NewPass456!");
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test("CircuitBreaker limits HALF_OPEN to one concurrent probe and load shedding validates bounds", () => {
  const breaker = new CircuitBreaker({ name: "half-open-test", failureThreshold: 2, resetTimeoutMs: 5 });
  breaker.onFailure();
  breaker.onFailure();
  assert.equal(breaker.state, "OPEN");
  breaker.openedAt = Date.now() - 20;

  assert.equal(breaker.allowRequest(), true);
  assert.equal(breaker.state, "HALF_OPEN");
  assert.equal(breaker.allowRequest(), false);
  breaker.onSuccess();
  assert.equal(breaker.state, "CLOSED");
  assert.equal(breaker.allowRequest(), true);

  assert.throws(() => createLoadSheddingMiddleware({ maxInFlight: Number.NaN }), /MAX_IN_FLIGHT_REQUESTS/);
  assert.throws(() => createLoadSheddingMiddleware({ maxEventLoopLagMs: 0 }), /MAX_EVENT_LOOP_LAG_MS/);
});

test("GDPR export queries updated_at safely and deleteMyAccount enforces confirmation & sole-admin guard", async () => {
  const queries = [];
  const fakePool = {
    async query(sql, values) {
      queries.push({ sql, values });
      if (sql.includes("FROM users u") || sql.includes("FROM profiles")) {
        return { rows: [{ id: "00000000-0000-4000-8000-000000000001", registration_category: "member", full_name: "Test", profile_completion_percent: 100, skills: null }] };
      }
      return { rows: [] };
    },
    async connect() {
      return {
        async query(sql) {
          queries.push({ sql });
          if (sql.includes("FOR UPDATE")) {
            return { rows: [{ id: "00000000-0000-4000-8000-000000000001", role: "SYSTEM_ADMIN", status: "ACTIVE" }] };
          }
          if (sql.includes("COUNT(*)::int AS active_admins")) {
            return { rows: [{ active_admins: 1 }] };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };

  const snap = await exportMyProfileData(fakePool, "00000000-0000-4000-8000-000000000001");
  const connSql = queries.find((q) => q.sql.includes("FROM connections"))?.sql || "";
  assert.ok(!connSql.includes("responded_at"));
  assert.ok(connSql.includes("updated_at"));
  assert.ok(Array.isArray(snap.files));
  assert.ok(Array.isArray(snap.notifications));

  await assert.rejects(
    () => deleteMyAccount(fakePool, "00000000-0000-4000-8000-000000000001", "NOPE"),
    /invalid_confirmation|DELETE/
  );
  await assert.rejects(
    () => deleteMyAccount(fakePool, "00000000-0000-4000-8000-000000000001", "DELETE"),
    /sole active system administrator/
  );
});

test("completeRegistration rejects unaccepted Terms of Service and Privacy Policy", async () => {
  await assert.rejects(
    () => completeRegistration({
      pool: {},
      user: { id: "sb-1", email: "user@example.com" },
      input: {
        fullName: "Consent Test",
        village: "Ter",
        taluka: "Dharashiv",
        district: "Dharashiv",
        currentCity: "Pune",
        dateOfBirth: "1999-05-01",
        gender: "Male",
        whatsappMobile: "9876543210",
        callingMobile: "9876543210",
        registrationCategory: "student",
        termsAccepted: false,
      },
    }),
    (err) => err instanceof RegistrationValidationError && /Terms of Service/.test(err.message)
  );
});
