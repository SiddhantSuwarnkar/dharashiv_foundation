const { HttpError } = require("../lib/errors");
const { pagination, paginated, queryFilter, queryText, requiredText, sortOrder, uuid } = require("../lib/validation");
const { getProfile } = require("./profile");

const accountStatuses = new Set(["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"]);
const registrationCategories = new Set(["business", "student", "professional", "government", "freelancer", "other"]);
const memberStatusTransitions = {
  PENDING: new Set(["ACTIVE", "REJECTED"]),
  ACTIVE: new Set(["SUSPENDED"]),
  SUSPENDED: new Set(["ACTIVE"]),
  REJECTED: new Set(),
};

function groupedCounts(rows, statuses) {
  return Object.fromEntries(statuses.map((status) => [
    status,
    rows.find((row) => row.status === status)?.count ?? 0,
  ]));
}

async function listMembers(pool, query) {
  const { page, limit, offset } = pagination(query);
  const values = [];
  const clauses = [];
  const status = queryFilter(query, "status", accountStatuses);
  const registrationCategory = queryFilter(query, "registrationCategory", registrationCategories);
  const search = queryText(query, "search");
  const ordering = sortOrder(query, {
    created_at: "u.created_at",
    full_name: "p.full_name",
    status: "u.status",
  }, "created_at");
  if (status) {
    values.push(status);
    clauses.push(`u.status=$${values.length}`);
  }
  if (registrationCategory) {
    values.push(registrationCategory);
    clauses.push(`p.registration_category=$${values.length}`);
  }
  if (search) {
    values.push(`%${search}%`);
    clauses.push(`(p.full_name ILIKE $${values.length} OR p.email ILIKE $${values.length}
      OR p.village ILIKE $${values.length} OR p.taluka ILIKE $${values.length}
      OR p.district ILIKE $${values.length} OR p.current_city ILIKE $${values.length})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT u.id,u.role,u.status,u.created_at,p.full_name,p.email,p.registration_category,
              p.village,p.taluka,p.district,p.current_city,p.whatsapp_mobile,
              bc.name AS business_category,
              bp.business_name,
              (SELECT f.id FROM files f WHERE f.entity_type='PROFILE_IMAGE' AND f.entity_id=p.id
               ORDER BY f.created_at DESC LIMIT 1) AS profile_image_file_id
         FROM users u JOIN profiles p ON p.id=u.id
         LEFT JOIN business_profiles bp ON bp.user_id=u.id
         LEFT JOIN business_categories bc ON bc.id=bp.category_id
         ${where}
        ORDER BY ${ordering.column} ${ordering.direction},u.id ASC
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM users u JOIN profiles p ON p.id=u.id ${where}`, values),
  ]);
  return paginated(records.rows, count.rows[0].total, page, limit);
}

async function getMemberDetails(pool, memberId) {
  const id = uuid(memberId, "memberId");
  const { rows } = await pool.query(
    `SELECT u.id,u.role,u.status,u.created_at,p.email
       FROM users u JOIN profiles p ON p.id=u.id
      WHERE u.id=$1`,
    [id]
  );
  if (!rows[0]) throw new HttpError(404, "member_not_found", "Member not found.");
  return { ...rows[0], profile: await getProfile(pool, id) };
}

