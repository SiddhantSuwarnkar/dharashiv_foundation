const { logger } = require("../lib/logger");
const { computeProfileCompletion } = require("./profile");

const registrationCategories = new Set([
  "business",
  "student",
  "professional",
  "government",
  "freelancer",
  "other",
]);
const genders = new Set(["Male", "Female", "Other", "Prefer not to say"]);

class RegistrationValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "RegistrationValidationError";
    this.statusCode = 400;
  }
}

function requiredText(value, field, maxLength) {
  if (typeof value !== "string") {
    throw new RegistrationValidationError(`${field} is required.`);
  }

  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new RegistrationValidationError(
      `${field} must be between 1 and ${maxLength} characters.`
    );
  }

  return normalized;
}

function optionalText(value, field, maxLength) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new RegistrationValidationError(
      `${field} must not exceed ${maxLength} characters.`
    );
  }
  return value.trim() || null;
}

function validateProfile(input, email) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new RegistrationValidationError("Registration information is required.");
  }

  const profile = {
    registrationCategory: requiredText(input.registrationCategory, "Registration category", 50),
    fullName: requiredText(input.fullName, "Full name", 150),
    village: requiredText(input.village, "Village", 150),
    taluka: requiredText(input.taluka, "Taluka", 150),
    district: requiredText(input.district, "District", 150),
    currentCity: requiredText(input.currentCity, "Current city", 150),
    dateOfBirth: requiredText(input.dateOfBirth, "Date of birth", 10),
    gender: requiredText(input.gender, "Gender", 30),
    whatsappMobile: requiredText(input.whatsappMobile, "WhatsApp mobile", 20),
    callingMobile: requiredText(input.callingMobile, "Calling mobile", 20),
    businessCategory: optionalText(input.businessCategory, "Business category", 150),
    businessType: optionalText(input.businessType, "Business type", 150),
    termsAccepted: input.termsAccepted === true,
    consentVersion: optionalText(input.consentVersion, "Consent version", 32) || (input.termsAccepted === true ? "2026-12" : null),
  };

  if (!registrationCategories.has(profile.registrationCategory)) {
    throw new RegistrationValidationError("Select a valid registration category.");
  }
  if (!genders.has(profile.gender)) {
    throw new RegistrationValidationError("Select a valid gender.");
  }
  if (!profile.termsAccepted) {
    throw new RegistrationValidationError("You must accept the Terms of Service and Privacy Policy.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(profile.dateOfBirth)) {
    throw new RegistrationValidationError("Enter a valid date of birth.");
  }

  const birthDate = new Date(`${profile.dateOfBirth}T00:00:00.000Z`);
  if (
    Number.isNaN(birthDate.getTime()) ||
    birthDate.toISOString().slice(0, 10) !== profile.dateOfBirth ||
    birthDate > new Date()
  ) {
    throw new RegistrationValidationError("Enter a valid date of birth.");
  }

  for (const [label, number] of [
    ["WhatsApp mobile", profile.whatsappMobile],
    ["Calling mobile", profile.callingMobile],
  ]) {
    if (!/^\+?[0-9\s()-]{7,20}$/.test(number)) {
      throw new RegistrationValidationError(`${label} is invalid.`);
    }
  }

  if (!email || typeof email !== "string" || email.length > 255) {
    throw new RegistrationValidationError("The verified account must have an email address.");
  }

  if (profile.registrationCategory === "business" && !profile.businessCategory) {
    throw new RegistrationValidationError("Business category is required.");
  }
  return profile;
}

async function findExistingProfile(client, userId) {
  const { rows } = await client.query(
    `SELECT id, registration_category, full_name, village, taluka, district,
            current_city, TO_CHAR(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
            gender, whatsapp_mobile, calling_mobile,
            email, profile_completion_percent, created_at, updated_at
       FROM profiles
      WHERE id = $1`,
    [userId]
  );
  return rows[0] ?? null;
}

