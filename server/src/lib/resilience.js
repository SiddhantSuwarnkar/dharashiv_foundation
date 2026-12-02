const { HttpError } = require("./errors");
const { logger } = require("./logger");

class RetryBudget {
  constructor({ maxRetryRatio = 0.1, windowMs = 60_000, minRetryAllowance = 5 } = {}) {
    this.maxRetryRatio = maxRetryRatio;
    this.windowMs = windowMs;
    this.minRetryAllowance = minRetryAllowance;
    this.requests = [];
    this.retries = [];
  }

  _prune(now) {
    const cutoff = now - this.windowMs;
    while (this.requests.length && this.requests[0] < cutoff) this.requests.shift();
    while (this.retries.length && this.retries[0] < cutoff) this.retries.shift();
  }

  recordAttempt() {
    const now = Date.now();
    this._prune(now);
    this.requests.push(now);
  }

  canRetry() {
    const now = Date.now();
    this._prune(now);
    const maxRetries = Math.max(
      this.minRetryAllowance,
      Math.floor(this.requests.length * this.maxRetryRatio)
    );
    return this.retries.length < maxRetries;
  }

  recordRetry() {
    const now = Date.now();
    this._prune(now);
    this.retries.push(now);
  }
}

class CircuitBreaker {
  constructor({ name, failureThreshold = 5, resetTimeoutMs = 30_000 } = {}) {
    this.name = name || "dependency";
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.state = "CLOSED";
    this.consecutiveFailures = 0;
    this.openedAt = 0;
    this.halfOpenInFlight = false;
  }

  allowRequest() {
    if (this.state === "CLOSED") return true;
    if (this.state === "OPEN") {
      if (Date.now() - this.openedAt >= this.resetTimeoutMs) {
        this.state = "HALF_OPEN";
        this.halfOpenInFlight = true;
        return true;
      }
      return false;
    }
    if (this.halfOpenInFlight) {
      return false;
    }
    this.halfOpenInFlight = true;
    return true;
  }

  onSuccess() {
    if (this.state !== "CLOSED") {
      logger.info("Circuit breaker closed after recovery.", { dependency: this.name });
    }
    this.state = "CLOSED";
    this.consecutiveFailures = 0;
    this.openedAt = 0;
    this.halfOpenInFlight = false;
  }

  onFailure() {
    this.halfOpenInFlight = false;
    this.consecutiveFailures += 1;
    if (this.state === "HALF_OPEN" || this.consecutiveFailures >= this.failureThreshold) {
      if (this.state !== "OPEN") {
        logger.warn("Circuit breaker tripped open.", {
          dependency: this.name,
          consecutiveFailures: this.consecutiveFailures,
        });
      }
      this.state = "OPEN";
      this.openedAt = Date.now();
    }
  }

