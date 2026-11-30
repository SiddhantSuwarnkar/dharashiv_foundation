const cors = require("cors");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { testDatabaseConnection } = require("./config/db");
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
const { pool } = require("./config/db");
const { authenticateUser, requireActiveAccount } = require("./middleware/auth");
const handleError = require("./middleware/error-handler");

const app = express();
app.locals.databasePool = pool;
const port = Number(process.env.PORT || 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}
const configuredOrigins = process.env.CORS_ORIGINS ||
  (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000");
const allowedOrigins = new Set(
  configuredOrigins.split(",").map((origin) => origin.trim()).filter(Boolean)
);

if (allowedOrigins.size === 0) {
  throw new Error("Configure CORS_ORIGINS with the trusted frontend origin(s).");
}

app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);
app.use(helmet({
  strictTransportSecurity: process.env.NODE_ENV === "production"
    ? { maxAge: 31536000 }
    : false,
}));
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Authorization", "Content-Type"],
  maxAge: 86400,
}));
app.use(express.json({ limit: "1mb" }));

function createRateLimiter(limit, windowMs) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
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

const apiRateLimit = createRateLimiter(configuredLimit("API_RATE_LIMIT", 300), 15 * 60 * 1000);
const authRateLimit = createRateLimiter(configuredLimit("AUTH_RATE_LIMIT", 60), 15 * 60 * 1000);
const mutationRateLimit = createRateLimiter(configuredLimit("MUTATION_RATE_LIMIT", 120), 15 * 60 * 1000);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", message: "Backend is running" });
});

app.use("/api", apiRateLimit, (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use("/api", (req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return mutationRateLimit(req, res, next);
  }
  return next();
});
app.use("/api/auth", authRateLimit, authRoutes);
app.use("/api", authenticateUser, requireActiveAccount);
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
    console.error("PostgreSQL startup check failed.", { code: error.code || "unknown" });
    try { await pool.end(); }
    catch (poolError) {
      console.error("PostgreSQL pool shutdown failed after startup error.", { code: poolError.code || "unknown" });
    }
    throw new Error("Backend startup aborted because PostgreSQL is unavailable.");
  }

  const server = app.listen(port);
  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
  } catch (error) {
    try { await pool.end(); }
    catch (poolError) {
      console.error("PostgreSQL pool shutdown failed after HTTP startup error.", { code: poolError.code || "unknown" });
    }
    throw error;
  }
  console.log(`Backend listening on port ${port}`);

  let stopping = false;
  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`Received ${signal}; shutting down gracefully.`);
    server.close(async (error) => {
      if (error) {
        console.error("HTTP server shutdown failed.", { code: error.code || "unknown" });
        process.exitCode = 1;
      }
      try {
        await pool.end();
      } catch (poolError) {
        console.error("PostgreSQL pool shutdown failed.", { code: poolError.code || "unknown" });
        process.exitCode = 1;
      }
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  return server;
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Backend startup failed.", { code: error.code || "unknown" });
    process.exitCode = 1;
  });
}

module.exports = { app, start };
