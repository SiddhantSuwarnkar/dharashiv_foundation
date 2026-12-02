const express = require("express");
const { authenticateUser } = require("../middleware/auth");
const { pool } = require("../config/db");
const { updateUserPassword, verifyUserPassword } = require("../config/supabase");
const { logger } = require("../lib/logger");
const {
  RegistrationValidationError,
  completeRegistration,
  getApplicationAccount,
} = require("../services/registration");

function createAuthRouter({
  databasePool = pool,
  authenticate = authenticateUser,
  verifyPassword = verifyUserPassword,
  updatePassword = updateUserPassword,
} = {}) {
  const router = express.Router();

  router.get("/business-categories", async (_req, res) => {
    try {
      const { rows } = await databasePool.query(
        "SELECT id, name FROM business_categories ORDER BY name"
      );
      return res.json({ data: rows });
    } catch (error) {
      logger.error("Business category lookup failed.", { code: error?.code || "unknown" });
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
        id: applicationUser?.id ?? null,
        email: req.user.email,
        userId: applicationUser?.id ?? null,
        role: applicationUser?.role ?? null,
        status: applicationUser?.status ?? null,
        applicationUser,
        profile: applicationAccount?.profile ?? null,
        profileCompletionRequired: !applicationAccount?.profile,
      });
    } catch (error) {
      logger.error("Application account lookup failed.", { code: error?.code || "unknown" });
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

  router.post("/verify-password", authenticate, async (req, res) => {
    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    if (!currentPassword || currentPassword.length > 256) {
      return res.status(400).json({
        error: { code: "invalid_current_password", message: "Current password is required." },
      });
    }
    if (!req.user?.email) {
      return res.status(400).json({
        error: { code: "email_required", message: "Account email is unavailable for password verification." },
      });
    }

    try {
      const matched = await verifyPassword(req.user.email, req.user.id, currentPassword);
      if (!matched) {
        return res.status(400).json({
          error: { code: "invalid_current_password", message: "Current password is incorrect." },
        });
      }
      return res.json({ verified: true });
    } catch (error) {
      logger.error("Current password verification failed.", {
        code: error?.code || "unknown",
        name: error?.name || "Error",
      });
      return res.status(503).json({
        error: {
          code: "password_verification_unavailable",
          message: "Unable to verify current password right now. Please try again.",
        },
      });
    }
  });

  router.post("/change-password", authenticate, async (req, res) => {
    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!currentPassword || currentPassword.length > 256) {
      return res.status(400).json({
        error: { code: "invalid_current_password", message: "Current password is required." },
      });
    }
    if (newPassword.length < 8 || newPassword.length > 256) {
      return res.status(400).json({
        error: { code: "weak_password", message: "Choose a new password with at least 8 characters." },
      });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({
        error: { code: "same_password", message: "New password must be different from your current password." },
      });
    }
    if (!req.user?.email) {
      return res.status(400).json({
        error: { code: "email_required", message: "Account email is unavailable for password update." },
      });
    }

    try {
      const matched = await verifyPassword(req.user.email, req.user.id, currentPassword);
      if (!matched) {
        return res.status(400).json({
          error: { code: "invalid_current_password", message: "Current password is incorrect." },
        });
      }

      const authHeader = req.get("authorization") || "";
      const tokenMatch = /^Bearer\s+(\S+)$/i.exec(authHeader);
      if (!tokenMatch) {
        return res.status(401).json({
          error: { code: "missing_token", message: "A valid Bearer token is required." },
        });
      }

      await updatePassword(tokenMatch[1], newPassword);

      // Best-effort immutable audit log if local user & 006 audit table exist
      try {
        await databasePool.query(
          `INSERT INTO admin_audit_logs (actor_user_id, action, target_type, target_id, metadata)
           SELECT id, 'PASSWORD_CHANGED', 'USER', id::text, '{"source":"settings"}'::jsonb
             FROM users
            WHERE supabase_uid = $1`,
          [req.user.id]
        );
      } catch {
        // Ignore if 006 audit table is not yet created
      }

      return res.json({ updated: true, message: "Your password has been updated." });
    } catch (error) {
      if (error?.statusCode >= 400 && error?.statusCode < 500) {
        return res.status(400).json({
          error: {
            code: error.code || "password_update_failed",
            message: error.message || "Unable to update password.",
          },
        });
      }
      logger.error("Password change failed.", {
        code: error?.code || "unknown",
        name: error?.name || "Error",
      });
      return res.status(503).json({
        error: {
          code: "password_update_unavailable",
          message: "Unable to update your password right now. Please try again.",
        },
      });
    }
  });

  return router;
}

module.exports = createAuthRouter();
module.exports.createAuthRouter = createAuthRouter;
