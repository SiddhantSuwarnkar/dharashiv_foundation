const net = require("node:net");
const compression = require("compression");
const cors = require("cors");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = rateLimit;
const { getPoolMetrics, pool, testDatabaseConnection } = require("./config/db");
const { supabaseBreaker } = require("./config/supabase");
const { logger } = require("./lib/logger");
const { createLoadSheddingMiddleware } = require("./lib/resilience");
const authRoutes = require("./routes/auth");
const profileRoutes = require("./routes/profile");
const fileRoutes = require("./routes/files");
const jobRoutes = require("./routes/jobs");
const eventRoutes = require("./routes/events");
const announcementRoutes = require("./routes/announcements");
const notificationRoutes = require("./routes/notifications");
const adminRoutes = require("./routes/admin");
const connectionRoutes = require("./routes/connections");
const memberRoutes = require("./routes/members");
const { authenticateUser, requireActiveAccount } = require("./middleware/auth");
const handleError = require("./middleware/error-handler");
const { createIdempotencyMiddleware } = require("./middleware/idempotency");
const requestContextMiddleware = require("./middleware/request-context");

const app = express();
const trustProxyRaw = process.env.TRUST_PROXY;
const trustProxyHops = trustProxyRaw === undefined ? 1 : Number(trustProxyRaw);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 10) {
  throw new Error("TRUST_PROXY must be an integer between 0 and 10.");
}
app.set("trust proxy", trustProxyHops);
app.locals.databasePool = pool;

let isShuttingDown = false;

const port = Number(process.env.PORT || 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}
const configuredOrigins = process.env.CORS_ORIGINS ||
  (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000");
const allowedOrigins = new Set(
  configuredOrigins
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => {
      if (origin === "*" || origin.includes("*")) {
        throw new Error("CORS_ORIGINS must not contain wildcard origins.");
      }
      try {
        return new URL(origin).origin;
      } catch {
        throw new Error(`CORS_ORIGINS contains invalid URL: ${origin}`);
      }
    })
);

if (allowedOrigins.size === 0) {
  throw new Error("Configure CORS_ORIGINS with the trusted frontend origin(s).");
}

app.use(requestContextMiddleware);
app.use(compression({ threshold: 1024 }));
app.use(createLoadSheddingMiddleware({ isShuttingDown: () => isShuttingDown }));
app.use(helmet({
  strictTransportSecurity: process.env.NODE_ENV === "production"
    ? { maxAge: 31536000, includeSubDomains: true }
    : false,
}));
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Authorization", "Content-Type", "X-Request-ID", "traceparent", "Idempotency-Key"],
  exposedHeaders: ["X-Request-ID", "traceparent", "Idempotency-Replayed"],
  maxAge: 86400,
}));
app.use(express.json({ limit: "1mb" }));

function resolveClientIp(req) {
  const cfIp = req.get("cf-connecting-ip") || req.get("true-client-ip");
  if (trustProxyHops > 0 && cfIp && net.isIP(cfIp.trim())) {
    return cfIp.trim();
  }
  return req.ip || req.socket?.remoteAddress || "127.0.0.1";
}

function resolveIpRateLimitKey(req) {
  return `ip:${ipKeyGenerator(resolveClientIp(req))}`;
}

function resolveUserRateLimitKey(req) {
  if (req.user?.localUserId) return `user:${req.user.localUserId}`;
  if (req.user?.id) return `sb:${req.user.id}`;
  return resolveIpRateLimitKey(req);
}

function createRateLimiter(limit, windowMs, keyGenerator = resolveIpRateLimitKey) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator,
    validate: { keyGeneratorIpFallback: false },
    handler(_req, res) {
      res.status(429).json({
        error: {
          code: "rate_limited",
          message: "Too many requests. Please try again later.",
        },
      });
    },
  });
}

function configuredLimit(name, fallback) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

const apiIpRateLimit = createRateLimiter(configuredLimit("API_RATE_LIMIT", 600), 15 * 60 * 1000, resolveIpRateLimitKey);
const apiUserRateLimit = createRateLimiter(configuredLimit("USER_RATE_LIMIT", 400), 15 * 60 * 1000, resolveUserRateLimitKey);
const authRateLimit = createRateLimiter(configuredLimit("AUTH_RATE_LIMIT", 60), 15 * 60 * 1000, resolveIpRateLimitKey);
const passwordCheckRateLimit = createRateLimiter(configuredLimit("AUTH_PASSWORD_RATE_LIMIT", 10), 15 * 60 * 1000, resolveIpRateLimitKey);
const mutationRateLimit = createRateLimiter(configuredLimit("MUTATION_RATE_LIMIT", 120), 15 * 60 * 1000, resolveIpRateLimitKey);
const idempotency = createIdempotencyMiddleware();

