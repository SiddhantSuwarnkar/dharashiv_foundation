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

const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false,
  },
  global: {
    fetch(url, init) {
      return fetchWithResilience(url, init, {
        timeoutMs: 8000,
        breaker: supabaseBreaker,
        budget: supabaseRetryBudget,
        maxRetries: 2,
      });
    },
  },
});

module.exports = supabase;
module.exports.supabaseBreaker = supabaseBreaker;
module.exports.supabaseRetryBudget = supabaseRetryBudget;