async function recordAuditLog(executor, actorUserId, action, targetType, targetId = null, metadata = {}) {
  await executor.query(
    `INSERT INTO admin_audit_logs (actor_user_id, action, target_type, target_id, metadata)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [actorUserId || null, action, targetType, targetId ? String(targetId) : null, JSON.stringify(metadata || {})]
  );
}

async function updateMemberStatus(pool, memberId, status, requesterId) {
  if (!accountStatuses.has(status)) throw new HttpError(400, "invalid_status", "Select a valid account status.");
  const id = uuid(memberId, "memberId");
  if (requesterId && id === requesterId) {
    throw new HttpError(403, "self_status_change_forbidden", "Administrators cannot change their own account status here.");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query("SELECT id,role,status FROM users WHERE id=$1 FOR UPDATE", [id]);
    if (!rows[0]) throw new HttpError(404, "member_not_found", "Member not found.");
    if (rows[0].role === "SYSTEM_ADMIN") {
      throw new HttpError(403, "administrator_protected", "Administrator accounts cannot be changed through member management.");
    }
    if (rows[0].role !== "GENERAL_MEMBER") {
      throw new HttpError(403, "unsupported_account_role", "This account cannot be changed through member management.");
    }
    if (!memberStatusTransitions[rows[0].status]?.has(status)) {
      throw new HttpError(409, "invalid_status_transition", `A ${rows[0].status.toLowerCase()} account cannot be changed to ${status.toLowerCase()}.`);
    }
    const { rows: updated } = await client.query(
      "UPDATE users SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING id,role,status",
      [status, id]
    );
    await recordAuditLog(client, requesterId, "MEMBER_STATUS_CHANGED", "USER", id, {
      previousStatus: rows[0].status,
      newStatus: status,
    });
    await client.query("COMMIT");
    return updated[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Member status update rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally { client.release(); }
}

async function dashboardStats(pool) {
  const [members, jobs, applications, events, upcomingEvents, recentApplications, recentRegistrations, announcementCount, announcements] = await Promise.all([
    pool.query(
      `SELECT status,COUNT(*)::int AS count FROM users
        WHERE role='GENERAL_MEMBER' GROUP BY status`
    ),
    pool.query("SELECT status,COUNT(*)::int AS count FROM jobs GROUP BY status"),
    pool.query("SELECT status,COUNT(*)::int AS count FROM job_applications GROUP BY status"),
    pool.query("SELECT status,COUNT(*)::int AS count FROM events GROUP BY status"),
    pool.query(
      `SELECT id,title,start_at,location,status FROM events
        WHERE status='UPCOMING' AND start_at >= NOW()
        ORDER BY start_at ASC LIMIT 5`
    ),
    pool.query(
      `SELECT ja.id,ja.full_name,ja.status,ja.created_at,j.title AS job_title
         FROM job_applications ja JOIN jobs j ON j.id=ja.job_id
        ORDER BY ja.created_at DESC LIMIT 5`
    ),
    pool.query(
      `SELECT er.id,er.status,er.created_at,e.title AS event_title,e.start_at,p.full_name
         FROM event_registrations er JOIN events e ON e.id=er.event_id
         JOIN profiles p ON p.id=er.user_id
        ORDER BY er.created_at DESC LIMIT 5`
    ),
    pool.query(
      `SELECT COUNT(*)::int AS count FROM announcements
        WHERE status='PUBLISHED' AND (expires_at IS NULL OR expires_at>NOW())`
    ),
    pool.query(
      `SELECT id,title,content,is_pinned,status,published_at,updated_at FROM announcements
        WHERE status='PUBLISHED' AND (expires_at IS NULL OR expires_at>NOW())
        ORDER BY is_pinned DESC, published_at DESC NULLS LAST LIMIT 5`
    ),
  ]);
  const memberCounts = groupedCounts(members.rows, [...accountStatuses]);
  return {
    members: {
      total: Object.values(memberCounts).reduce((total, count) => total + count, 0),
      ...memberCounts,
    },
    jobs: groupedCounts(jobs.rows, ["PENDING", "OPEN", "CLOSED", "REJECTED", "EXPIRED"]),
    applications: groupedCounts(applications.rows, ["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "REJECTED", "HIRED", "WITHDRAWN"]),
    events: groupedCounts(events.rows, ["UPCOMING", "ONGOING", "COMPLETED", "CANCELLED"]),
    published_announcements: announcementCount.rows[0].count,
    upcoming_events: upcomingEvents.rows,
    recent_applications: recentApplications.rows,
    recent_registrations: recentRegistrations.rows,
    recent_announcements: announcements.rows,
  };
}

function dateFilter(value, field) {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new HttpError(400, `invalid_${field}`, `${field} must use YYYY-MM-DD.`);
  }
  return value;
}

function memberAnalyticsFilters(query) {
  const values = [];
  const clauses = ["u.role='GENERAL_MEMBER'"];
  const registrationCategory = queryFilter(query, "registrationCategory", registrationCategories);
  const status = queryFilter(query, "status", accountStatuses);
  const location = queryText(query, "location");
  const from = dateFilter(query.from, "from");
  const to = dateFilter(query.to, "to");
  if (registrationCategory) {
    values.push(registrationCategory);
    clauses.push(`p.registration_category=$${values.length}`);
  }
  if (status) {
    values.push(status);
    clauses.push(`u.status=$${values.length}`);
  }
  if (location) {
    values.push(`%${location}%`);
    clauses.push(`(p.current_city ILIKE $${values.length} OR p.district ILIKE $${values.length})`);
  }
  if (from) {
    values.push(from);
    clauses.push(`u.created_at >= $${values.length}::date`);
  }
  if (to) {
    values.push(to);
    clauses.push(`u.created_at < ($${values.length}::date + INTERVAL '1 day')`);
  }
  if (from && to && from > to) throw new HttpError(400, "invalid_date_range", "from must not be later than to.");
  return { values, where: `WHERE ${clauses.join(" AND ")}` };
}

async function memberAnalytics(pool, query = {}) {
  const { values, where } = memberAnalyticsFilters(query);
  const [total, categories, locations, industries, education, growth] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE u.status='ACTIVE')::int AS active
         FROM users u JOIN profiles p ON p.id=u.id ${where}`,
      values
    ),
    pool.query(
      `SELECT p.registration_category AS label,COUNT(*)::int AS count
         FROM users u JOIN profiles p ON p.id=u.id ${where}
        GROUP BY p.registration_category ORDER BY count DESC,label`,
      values
    ),
    pool.query(
      `SELECT COALESCE(NULLIF(BTRIM(p.current_city),''),NULLIF(BTRIM(p.district),''),'Not provided') AS label,
              COUNT(*)::int AS count
         FROM users u JOIN profiles p ON p.id=u.id ${where}
        GROUP BY 1 ORDER BY count DESC,label LIMIT 20`,
      values
    ),
    pool.query(
      `SELECT COALESCE(NULLIF(BTRIM(pp.professional_category),''),bc.name,
                       NULLIF(BTRIM(p.registration_category),''),'Not provided') AS label,
              COUNT(*)::int AS count
         FROM users u JOIN profiles p ON p.id=u.id
         LEFT JOIN professional_profiles pp ON pp.user_id=u.id
         LEFT JOIN business_profiles bp ON bp.user_id=u.id
         LEFT JOIN business_categories bc ON bc.id=bp.category_id
         ${where}
        GROUP BY 1 ORDER BY count DESC,label LIMIT 20`,
      values
    ),
    pool.query(
      `SELECT COALESCE(NULLIF(BTRIM(sp.course_degree),''),'Not provided') AS label,
              COUNT(*)::int AS count
         FROM users u JOIN profiles p ON p.id=u.id
         LEFT JOIN student_profiles sp ON sp.user_id=u.id
         ${where} GROUP BY 1 ORDER BY count DESC,label LIMIT 20`,
      values
    ),
    pool.query(
      `SELECT TO_CHAR(DATE_TRUNC('month',u.created_at),'YYYY-MM') AS month,COUNT(*)::int AS count
         FROM users u JOIN profiles p ON p.id=u.id ${where}
        GROUP BY DATE_TRUNC('month',u.created_at) ORDER BY DATE_TRUNC('month',u.created_at)`,
      values
    ),
  ]);
  return {
    total: total.rows[0].total,
    active: total.rows[0].active,
    profession_distribution: categories.rows,
    location_distribution: locations.rows,
    industry_distribution: industries.rows,
    education_distribution: education.rows,
    growth_by_month: growth.rows,
  };
}