app.get("/api/live", (_req, res) => {
  res.json({ status: "live", uptimeSeconds: Math.floor(process.uptime()) });
});

app.get("/api/ready", async (_req, res) => {
  if (isShuttingDown) {
    return res.status(503).json({ status: "draining", database: "closing" });
  }
  try {
    await testDatabaseConnection();
    return res.json({
      status: "ready",
      database: "connected",
      pool: getPoolMetrics(),
      dependencies: { supabase: supabaseBreaker.snapshot() },
    });
  } catch (error) {
    logger.warn("Readiness probe failed.", { code: error?.code || "unknown" });
    return res.status(503).json({ status: "unavailable", database: "disconnected" });
  }
});

app.get("/api/health", (_req, res) => {
  if (isShuttingDown) {
    return res.status(503).json({ status: "draining", message: "Backend is shutting down" });
  }
  return res.json({ status: "ok", message: "Backend is running" });
});

app.use("/api", apiIpRateLimit, (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use("/api", (req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return mutationRateLimit(req, res, next);
  }
  return next();
});
app.use("/api/auth/verify-password", passwordCheckRateLimit);
app.use("/api/auth/change-password", passwordCheckRateLimit);
app.use("/api/auth", (req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return authRateLimit(req, res, next);
  }
  return next();
}, idempotency, authRoutes);
app.use("/api", authenticateUser, requireActiveAccount, apiUserRateLimit, idempotency);
app.use("/api/profile", profileRoutes);
app.use("/api/files", fileRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/connections", connectionRoutes);
app.use("/api/members", memberRoutes);
app.use("/api", (_req, res) => {
  res.status(404).json({
    error: { code: "not_found", message: "API endpoint not found." },
  });
});
app.use(handleError);

async function start() {
  try {
    await testDatabaseConnection();
  } catch (error) {
    logger.error("PostgreSQL startup check failed.", { code: error.code || "unknown" });
    try { await pool.end(); }
    catch (poolError) {
      logger.error("PostgreSQL pool shutdown failed after startup error.", { code: poolError.code || "unknown" });
    }
    throw new Error("Backend startup aborted because PostgreSQL is unavailable.");
  }

  const bindHost = process.env.HOST ? process.env.HOST.trim() : undefined;
  const server = bindHost ? app.listen(port, bindHost) : app.listen(port);
  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
  } catch (error) {
    try { await pool.end(); }
    catch (poolError) {
      logger.error("PostgreSQL pool shutdown failed after HTTP startup error.", { code: poolError.code || "unknown" });
    }
    throw error;
  }
  logger.info("Backend listening cleanly.", { port });

  const shutdown = (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info("Received shutdown signal; draining HTTP traffic cleanly.", { signal });

    const forceTimer = setTimeout(() => {
      logger.error("Graceful shutdown timeout exceeded; closing remaining connections.");
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      process.exitCode = 1;
    }, 10000);
    if (typeof forceTimer.unref === "function") forceTimer.unref();

    server.close(async (error) => {
      clearTimeout(forceTimer);
      if (error) {
        logger.error("HTTP server shutdown failed.", { code: error.code || "unknown" });
        process.exitCode = 1;
      }
      try {
        await pool.end();
        logger.info("PostgreSQL pool closed cleanly.");
      } catch (poolError) {
        logger.error("PostgreSQL pool shutdown failed.", { code: poolError.code || "unknown" });
        process.exitCode = 1;
      }
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection.", {
      name: reason instanceof Error ? reason.name : typeof reason,
      message: reason instanceof Error ? reason.message : String(reason),
    });
  });
  process.on("uncaughtException", (error) => {
    logger.error("Uncaught exception.", {
      name: error?.name || "Error",
      message: error?.message || "unknown",
    });
    shutdown("UNCAUGHT_EXCEPTION");
  });
  return server;
}

if (require.main === module) {
  start().catch((error) => {
    logger.error("Backend startup failed.", { code: error.code || "unknown" });
    process.exitCode = 1;
  });
}

module.exports = { app, start };
