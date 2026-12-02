const path = require("node:path");
const fs = require("node:fs");
const { Pool } = require("pg");
const { logger } = require("../lib/logger");

if (process.env.NODE_ENV !== "production") {
  require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
}

const dbPort = Number(process.env.DB_PORT || 5432);
if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
  throw new Error("DB_PORT must be a valid TCP port.");
}
const poolMax = Number(process.env.DB_POOL_MAX || 10);
if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 100) {
  throw new Error("DB_POOL_MAX must be an integer between 1 and 100.");
}
const statementTimeoutMs = Number(process.env.DB_STATEMENT_TIMEOUT_MS || 15000);
if (!Number.isInteger(statementTimeoutMs) || statementTimeoutMs < 500 || statementTimeoutMs > 120000) {
  throw new Error("DB_STATEMENT_TIMEOUT_MS must be an integer between 500 and 120000.");
}

const sslEnabled = process.env.DB_SSL === "true";
const sslCaPath = process.env.DB_SSL_CA_PATH;

const ssl = sslEnabled
  ? {
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
      ...(sslCaPath ? { ca: fs.readFileSync(path.resolve(sslCaPath), "utf8") } : {}),
    }
  : undefined;

const pool = new Pool({
  host: process.env.DB_HOST,
  port: dbPort,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl,
  max: poolMax,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  query_timeout: statementTimeoutMs,
  statement_timeout: statementTimeoutMs,
  idle_in_transaction_session_timeout: 15000,
  application_name: "dharashiv-foundation-api",
});

pool.on("error", (error) => {
  logger.error("Idle PostgreSQL client error.", { code: error.code || "unknown" });
});

function validateDatabaseConfig() {
  const missing = ["DB_HOST", "DB_NAME", "DB_USER"].filter((key) => !process.env[key]);
  if (process.env.NODE_ENV === "production" && !process.env.DB_PASSWORD) {
    missing.push("DB_PASSWORD");
  }
  if (missing.length > 0) {
    throw new Error(`Missing required database configuration: ${missing.join(", ")}.`);
  }
}

async function testDatabaseConnection() {
  validateDatabaseConfig();
  await pool.query("SELECT 1");
}

function getPoolMetrics() {
  return {
    max: poolMax,
    totalCount: pool.totalCount ?? 0,
    idleCount: pool.idleCount ?? 0,
    waitingCount: pool.waitingCount ?? 0,
  };
}

module.exports = { getPoolMetrics, pool, testDatabaseConnection, validateDatabaseConfig };