async function changeSystemRole(pool, memberId, actorId, targetRole) {
  const isPromote = targetRole === "SYSTEM_ADMIN";
  const expectedCurrentRole = isPromote ? "GENERAL_MEMBER" : "SYSTEM_ADMIN";
  const targetId = uuid(memberId, "memberId");
  const administratorId = uuid(actorId, "actorId");
  if (targetId === administratorId) {
    throw new HttpError(
      400,
      isPromote ? "self_promotion_forbidden" : "self_demotion_forbidden",
      isPromote
        ? "You cannot promote your own account."
        : "You cannot remove your own administrator role."
    );
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "SELECT id,role,status FROM users WHERE id=$1 FOR UPDATE",
      [targetId]
    );
    if (!rows[0]) throw new HttpError(404, "member_not_found", "Member not found.");
    if (rows[0].role !== expectedCurrentRole || rows[0].status !== "ACTIVE") {
      throw new HttpError(
        409,
        isPromote ? "member_not_promotable" : "member_not_demotable",
        isPromote
          ? "Only active General Members can be promoted."
          : "Only active System Admins can be removed from admin role."
      );
    }
    const { rows: actorRows } = await client.query(
      "SELECT id,role,status FROM users WHERE id=$1 FOR UPDATE",
      [administratorId]
    );
    if (!actorRows[0] || actorRows[0].role !== "SYSTEM_ADMIN" || actorRows[0].status !== "ACTIVE") {
      throw new HttpError(403, "insufficient_permissions", "An active System Admin is required.");
    }
    if (!isPromote) {
      const { rows: adminCountRows } = await client.query(
        "SELECT COUNT(*)::int AS admin_count FROM users WHERE role='SYSTEM_ADMIN' AND status='ACTIVE'"
      );
      if ((adminCountRows[0]?.admin_count ?? 0) <= 1) {
        throw new HttpError(409, "last_admin_protected", "At least one active System Admin must remain.");
      }
    }
    const roleSqlLiteral = isPromote ? "'SYSTEM_ADMIN'" : "'GENERAL_MEMBER'";
    await client.query(`UPDATE users SET role=${roleSqlLiteral},updated_at=NOW() WHERE id=$1`, [targetId]);
    const { rows: auditRows } = await client.query(
      `INSERT INTO system_role_change_audit
         (target_user_id,changed_by,previous_role,new_role)
       VALUES ($1,$2,$3,$4)
       RETURNING id,target_user_id,changed_by,previous_role,new_role,changed_at`,
      [targetId, administratorId, expectedCurrentRole, targetRole]
    );
    await client.query("COMMIT");
    return auditRows[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("System role change rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

async function promoteMember(pool, memberId, actorId) {
  return changeSystemRole(pool, memberId, actorId, "SYSTEM_ADMIN");
}

async function demoteMember(pool, memberId, actorId) {
  return changeSystemRole(pool, memberId, actorId, "GENERAL_MEMBER");
}

async function listRoleChanges(pool, query = {}) {
  const { page, limit, offset } = pagination(query);
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT a.id,a.target_user_id,target.full_name AS target_name,
              a.changed_by,actor.full_name AS changed_by_name,
              a.previous_role,a.new_role,a.changed_at
         FROM system_role_change_audit a
         JOIN profiles target ON target.id=a.target_user_id
         JOIN profiles actor ON actor.id=a.changed_by
        ORDER BY a.changed_at DESC,a.id ASC LIMIT $1 OFFSET $2`,
      [limit, offset]
    ),
    pool.query("SELECT COUNT(*)::int AS total FROM system_role_change_audit"),
  ]);
  return paginated(records.rows, count.rows[0].total, page, limit);
}

async function listBusinessCategories(pool, query = {}) {
  const { page, limit, offset } = pagination(query);
  const search = queryText(query, "search");
  const ordering = sortOrder(query, {
    businesses: "business_profiles_count",
    created_at: "c.created_at",
    name: "c.name",
  }, "name", "ASC");
  const values = [];
  const where = search ? (values.push(`%${search}%`), `WHERE c.name ILIKE $1`) : "";
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT c.id,c.name,c.created_at,c.updated_at,
              COUNT(DISTINCT u.id)::int AS business_profiles_count
         FROM business_categories c
         LEFT JOIN (
           users u
           JOIN profiles p ON p.id = u.id
           LEFT JOIN business_profiles bp ON bp.user_id = u.id
         ) ON (bp.category_id = c.id OR LOWER(p.registration_category) = LOWER(c.name))
        ${where} GROUP BY c.id
        ORDER BY ${ordering.column} ${ordering.direction},c.id ASC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM business_categories c ${where}`, values),
  ]);
  return paginated(records.rows, count.rows[0].total, page, limit);
}

