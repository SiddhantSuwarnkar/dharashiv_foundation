const crypto = require("node:crypto");
const { logger, runWithRequestContext } = require("../lib/logger");

function sanitizeHeaderValue(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(trimmed)) return null;
  return trimmed;
}

function requestContextMiddleware(req, res, next) {
  const requestId = sanitizeHeaderValue(req.get("x-request-id")) || crypto.randomUUID();
  const traceparent = sanitizeHeaderValue(req.get("traceparent"));

  req.requestId = requestId;
  res.set("X-Request-ID", requestId);
  if (traceparent) {
    res.set("traceparent", traceparent);
  }

  const startedAt = process.hrtime.bigint();
  const isTestRun = Boolean(process.env.NODE_TEST_CONTEXT);

  runWithRequestContext({ requestId, traceparent }, () => {
    res.on("finish", () => {
      if (isTestRun) return;
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
      logger[level]("HTTP request completed", {
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: Number(durationMs.toFixed(2)),
      });
    });
    next();
  });
}

module.exports = requestContextMiddleware;
