const { HttpError } = require("../lib/errors");
const { pagination, paginated, queryText, uuid } = require("../lib/validation");

const categories = new Set(["business", "student", "professional", "government", "freelancer", "other"]);

function categoryFilter(value) {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || !categories.has(value)) {
    throw new HttpError(400, "invalid_registration_category", "Select a valid member category.");
  }
  return value;
}

function visibilityValue(value, key) {
  return value?.[key] === true;
}

function publicProfile(row) {
  const visibility = row.profile_visibility;
  return {
    member_id: row.member_id,
    full_name: row.full_name,
    joined_at: row.joined_at,
    registration_category: row.registration_category,
    current_city: row.current_city,
    district: row.district,
    profile_image_file_id: row.profile_image_file_id,
    email: visibilityValue(visibility, "email") ? row.email : null,
    phone: visibilityValue(visibility, "phone") ? row.whatsapp_mobile : null,
    professional_profile: visibilityValue(visibility, "professional") && (
      row.designation || row.organization || row.professional_category || row.experience || row.skills ||
      row.business_name || row.business_category || row.business_description || row.website
    ) ? {
      designation: row.designation,
      organization: row.organization,
      professional_category: row.professional_category,
      experience: row.experience,
      skills: row.skills,
      business_name: row.business_name,
      business_category: row.business_category,
      business_description: row.business_description,
      website: row.website,
    } : null,
    education: visibilityValue(visibility, "education") && (
      row.college_institution || row.course_degree || row.branch_department || row.class_year
    ) ? {
      college_institution: row.college_institution,
      course_degree: row.course_degree,
      branch_department: row.branch_department,
      class_year: row.class_year,
    } : null,
    biography: visibilityValue(visibility, "profile") ? row.biography : null,
    interests: visibilityValue(visibility, "profile") ? row.interests : null,
    connection_status: row.connection_status ?? null,
  };
}

const publicMemberSelect = `
  SELECT u.id AS member_id,u.created_at AS joined_at,p.full_name,p.registration_category,p.current_city,p.district,
         p.biography,p.interests,p.profile_visibility,p.email,p.whatsapp_mobile,
         (SELECT f.id FROM files f
            WHERE f.entity_type='PROFILE_IMAGE' AND f.entity_id=p.id
            ORDER BY f.created_at DESC LIMIT 1) AS profile_image_file_id,
         sp.college_institution,sp.course_degree,sp.branch_department,sp.class_year,
         pp.designation,pp.organization,pp.professional_category,pp.experience,pp.skills,
         bp.business_name,bp.business_description,bp.website,bc.name AS business_category,
         CASE
           WHEN c.status='ACCEPTED' THEN 'CONNECTED'
           WHEN c.status='PENDING' AND c.requester_id=$1 THEN 'OUTGOING_PENDING'
           WHEN c.status='PENDING' THEN 'INCOMING_PENDING'
           ELSE NULL
         END AS connection_status
    FROM users u
    JOIN profiles p ON p.id=u.id
    LEFT JOIN student_profiles sp ON sp.user_id=u.id
    LEFT JOIN professional_profiles pp ON pp.user_id=u.id
    LEFT JOIN business_profiles bp ON bp.user_id=u.id
    LEFT JOIN business_categories bc ON bc.id=bp.category_id
    LEFT JOIN connections c
      ON LEAST(c.requester_id,c.recipient_id)=LEAST(u.id,$1::uuid)
     AND GREATEST(c.requester_id,c.recipient_id)=GREATEST(u.id,$1::uuid)
     AND c.status IN ('PENDING','ACCEPTED')`;

async function listPublicMembers(pool, requesterId, query) {
  const requester = uuid(requesterId, "userId");
  const { page, limit, offset } = pagination(query);
  const search = queryText(query, "search");
  const category = categoryFilter(query.registrationCategory);
  const professionalCategory = queryText(query, "professionalCategory");
  const location = queryText(query, "location");
  const includeSelf = query?.includeSelf === "true" || query?.includeSelf === true;
  const clauses = [
    includeSelf ? "1=1" : "u.id <> $1",
    "(u.role='GENERAL_MEMBER' OR u.role='SYSTEM_ADMIN')",
    "u.status='ACTIVE'",
    "p.profile_visibility->>'profile' = 'true'",
  ];
  const values = [requester];
  if (search) {
    values.push(`%${search}%`);
    clauses.push(`p.full_name ILIKE $${values.length}`);
  }
  if (category) {
    values.push(category);
    clauses.push(`p.registration_category=$${values.length}`);
  }
  if (professionalCategory) {
    values.push(`%${professionalCategory}%`);
    clauses.push(`p.profile_visibility->>'professional' = 'true'
      AND (pp.professional_category ILIKE $${values.length} OR pp.skills ILIKE $${values.length}
      OR bp.business_name ILIKE $${values.length} OR bc.name ILIKE $${values.length})`);
  }
  if (location) {
    values.push(`%${location}%`);
    clauses.push(`(p.current_city ILIKE $${values.length} OR p.district ILIKE $${values.length}
      OR p.village ILIKE $${values.length} OR p.taluka ILIKE $${values.length})`);
  }
  const where = `WHERE ${clauses.join(" AND ")}`;
  const [records, count] = await Promise.all([
    pool.query(
      `${publicMemberSelect} ${where}
       ORDER BY p.full_name ASC,u.id ASC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total
         FROM users u JOIN profiles p ON p.id=u.id
         LEFT JOIN professional_profiles pp ON pp.user_id=u.id
         LEFT JOIN business_profiles bp ON bp.user_id=u.id
         LEFT JOIN business_categories bc ON bc.id=bp.category_id
        ${where}`,
      values
    ),
  ]);
  return paginated(records.rows.map(publicProfile), count.rows[0].total, page, limit);
}

async function getPublicMember(pool, requesterId, memberId) {
  const requester = uuid(requesterId, "userId");
  const target = uuid(memberId, "memberId");
  const { rows } = await pool.query(
    `${publicMemberSelect}
      WHERE u.id=$2 AND (u.role='GENERAL_MEMBER' OR u.role='SYSTEM_ADMIN') AND u.status='ACTIVE'
        AND p.profile_visibility->>'profile' = 'true'`,
    [requester, target]
  );
  if (!rows[0]) throw new HttpError(404, "member_not_found", "Member profile not found.");
  return publicProfile(rows[0]);
}

module.exports = { categoryFilter, getPublicMember, listPublicMembers, publicProfile };
