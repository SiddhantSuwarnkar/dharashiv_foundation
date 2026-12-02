const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");
const { getRequestContext } = require("../lib/logger");
const { CircuitBreaker, RetryBudget, fetchWithResilience } = require("../lib/resilience");

if (process.env.NODE_ENV !== "production") {
  require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error(
    "Missing required Supabase configuration: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY."
  );
}
try {
  const parsedSupabaseUrl = new URL(supabaseUrl);
  if (
    parsedSupabaseUrl.protocol !== "https:" &&
    (process.env.NODE_ENV === "production" || parsedSupabaseUrl.protocol !== "http:")
  ) {
    throw new Error("Invalid protocol");
  }
} catch {
  throw new Error("SUPABASE_URL must be a valid URL (HTTPS in production).");
}

const supabaseBreaker = new CircuitBreaker({
  name: "supabase-auth",
  failureThreshold: 5,
  resetTimeoutMs: 30_000,
});
const supabaseRetryBudget = new RetryBudget({ maxRetryRatio: 0.1, minRetryAllowance: 5 });

const SUPABASE_FETCH_OPTIONS = {
  timeoutMs: 8000,
  breaker: supabaseBreaker,
  budget: supabaseRetryBudget,
  maxRetries: 2,
};

function withTraceHeaders(headers = {}) {
  const ctx = getRequestContext();
  if (!ctx) return headers;
  return {
    ...headers,
    ...(ctx.requestId ? { "X-Request-ID": ctx.requestId } : {}),
    ...(ctx.traceparent ? { traceparent: ctx.traceparent } : {}),
  };
}

const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false,
  },
  global: {
    fetch(url, init = {}) {
      const mergedHeaders = new Headers(init.headers || {});
      const trace = withTraceHeaders();
      for (const [k, v] of Object.entries(trace)) {
        if (!mergedHeaders.has(k)) mergedHeaders.set(k, v);
      }
      return fetchWithResilience(url, { ...init, headers: mergedHeaders }, SUPABASE_FETCH_OPTIONS);
    },
  },
});

async function verifyUserPassword(email, expectedUserId, password) {
  const response = await fetchWithResilience(
    `${supabaseUrl.replace(/\/$/, "")}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: withTraceHeaders({
        apikey: supabasePublishableKey,
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ email, password }),
    },
    { ...SUPABASE_FETCH_OPTIONS, maxRetries: 0 }
  );

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.user?.id || payload.user.id !== expectedUserId) {
    return false;
  }
  return true;
}

async function updateUserPassword(accessToken, newPassword) {
  const response = await fetchWithResilience(
    `${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`,
    {
      method: "PUT",
      headers: withTraceHeaders({
        apikey: supabasePublishableKey,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ password: newPassword }),
    },
    { ...SUPABASE_FETCH_OPTIONS, maxRetries: 0 }
  );

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(payload?.msg || payload?.message || "Unable to update password.");
    err.statusCode = response.status;
    err.code = payload?.error_code || payload?.code || "password_update_failed";
    throw err;
  }
  return true;
}

module.exports = supabase;
module.exports.supabaseBreaker = supabaseBreaker;
module.exports.supabaseRetryBudget = supabaseRetryBudget;
module.exports.updateUserPassword = updateUserPassword;
module.exports.verifyUserPassword = verifyUserPassword;
