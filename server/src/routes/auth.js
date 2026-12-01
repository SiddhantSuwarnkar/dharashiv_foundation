const express = require("express");
const { authenticateUser } = require("../middleware/auth");
const { pool } = require("../config/db");
const { logger } = require("../lib/logger");
const {
  RegistrationValidationError,
  completeRegistration,
  getApplicationAccount,
} = require("../services/registration");

function createAuthRouter({ databasePool = pool, authenticate = authenticateUser } = {}) {
  const router = express.Router();

  router.get("/business-categories", async (_req, res) => {
    try {
      const { rows } = await databasePool.query(
        "SELECT id, name FROM business_categories ORDER BY name"
      );
      return res.json({ data: rows });
    } catch {
      console.error("Business category lookup failed.");
      return res.status(503).json({
        error: {
          code: "category_lookup_unavailable",
          message: "Business categories are temporarily unavailable.",
        },
      });
    }
  });

  router.get("/me", authenticate, async (req, res) => {
    try {
      const applicationAccount = await getApplicationAccount(databasePool, req.user.id);
      const applicationUser = applicationAccount?.user ?? null;
      return res.json({
        id: req.user.id,
        supabaseUserId: req.user.id,
        email: req.user.email,
        userId: applicationUser?.id ?? null,
        role: applicationUser?.role ?? null,
        status: applicationUser?.status ?? null,
        applicationUser,
        profile: applicationAccount?.profile ?? null,
        profileCompletionRequired: !applicationAccount?.profile,
      });
    } catch {
      console.error("Application account lookup failed.");
      return res.status(503).json({
        error: {
          code: "account_lookup_unavailable",
          message: "Unable to load your application account.",
        },
      });
    }
  });

  router.post("/complete-registration", authenticate, async (req, res) => {
    if (!req.user.emailConfirmedAt) {
      return res.status(403).json({
        error: {
          code: "email_not_confirmed",
          message: "Verify your email address before completing community registration.",
        },
      });
    }

    try {
      const result = await completeRegistration({
        pool: databasePool,
        user: req.user,
        input: req.body,
      });
      return res.status(200).json(result);
    } catch (error) {
      if (error instanceof RegistrationValidationError) {
        return res.status(400).json({
          error: { code: "invalid_registration", message: error.message },
        });
      }

      logger.error("Community registration transaction failed.", {
        code: error?.code || "unknown",
        name: error?.name || "Error",
      });
      return res.status(500).json({
        error: {
          code: "registration_failed",
          message: "Unable to complete registration. Please try again.",
        },
      });
    }
  });

  return router;
}

module.exports = createAuthRouter();
module.exports.createAuthRouter = createAuthRouter;
