const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");
const { CircuitBreaker, RetryBudget, fetchWithResilience } = require("../lib/resilience");

require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const supabaseUrl = process.env.SUPABASE_URL;
const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error(
    "Missing required Supabase configuration: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY."
  );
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

const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false,
  },
  global: {
    fetch(url, init) {
      return fetchWithResilience(url, init, SUPABASE_FETCH_OPTIONS);
    },
  },
});

async function verifyUserPassword(email, expectedUserId, password) {
  const response = await fetchWithResilience(
    `${supabaseUrl.replace(/\/$/, "")}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        apikey: supabasePublishableKey,
        "Content-Type": "application/json",
      },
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
      headers: {
        apikey: supabasePublishableKey,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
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
