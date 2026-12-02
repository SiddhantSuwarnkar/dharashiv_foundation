const { pool } = require("../config/db");
const supabase = require("../config/supabase");
const { logger } = require("../lib/logger");

const supportedRoles = new Set(["SYSTEM_ADMIN", "GENERAL_MEMBER"]);

function createAuthenticateUser(supabaseClient = supabase) {
  return async function authenticateUser(req, res, next) {
    const authorization = req.get("authorization") || "";
    const match = /^Bearer\s+(\S+)$/i.exec(authorization);

    if (!match) {
      return res.status(401).json({
        error: { code: "missing_token", message: "A valid Bearer token is required." },
      });
    }

    let data;
    let error;
    try {
      ({ data, error } = await supabaseClient.auth.getUser(match[1]));
    } catch {
      return res.status(503).json({
        error: { code: "authentication_unavailable", message: "Authentication service unavailable." },
      });
    }

    if (error || !data.user) {
      return res.status(401).json({
        error: { code: "invalid_token", message: "Invalid or expired access token." },
      });
    }

    req.user = {
      id: data.user.id,
      email: data.user.email ?? null,
      emailConfirmedAt: data.user.email_confirmed_at ?? null,
    };

    return next();
  };
}

const authenticateUser = createAuthenticateUser();

function createAuthorizationMiddleware(databasePool = pool) {
  async function loadActiveAccount(req, res) {
    if (!req.user?.id) {
      res.status(401).json({
        error: { code: "authentication_required", message: "Authentication is required." },
      });
      return null;
    }

    let rows;
    try {
      ({ rows } = await databasePool.query(
        `SELECT id, role, status
           FROM users
          WHERE supabase_uid = $1`,
        [req.user.id]
      ));
    } catch (error) {
      logger.error("Application authorization lookup failed.", { code: error?.code || "unknown" });
      res.status(503).json({
        error: { code: "authorization_unavailable", message: "Unable to verify application permissions." },
      });
      return null;
    }

    const account = rows[0];
    if (!account || !supportedRoles.has(account.role)) {
      res.status(403).json({
        error: { code: "application_account_required", message: "An application account is required." },
      });
      return null;
    }

    if (account.status !== "ACTIVE") {
      res.status(403).json({
        error: { code: "account_inactive", message: "Your application account is not active." },
      });
      return null;
    }

    req.user.localUserId = account.id;
    req.user.role = account.role;
    req.user.status = account.status;
    return account;
  }

  async function requireActiveAccount(req, res, next) {
    const account = await loadActiveAccount(req, res);
    if (!account) return;
    return next();
  }

  function authorizeRoles(...allowedRoles) {
    if (
      allowedRoles.length === 0 ||
      allowedRoles.some((role) => !supportedRoles.has(role))
    ) {
      throw new Error("Authorization middleware requires supported application roles.");
    }

    return async function authorizeUserRole(req, res, next) {
      const account = await loadActiveAccount(req, res);
      if (!account) return;
      if (!allowedRoles.includes(account.role)) {
        return res.status(403).json({
          error: { code: "insufficient_permissions", message: "Insufficient permissions." },
        });
      }
      return next();
    };
  };

  return { authorizeRoles, requireActiveAccount };
}

const { authorizeRoles, requireActiveAccount } = createAuthorizationMiddleware();

module.exports = {
  authenticateUser,
  authorizeRoles,
  createAuthenticateUser,
  createAuthorizationMiddleware,
  requireActiveAccount,
};