async function completeRegistration({ pool, user, input }) {
  const profile = validateProfile(input, user.email);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const inserted = await client.query(
      `INSERT INTO users (supabase_uid, role, status)
       VALUES ($1, 'GENERAL_MEMBER', 'ACTIVE')
       ON CONFLICT (supabase_uid) DO NOTHING
       RETURNING id, supabase_uid, role, status`,
      [user.id]
    );

    let applicationUser = inserted.rows[0];
    if (!applicationUser) {
      const { rows } = await client.query(
        `SELECT id, supabase_uid, role, status
           FROM users
          WHERE supabase_uid = $1
          FOR UPDATE`,
        [user.id]
      );
      applicationUser = rows[0];
    }

    if (!applicationUser) {
      throw new Error("Unable to load the application account.");
    }

    let savedProfile = await findExistingProfile(client, applicationUser.id);
    if (!savedProfile) {
      let businessCategoryId = null;
      if (profile.registrationCategory === "business") {
        const { rows } = await client.query(
          "SELECT id FROM business_categories WHERE name = $1",
          [profile.businessCategory]
        );
        businessCategoryId = rows[0]?.id;
        if (!businessCategoryId) {
          throw new RegistrationValidationError("Select a current business category.");
        }
      }

      const initialCompletion = computeProfileCompletion({
        ...profile,
        business_profile: businessCategoryId
          ? { business_type: profile.businessType }
          : null,
      });

      const baseParams = [
        applicationUser.id,
        profile.registrationCategory,
        profile.fullName,
        profile.village,
        profile.taluka,
        profile.district,
        profile.currentCity,
        profile.dateOfBirth,
        profile.gender,
        profile.whatsappMobile,
        profile.callingMobile,
        user.email,
        initialCompletion,
      ];

      await client.query("SAVEPOINT before_profile_insert");
      try {
        const { rows } = await client.query(
          `INSERT INTO profiles (
             id, registration_category, full_name, village, taluka, district,
             current_city, date_of_birth, gender, whatsapp_mobile, calling_mobile,
             email, profile_completion_percent, terms_accepted_at, privacy_accepted_at, consent_version
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14, $15)
           RETURNING id, registration_category, full_name, village, taluka, district,
                     current_city, TO_CHAR(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
                     gender, whatsapp_mobile, calling_mobile,
                     email, profile_completion_percent, terms_accepted_at, privacy_accepted_at, consent_version,
                     created_at, updated_at`,
          [
            ...baseParams,
            profile.termsAccepted ? new Date().toISOString() : null,
            profile.consentVersion,
          ]
        );
        savedProfile = rows[0];
        await client.query("RELEASE SAVEPOINT before_profile_insert");
      } catch (insertError) {
        if (insertError?.code !== "42703") {
          throw insertError;
        }
        await client.query("ROLLBACK TO SAVEPOINT before_profile_insert");
        const { rows } = await client.query(
          `INSERT INTO profiles (
             id, registration_category, full_name, village, taluka, district,
             current_city, date_of_birth, gender, whatsapp_mobile, calling_mobile,
             email, profile_completion_percent
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           RETURNING id, registration_category, full_name, village, taluka, district,
                     current_city, TO_CHAR(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
                     gender, whatsapp_mobile, calling_mobile,
                     email, profile_completion_percent, created_at, updated_at`,
          baseParams
        );
        savedProfile = rows[0];
      }

      if (businessCategoryId) {
        await client.query(
          `INSERT INTO business_profiles (user_id, category_id, business_type)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO NOTHING`,
          [applicationUser.id, businessCategoryId, profile.businessType]
        );
      }
    }

    let businessProfile = null;
    if (profile.registrationCategory === "business") {
      const { rows } = await client.query(
        `SELECT bp.id, bp.user_id, bp.category_id, bc.name AS category_name,
                bp.business_type, bp.business_name, bp.profile_completion_percent,
                bp.created_at, bp.updated_at
           FROM business_profiles bp
           JOIN business_categories bc ON bc.id = bp.category_id
          WHERE bp.user_id = $1`,
        [applicationUser.id]
      );
      businessProfile = rows[0] ?? null;
    }

    await client.query("COMMIT");

    return {
      userId: applicationUser.id,
      role: applicationUser.role,
      status: applicationUser.status,
      profile: {
        ...savedProfile,
        business_profile: businessProfile,
      },
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      logger.error("Registration transaction rollback failed.", { code: rollbackError?.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

async function getApplicationAccount(pool, supabaseUserId) {
  const { rows } = await pool.query(
    `SELECT u.id, u.role, u.status, u.created_at, u.updated_at,
            p.id AS profile_id, p.registration_category, p.full_name, p.village,
            p.taluka, p.district, p.current_city,
            TO_CHAR(p.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
            p.gender,
            p.whatsapp_mobile, p.calling_mobile, p.email AS profile_email,
            p.profile_completion_percent, p.created_at AS profile_created_at,
            p.updated_at AS profile_updated_at,
            (SELECT f.id FROM files f
              WHERE f.entity_type='PROFILE_IMAGE' AND f.entity_id=p.id
              ORDER BY f.created_at DESC LIMIT 1) AS profile_image_file_id,
            bp.id AS business_profile_id, bp.category_id, bc.name AS business_category,
            bp.business_type, bp.business_name
       FROM users u
       LEFT JOIN profiles p ON p.id = u.id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       LEFT JOIN business_categories bc ON bc.id = bp.category_id
      WHERE u.supabase_uid = $1`,
    [supabaseUserId]
  );

  if (rows.length === 0) return null;
  const row = rows[0];
  const profile = row.profile_id
    ? {
        id: row.profile_id,
        registration_category: row.registration_category,
        full_name: row.full_name,
        village: row.village,
        taluka: row.taluka,
        district: row.district,
        current_city: row.current_city,
        date_of_birth: row.date_of_birth,
        gender: row.gender,
        whatsapp_mobile: row.whatsapp_mobile,
        calling_mobile: row.calling_mobile,
        email: row.profile_email,
        profile_completion_percent: row.profile_completion_percent,
        profile_image_file_id: row.profile_image_file_id,
        created_at: row.profile_created_at,
        updated_at: row.profile_updated_at,
        business_profile: row.business_profile_id
          ? {
              id: row.business_profile_id,
              category_id: row.category_id,
              category_name: row.business_category,
              business_type: row.business_type,
              business_name: row.business_name,
            }
          : null,
      }
    : null;

  return {
    user: {
      id: row.id,
      role: row.role,
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
    },
    profile,
  };
}

module.exports = {
  RegistrationValidationError,
  completeRegistration,
  getApplicationAccount,
  validateProfile,
};
