const path = require("node:path");
const fs = require("node:fs");
const { Pool } = require("pg");

require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const dbPort = Number(process.env.DB_PORT || 5432);
if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
  throw new Error("DB_PORT must be a valid TCP port.");
}
const poolMax = Number(process.env.DB_POOL_MAX || 10);
if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 100) {
  throw new Error("DB_POOL_MAX must be an integer between 1 and 100.");
}

const sslEnabled = process.env.DB_SSL === "true";
const sslCaPath = process.env.DB_SSL_CA_PATH;
const ssl = sslEnabled
  ? {
      rejectUnauthorized: true,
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
  application_name: "dharashiv-foundation-api",
});

pool.on("error", (error) => {
  console.error("Idle PostgreSQL client error.", { code: error.code || "unknown" });
});

async function testDatabaseConnection() {
  await pool.query("SELECT 1");
}

module.exports = { pool, testDatabaseConnection };
