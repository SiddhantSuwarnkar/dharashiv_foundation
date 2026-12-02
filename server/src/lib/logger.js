const { AsyncLocalStorage } = require("node:async_hooks");

const requestStorage = new AsyncLocalStorage();

const SENSITIVE_KEY_PATTERN =
  /password|passwd|token|secret|authorization|cookie|email|phone|mobile|dob|date_of_birth|biography|resume|cover_letter|address|notes|full_name|fullName|village|taluka|district|current_city|apikey/i;

function redactString(value) {
  if (typeof value !== "string") return value;
  return value
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, "[REDACTED_JWT]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/(?<![A-Za-z0-9-])(?:\+?\d[\d\s-]{8,}\d)(?![A-Za-z0-9-])/g, "[REDACTED_PHONE]");
}

function redactSensitive(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value !== "object") return value;
  if (depth >= 4) return "[TRUNCATED]";
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactSensitive(item, depth + 1));
  }

  const sanitized = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = "[REDACTED]";
    } else {
      sanitized[key] = redactSensitive(entry, depth + 1);
    }
  }
  return sanitized;
}

function getRequestContext() {
  return requestStorage.getStore() || null;
}

function runWithRequestContext(context, fn) {
  return requestStorage.run(context, fn);
}

function emitLog(level, message, meta = {}) {
  const ctx = getRequestContext();
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    service: "dharashiv-foundation-api",
    environment: process.env.NODE_ENV || "development",
    ...(ctx?.requestId ? { requestId: ctx.requestId } : {}),
    ...(ctx?.traceparent ? { traceparent: ctx.traceparent } : {}),
    message: redactString(String(message || "")),
    ...redactSensitive(meta),
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

const logger = {
  info(message, meta) {
    emitLog("info", message, meta);
  },
  warn(message, meta) {
    emitLog("warn", message, meta);
  },
  error(message, meta) {
    emitLog("error", message, meta);
  },
};

module.exports = {
  getRequestContext,
  logger,
  redactSensitive,
  runWithRequestContext,
};