  snapshot() {
    return {
      name: this.name,
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      openedAt: this.openedAt || null,
    };
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeJitterDelay(attempt, baseDelayMs = 150, maxDelayMs = 2000) {
  const exp = Math.min(maxDelayMs, baseDelayMs * (2 ** attempt));
  return Math.floor(Math.random() * exp);
}

async function withRetry(fn, {
  maxRetries = 2,
  baseDelayMs = 150,
  maxDelayMs = 2000,
  budget = null,
  shouldRetry = () => true,
} = {}) {
  let attempt = 0;
  while (true) {
    if (budget) budget.recordAttempt();
    try {
      return await fn(attempt);
    } catch (error) {
      if (attempt >= maxRetries || !shouldRetry(error) || (budget && !budget.canRetry())) {
        throw error;
      }
      if (budget) budget.recordRetry();
      const delayMs = computeJitterDelay(attempt, baseDelayMs, maxDelayMs);
      attempt += 1;
      await sleep(delayMs);
    }
  }
}

async function fetchWithResilience(url, init = {}, {
  timeoutMs = 8000,
  breaker = null,
  budget = null,
  maxRetries = 2,
} = {}) {
  if (breaker && !breaker.allowRequest()) {
    throw new HttpError(503, "dependency_circuit_open", "Authentication service temporarily unavailable.");
  }

  const method = String(init.method || "GET").toUpperCase();
  const isIdempotent = method === "GET" || method === "HEAD";

  try {
    const response = await withRetry(
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        if (init.signal) {
          if (init.signal.aborted) controller.abort();
          else init.signal.addEventListener("abort", () => controller.abort(), { once: true });
        }
        try {
          const res = await fetch(url, { ...init, signal: controller.signal });
          if (res.status >= 500 && isIdempotent) {
            const transientErr = new Error(`Upstream ${res.status}`);
            transientErr.status = res.status;
            throw transientErr;
          }
          return res;
        } finally {
          clearTimeout(timer);
        }
      },
      {
        maxRetries: isIdempotent ? maxRetries : 0,
        budget,
        shouldRetry: (err) => err?.name === "AbortError" || err?.status >= 500 || err?.name === "TypeError",
      }
    );
    if (breaker) breaker.onSuccess();
    return response;
  } catch (error) {
    if (breaker) breaker.onFailure();
    throw error;
  }
}

function createLoadSheddingMiddleware({
  maxInFlight = Number(process.env.MAX_IN_FLIGHT_REQUESTS ?? 250),
  maxEventLoopLagMs = Number(process.env.MAX_EVENT_LOOP_LAG_MS ?? 500),
  isShuttingDown = () => false,
} = {}) {
  if (!Number.isInteger(maxInFlight) || maxInFlight < 1) {
    throw new Error("MAX_IN_FLIGHT_REQUESTS must be a positive integer.");
  }
  if (!Number.isFinite(maxEventLoopLagMs) || maxEventLoopLagMs < 10) {
    throw new Error("MAX_EVENT_LOOP_LAG_MS must be a finite number >= 10.");
  }
  let inFlight = 0;
  let currentLagMs = 0;
  let consecutiveHighLag = 0;
  let lastTick = Date.now();

  const lagTimer = setInterval(() => {
    const now = Date.now();
    const expected = 500;
    const sampleLag = Math.max(0, now - lastTick - expected);
    currentLagMs = Math.round(currentLagMs * 0.6 + sampleLag * 0.4);
    consecutiveHighLag = currentLagMs > maxEventLoopLagMs ? consecutiveHighLag + 1 : 0;
    lastTick = now;
  }, 500);
  if (typeof lagTimer.unref === "function") {
    lagTimer.unref();
  }

  return function loadShedder(req, res, next) {
    // Allow health/readiness probes to report exact status even under saturation
    if (req.path === "/api/live" || req.path === "/api/ready" || req.path === "/api/health") {
      return next();
    }

    if (isShuttingDown()) {
      res.set("Retry-After", "5");
      return res.status(503).json({
        error: { code: "server_draining", message: "Server is shutting down cleanly. Please retry shortly." },
      });
    }

    if (inFlight >= maxInFlight || consecutiveHighLag >= 2) {
      res.set("Retry-After", "2");
      logger.warn("Load shedding active; rejecting request.", {
        inFlight,
        maxInFlight,
        currentLagMs,
        consecutiveHighLag,
        path: req.path,
      });
      return res.status(503).json({
        error: { code: "service_overloaded", message: "Service is temporarily busy. Please retry shortly." },
      });
    }

    inFlight += 1;
    let decremented = false;
    const done = () => {
      if (decremented) return;
      decremented = true;
      inFlight = Math.max(0, inFlight - 1);
    };
    res.once("finish", done);
    res.once("close", done);
    return next();
  };

}

function getResilienceMetrics() {
  return {
    retryRatioCap: 0.1,
  };
}

module.exports = {
  CircuitBreaker,
  RetryBudget,
  computeJitterDelay,
  createLoadSheddingMiddleware,
  fetchWithResilience,
  withRetry,
};