async function createBusinessCategory(pool, input) {
  const name = requiredText(input?.name, "name", 150);
  try {
    const { rows } = await pool.query(
      "INSERT INTO business_categories (name) VALUES ($1) RETURNING id,name,created_at,updated_at",
      [name]
    );
    return { ...rows[0], business_profiles_count: 0 };
  } catch (error) {
    if (error.code === "23505") throw new HttpError(409, "category_exists", "A business category with this name already exists.");
    throw error;
  }
}

async function updateBusinessCategory(pool, categoryId, input) {
  const name = requiredText(input?.name, "name", 150);
  try {
    const { rows } = await pool.query(
      "UPDATE business_categories SET name=$1,updated_at=NOW() WHERE id=$2 RETURNING id,name,created_at,updated_at",
      [name, uuid(categoryId, "categoryId")]
    );
    if (!rows[0]) throw new HttpError(404, "category_not_found", "Business category not found.");
    return rows[0];
  } catch (error) {
    if (error.code === "23505") throw new HttpError(409, "category_exists", "A business category with this name already exists.");
    throw error;
  }
}

async function deleteBusinessCategory(pool, categoryId) {
  const id = uuid(categoryId, "categoryId");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const category = await client.query("SELECT id FROM business_categories WHERE id=$1 FOR UPDATE", [id]);
    if (!category.rowCount) throw new HttpError(404, "category_not_found", "Business category not found.");
    const usage = await client.query("SELECT 1 FROM business_profiles WHERE category_id=$1 LIMIT 1", [id]);
    if (usage.rowCount) throw new HttpError(409, "category_in_use", "This category is used by business profiles and cannot be deleted.");
    await client.query("DELETE FROM business_categories WHERE id=$1", [id]);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Business category deletion rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  createBusinessCategory,
  dashboardStats,
  deleteBusinessCategory,
  demoteMember,
  getMemberDetails,
  listBusinessCategories,
  listRoleChanges,
  listMembers,
  memberAnalytics,
  promoteMember,
  updateBusinessCategory,
  updateMemberStatus,
};
