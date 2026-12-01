const {
  CANDIDATE_LIMITS,
  DISCOVER_WEIGHTS,
  NORMALIZATION_CAPS,
  PROFESSIONAL_WEIGHTS,
  ROLE_OPPORTUNITY_AFFINITY,
  SECTOR_KEYWORDS,
  SECTOR_RELATIONS,
  SENIORITY_KEYWORDS,
  SOCIAL_WEIGHTS,
} = require("../config/recommendations");
const { HttpError } = require("../lib/errors");
const { queryText, uuid } = require("../lib/validation");
const { categoryFilter, publicProfile } = require("./members");

const recommendationModes = new Set(["recommended", "social", "opportunities"]);

function normalizeText(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function tokenizeAttributes(...values) {
  const tokens = new Set();
  for (const val of values) {
    if (typeof val !== "string" || !val.trim()) continue;
    const parts = val
      .toLowerCase()
      .split(/[,;/|&\n\r]+|\band\b/i)
      .map((part) => part.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (part.length >= 2) tokens.add(part);
      // Also index significant individual words for partial concept matching
      const words = part.split(/\s+/).filter((w) => w.length >= 3);
      for (const word of words) {
        tokens.add(word);
      }
    }
  }
  return tokens;
}

function jaccardSimilarity(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function extractSectors(member) {
  const sectors = new Set();
  const corpus = [
    member.business_category,
    member.business_type,
    member.business_description,
    member.professional_category,
    member.designation,
    member.skills,
    member.interests,
    member.branch_department,
    member.course_degree,
  ]
    .filter((v) => typeof v === "string" && v.trim())
    .join(" ")
    .toLowerCase();

  if (!corpus) return sectors;

  for (const [sector, keywords] of Object.entries(SECTOR_KEYWORDS)) {
    for (const kw of keywords) {
      if (corpus.includes(kw)) {
        sectors.add(sector);
        break;
      }
    }
  }
  return sectors;
}

function parseExperienceYears(experience) {
  if (typeof experience === "number" && Number.isFinite(experience)) {
    return Math.max(0, experience);
  }
  if (typeof experience !== "string" || !experience.trim()) return 0;
  const lower = experience.toLowerCase();
  if (lower.includes("fresher") || lower.includes("student")) return 0;
  const match = lower.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const years = Number(match[1]);
  if (lower.includes("month") && !lower.includes("year") && !lower.includes("yr")) {
    return Math.min(2, years / 12);
  }
  return Number.isFinite(years) ? Math.min(50, Math.max(0, years)) : 0;
}

function computeLocationHierarchyScore(requester, candidate) {
  const reqVillage = normalizeText(requester.village);
  const candVillage = normalizeText(candidate.village);
  const reqCity = normalizeText(requester.current_city);
  const candCity = normalizeText(candidate.current_city);
  const reqTaluka = normalizeText(requester.taluka);
  const candTaluka = normalizeText(candidate.taluka);
  const reqDistrict = normalizeText(requester.district);
  const candDistrict = normalizeText(candidate.district);

  if (reqVillage && candVillage && reqVillage === candVillage) return { score: 1.0, level: "village" };
  if (reqCity && candCity && reqCity === candCity && reqTaluka && candTaluka && reqTaluka === candTaluka) {
    return { score: 1.0, level: "city_taluka" };
  }
  if (reqCity && candCity && reqCity === candCity) return { score: 0.85, level: "city" };
  if (reqTaluka && candTaluka && reqTaluka === candTaluka) return { score: 0.75, level: "taluka" };
  if (reqDistrict && candDistrict && reqDistrict === candDistrict) return { score: 0.50, level: "district" };
  return { score: 0, level: null };
}

function computeEducationHierarchyScore(requester, candidate) {
  const reqCollege = normalizeText(requester.college_institution);
  const candCollege = normalizeText(candidate.college_institution);
  const reqBranch = normalizeText(requester.branch_department);
  const candBranch = normalizeText(candidate.branch_department);
  const reqDegree = normalizeText(requester.course_degree);
  const candDegree = normalizeText(candidate.course_degree);

  if (reqCollege && candCollege && reqCollege === candCollege) {
    if (reqBranch && candBranch && reqBranch === candBranch) {
      return { score: 1.0, level: "college_branch" };
    }
    return { score: 0.85, level: "college" };
  }
  if (reqBranch && candBranch && reqBranch === candBranch) {
    return { score: 0.45, level: "branch" };
  }
  if (reqDegree && candDegree && reqDegree === candDegree) {
    return { score: 0.35, level: "degree" };
  }
  return { score: 0, level: null };
}

function computeSectorAndRoleRelevance(requester, candidate) {
  const reqSectors = requester._sectors ?? extractSectors(requester);
  const candSectors = candidate._sectors ?? extractSectors(candidate);

  let sectorMatch = 0;
  let matchType = null;

  for (const s of reqSectors) {
    if (candSectors.has(s)) {
      sectorMatch = 1.0;
      matchType = "exact_sector";
      break;
    }
  }

  if (sectorMatch === 0 && reqSectors.size > 0 && candSectors.size > 0) {
    for (const s of reqSectors) {
      const related = SECTOR_RELATIONS[s] || [];
      if (related.some((rel) => candSectors.has(rel))) {
        sectorMatch = 0.78;
        matchType = "complementary_sector";
        break;
      }
    }
  }

  if (sectorMatch === 0) {
    const reqProfTokens = tokenizeAttributes(
      requester.professional_category,
      requester.designation,
      requester.business_category,
      requester.branch_department
    );
    const candProfTokens = tokenizeAttributes(
      candidate.professional_category,
      candidate.designation,
      candidate.business_category,
      candidate.branch_department
    );
    const tokenSim = jaccardSimilarity(reqProfTokens, candProfTokens);
    if (tokenSim > 0) {
      sectorMatch = Math.min(0.75, tokenSim * 1.2);
      matchType = "keyword_sector";
    }
  }

  const reqRole = normalizeText(requester.registration_category) || "other";
  const candRole = normalizeText(candidate.registration_category) || "other";
  const affinityMap = ROLE_OPPORTUNITY_AFFINITY[reqRole] || ROLE_OPPORTUNITY_AFFINITY.other;
  const roleAffinity = affinityMap[candRole] ?? 0.5;

  let combinedIndustryScore;
  if (reqSectors.size === 0 || candSectors.size === 0) {
    // Missing sector info shouldn't inflate score; give modest adaptive affinity when candidate is rich
    combinedIndustryScore = sectorMatch > 0
      ? sectorMatch * 0.7 + roleAffinity * 0.3
      : roleAffinity * 0.35;
  } else {
    combinedIndustryScore = sectorMatch * 0.75 + roleAffinity * 0.25;
  }

  return {
    socialIndustryScore: Math.max(sectorMatch, reqRole === candRole ? 0.35 : 0),
    professionalIndustryScore: Math.min(1, combinedIndustryScore),
    roleAffinity,
    matchType,
  };
}

function computeExpertiseScore(candidate) {
  const years = parseExperienceYears(candidate.experience);
  const expNormalized = years > 0
    ? Math.min(1, Math.log1p(years) / Math.log1p(NORMALIZATION_CAPS.experienceYearsLogBase))
    : 0;

  const titleText = `${candidate.designation || ""} ${candidate.business_type || ""} ${candidate.course_degree || ""}`.toLowerCase();
  const hasSeniority = SENIORITY_KEYWORDS.some((kw) => titleText.includes(kw));

  let depthSignals = 0;
  if (hasSeniority) depthSignals += 0.20;
  if (candidate.business_name && candidate.business_description) depthSignals += 0.12;
  if (candidate.website) depthSignals += 0.05;
  if (candidate.organization && candidate.designation) depthSignals += 0.08;

  // Never equate connection count to expertise
  return Math.min(1, expNormalized * 0.55 + Math.min(0.45, depthSignals));
}

function computeCandidateProfessionalCompleteness(candidate) {
  const fields = [
    candidate.designation || candidate.business_name || candidate.college_institution,
    candidate.organization || candidate.business_category || candidate.course_degree,
    candidate.professional_category || candidate.business_type || candidate.branch_department,
    candidate.experience || candidate.class_year,
    candidate.skills || candidate.business_description,
    candidate.biography,
  ];
  const filled = fields.filter((f) => typeof f === "string" && f.trim().length > 0).length;
  const substantive = filled / fields.length;
  const savedPercent = typeof candidate.profile_completion_percent === "number"
    ? candidate.profile_completion_percent / 100
    : substantive;
  return Math.min(1, substantive * 0.7 + savedPercent * 0.3);
}

function isFieldVisible(member, field) {
  return member?.profile_visibility?.[field] === true;
}

function pickSocialReason(requester, candidate, breakdown) {
  if (breakdown.mutualCount > 0) {
    return breakdown.mutualCount === 1
      ? "1 mutual connection"
      : `${breakdown.mutualCount} mutual connections`;
  }
  if (breakdown.edu.score >= 0.85 && isFieldVisible(candidate, "education") && candidate.college_institution) {
    return `Same college · ${candidate.college_institution}`;
  }
  if (breakdown.edu.score >= 0.85) {
    return "Same educational institution";
  }
  if (breakdown.loc.level === "village" && candidate.village) {
    return `From ${candidate.village}`;
  }
  if ((breakdown.loc.level === "city_taluka" || breakdown.loc.level === "city") && candidate.current_city) {
    return `From ${candidate.current_city}`;
  }
  if (breakdown.sharedEventCount > 0) {
    return breakdown.sharedEventCount === 1
      ? "Attended a shared event"
      : `${breakdown.sharedEventCount} shared events`;
  }
  if (breakdown.interestsSim >= 0.2) {
    return "Common interests";
  }
  if (breakdown.loc.level === "district" && candidate.district) {
    return `Same district · ${candidate.district}`;
  }
  if (breakdown.activityNorm >= 0.4) {
    return "Active in community";
  }
  return "Suggested for your network";
}

function pickProfessionalReason(requester, candidate, breakdown) {
  const reqRole = normalizeText(requester.registration_category);
  const years = parseExperienceYears(candidate.experience);
  const canShowProf = isFieldVisible(candidate, "professional");

  if (reqRole === "student" && breakdown.edu.score >= 0.85 && candidate.registration_category !== "student") {
    return "Alumni mentor from your college";
  }
  if (reqRole === "student" && breakdown.industry.matchType && ["business", "professional", "government"].includes(candidate.registration_category)) {
    return canShowProf && (candidate.business_category || candidate.professional_category)
      ? `Mentor in ${candidate.business_category || candidate.professional_category}`
      : "Potential mentor in your field";
  }
  if (breakdown.industry.matchType === "exact_sector") {
    if (canShowProf && (candidate.business_category || candidate.professional_category)) {
      const sectorName = candidate.business_category || candidate.professional_category;
      return years >= 3 ? `${sectorName} · ${Math.round(years)}+ yrs exp` : `Relevant · ${sectorName}`;
    }
    return "Relevant to your industry";
  }
  if (breakdown.industry.matchType === "complementary_sector") {
    return canShowProf && (candidate.business_category || candidate.professional_category)
      ? `Complementary · ${candidate.business_category || candidate.professional_category}`
      : "Complementary to your sector";
  }
  if (breakdown.expertise >= 0.65 && canShowProf) {
    return years >= 3 ? `${Math.round(years)}+ yrs experience` : "Experienced industry leader";
  }
  if (breakdown.compSkills >= 0.25) {
    return "Complementary skills & interests";
  }
  if (breakdown.mutualCount > 0) {
    return `${breakdown.mutualCount} mutual professional ${breakdown.mutualCount === 1 ? "connection" : "connections"}`;
  }
  if (breakdown.activityNorm >= 0.4) {
    return "Active industry contributor";
  }
  return "Recommended for collaboration";
}

/**
 * Computes full social, professional, and hybrid scores + reasons for one candidate.
 */
function scoreCandidatePair(requester, candidate) {
  const mutualCount = Number(candidate.mutual_count || 0);
  const sharedEventCount = Number(candidate.shared_event_count || 0);
  const recentActivityPts = Number(candidate.recent_activity_points || 0);

  const mutualNorm = mutualCount > 0
    ? Math.min(1, Math.log1p(mutualCount) / Math.log1p(NORMALIZATION_CAPS.mutualConnectionsLogBase))
    : 0;
  const loc = computeLocationHierarchyScore(requester, candidate);
  const edu = computeEducationHierarchyScore(requester, candidate);

  const reqSocialTokens = requester._socialTokens ?? tokenizeAttributes(requester.interests, requester.skills);
  const candSocialTokens = tokenizeAttributes(candidate.interests, candidate.skills);
  const interestsSim = jaccardSimilarity(reqSocialTokens, candSocialTokens);

  const industry = computeSectorAndRoleRelevance(requester, candidate);
  const eventNorm = sharedEventCount > 0
    ? Math.min(1, Math.log1p(sharedEventCount) / Math.log1p(NORMALIZATION_CAPS.sharedEventsLogBase))
    : 0;
  const activityNorm = recentActivityPts > 0
    ? Math.min(1, recentActivityPts / NORMALIZATION_CAPS.recentActivityMaxPoints)
    : 0;

  const socialScore =
    SOCIAL_WEIGHTS.mutualConnections * mutualNorm +
    SOCIAL_WEIGHTS.locationHierarchy * loc.score +
    SOCIAL_WEIGHTS.collegeMatch * edu.score +
    SOCIAL_WEIGHTS.commonInterests * interestsSim +
    SOCIAL_WEIGHTS.professionIndustry * industry.socialIndustryScore +
    SOCIAL_WEIGHTS.sharedEvents * eventNorm +
    SOCIAL_WEIGHTS.recentActivity * activityNorm;

  // Professional scoring
  const expertise = computeExpertiseScore(candidate);
  const reqProfTokens = requester._profTokens ?? tokenizeAttributes(
    requester.skills, requester.interests, requester.business_description, requester.branch_department
  );
  const candProfTokens = tokenizeAttributes(
    candidate.skills, candidate.interests, candidate.business_description, candidate.designation, candidate.professional_category
  );
  const compSkills = jaccardSimilarity(reqProfTokens, candProfTokens);
  const profCompleteness = computeCandidateProfessionalCompleteness(candidate);
  const mutualProfNorm = mutualCount > 0
    ? Math.min(1, Math.log1p(mutualCount) / Math.log1p(NORMALIZATION_CAPS.mutualProfessionalLogBase))
    : 0;

  let professionalScore =
    PROFESSIONAL_WEIGHTS.industryRelevance * industry.professionalIndustryScore +
    PROFESSIONAL_WEIGHTS.expertiseExperience * expertise +
    PROFESSIONAL_WEIGHTS.complementarySkills * compSkills +
    PROFESSIONAL_WEIGHTS.communityActivity * activityNorm +
    PROFESSIONAL_WEIGHTS.profileCompleteness * profCompleteness +
    PROFESSIONAL_WEIGHTS.mutualProfessionalConnections * mutualProfNorm;

  // Reduce unnecessary overlap between People You May Know and Opportunities
  if (
    socialScore > NORMALIZATION_CAPS.overlapSocialThreshold &&
    industry.professionalIndustryScore < 0.5 &&
    expertise < 0.5
  ) {
    professionalScore = Math.max(0, professionalScore - NORMALIZATION_CAPS.overlapPenalty);
  }

  const hybridScore =
    DISCOVER_WEIGHTS.social * socialScore +
    DISCOVER_WEIGHTS.professional * professionalScore;

  const socialReason = pickSocialReason(requester, candidate, {
    mutualCount,
    loc,
    edu,
    interestsSim,
    sharedEventCount,
    activityNorm,
  });
  const professionalReason = pickProfessionalReason(requester, candidate, {
    mutualCount,
    edu,
    industry,
    expertise,
    compSkills,
    activityNorm,
  });

  return {
    socialScore: Number(socialScore.toFixed(6)),
    professionalScore: Number(professionalScore.toFixed(6)),
    hybridScore: Number(hybridScore.toFixed(6)),
    socialReason,
    professionalReason,
  };
}

function computeSearchRelevance(candidate, searchText) {
  const q = normalizeText(searchText);
  if (!q) return 0;
  const fullName = normalizeText(candidate.full_name);
  if (fullName === q) return 1.0;
  if (fullName.startsWith(q)) return 0.90;
  if (fullName.split(/\s+/).some((word) => word.startsWith(q))) return 0.80;
  if (fullName.includes(q)) return 0.65;

  const secondary = [
    candidate.business_name,
    candidate.organization,
    candidate.designation,
    candidate.current_city,
    candidate.skills,
    candidate.business_category,
    candidate.professional_category,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (secondary.includes(q)) return 0.40;
  return 0.1;
}

/**
 * Deterministic lightweight diversification + ranking.
 * Produces strictly ordered list by (rankScore DESC, member_id ASC).
 */
function rankCandidates(requester, candidates, { mode = "recommended", search = "" } = {}) {
  requester._sectors = requester._sectors ?? extractSectors(requester);
  requester._socialTokens = requester._socialTokens ?? tokenizeAttributes(requester.interests, requester.skills);
  requester._profTokens = requester._profTokens ?? tokenizeAttributes(
    requester.skills, requester.interests, requester.business_description, requester.branch_department
  );

  const hasSearch = Boolean(search && search.trim());
  const seenBuckets = new Map();

  // First pass: raw scores
  const enriched = candidates.map((row) => {
    const scores = scoreCandidatePair(requester, row);
    const modeScore =
      mode === "social"
        ? scores.socialScore
        : mode === "opportunities"
          ? scores.professionalScore
          : scores.hybridScore;
    const searchRelevance = hasSearch ? computeSearchRelevance(row, search) : 0;
    const reason =
      mode === "social"
        ? scores.socialReason
        : mode === "opportunities"
          ? scores.professionalReason
          : scores.socialScore >= scores.professionalScore
            ? scores.socialReason
            : scores.professionalReason;

    return { row, scores, modeScore, searchRelevance, reason };
  });

  // Pre-sort before deterministic bucket diversification so penalty order is stable
  enriched.sort((a, b) => {
    if (hasSearch && b.searchRelevance !== a.searchRelevance) {
      return b.searchRelevance - a.searchRelevance;
    }
    if (b.modeScore !== a.modeScore) return b.modeScore - a.modeScore;
    return a.row.member_id.localeCompare(b.row.member_id);
  });

  const ranked = enriched.map((item) => {
    const bucketKey = `${normalizeText(item.row.registration_category)}:${normalizeText(item.row.current_city)}`;
    const repeatCount = seenBuckets.get(bucketKey) || 0;
    seenBuckets.set(bucketKey, repeatCount + 1);

    // Light capped diversification penalty (only up to 4 repeats)
    const diversityPenalty = Math.min(4, repeatCount) * NORMALIZATION_CAPS.diversityPenaltyStep;
    const diversifiedModeScore = Math.max(0, Number((item.modeScore - diversityPenalty).toFixed(6)));
    const finalScore = hasSearch
      ? Number((item.searchRelevance * 10 + diversifiedModeScore).toFixed(6))
      : diversifiedModeScore;

    return {
      ...item,
      finalScore,
      matchPercentage: Math.min(99, Math.max(52, Math.round(50 + item.modeScore * 49))),
    };
  });

  // Final deterministic monotonic sort matching cursor comparator
  ranked.sort((a, b) => {
    if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
    return a.row.member_id.localeCompare(b.row.member_id);
  });

  return ranked;
}

function encodeCursor(item) {
  if (!item) return null;
  const payload = JSON.stringify({
    s: item.finalScore,
    id: item.row.member_id,
  });
  return Buffer.from(payload, "utf8").toString("base64url");
}

function decodeCursor(cursorStr) {
  if (!cursorStr) return null;
  if (typeof cursorStr !== "string" || cursorStr.length > 256) {
    throw new HttpError(400, "invalid_cursor", "Pagination cursor is invalid.");
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursorStr, "base64url").toString("utf8"));
    if (
      !parsed ||
      typeof parsed.s !== "number" ||
      !Number.isFinite(parsed.s) ||
      typeof parsed.id !== "string"
    ) {
      throw new Error("Bad cursor structure");
    }
    uuid(parsed.id, "cursor.id");
    return { score: parsed.s, memberId: parsed.id };
  } catch {
    throw new HttpError(400, "invalid_cursor", "Pagination cursor is invalid.");
  }
}

async function getRequesterProfile(pool, requesterId) {
  const { rows } = await pool.query(
    `SELECT u.id AS member_id, u.role, p.registration_category, p.village, p.taluka, p.district,
            p.current_city, p.biography, p.interests, p.profile_completion_percent, p.profile_visibility,
            sp.college_institution, sp.course_degree, sp.branch_department, sp.class_year,
            pp.designation, pp.organization, pp.professional_category, pp.experience, pp.skills,
            bp.category_id, bp.business_type, bp.business_name, bp.business_description,
            bc.name AS business_category
       FROM users u
       JOIN profiles p ON p.id = u.id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN professional_profiles pp ON pp.user_id = u.id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       LEFT JOIN business_categories bc ON bc.id = bp.category_id
      WHERE u.id = $1`,
    [requesterId]
  );
  return rows[0] || null;
}

/**
 * Executes Stage 1 (indexed set-based candidate generation + SQL aggregation)
 * and Stage 2 (weighted scoring, diversification, and cursor pagination).
 */
async function getMemberRecommendations(pool, requesterId, query = {}) {
  const requesterUuid = uuid(requesterId, "userId");
  const mode = typeof query.mode === "string" && query.mode ? query.mode : "recommended";
  if (!recommendationModes.has(mode)) {
    throw new HttpError(400, "invalid_recommendation_mode", "Mode must be recommended, social, or opportunities.");
  }

  const limitRaw = query.limit === undefined
    ? (mode === "recommended" ? CANDIDATE_LIMITS.defaultDiscoverBatch : CANDIDATE_LIMITS.defaultDashboardBatch)
    : Number(query.limit);
  if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > CANDIDATE_LIMITS.maxPageLimit) {
    throw new HttpError(400, "invalid_pagination", `limit must be between 1 and ${CANDIDATE_LIMITS.maxPageLimit}.`);
  }

  const cursor = decodeCursor(query.cursor);
  const search = queryText(query, "search");
  const regCategory = categoryFilter(query.registrationCategory);
  const professionalCategory = queryText(query, "professionalCategory");
  const location = queryText(query, "location");
  const taluka = queryText(query, "taluka");
  const lookingFor = queryText(query, "lookingFor");

  const requester = await getRequesterProfile(pool, requesterUuid);
  if (!requester) {
    throw new HttpError(404, "profile_not_found", "Application profile not found.");
  }

  const hasExplicitFilters = Boolean(search || regCategory || professionalCategory || location || taluka || lookingFor);
  const params = [requesterUuid];
  const filterClauses = [
    "u.id <> $1",
    "(u.role = 'GENERAL_MEMBER' OR u.role = 'SYSTEM_ADMIN')",
    "u.status = 'ACTIVE'",
    "p.profile_visibility->>'profile' = 'true'",
    `NOT EXISTS (
      SELECT 1 FROM connections ex
       WHERE LEAST(ex.requester_id, ex.recipient_id) = LEAST(u.id, $1::uuid)
         AND GREATEST(ex.requester_id, ex.recipient_id) = GREATEST(u.id, $1::uuid)
         AND ex.status IN ('PENDING', 'ACCEPTED')
    )`,
  ];

  if (search) {
    params.push(`%${search}%`);
    filterClauses.push(`(
      p.full_name ILIKE $${params.length}
      OR p.current_city ILIKE $${params.length}
      OR (p.profile_visibility->>'professional' = 'true' AND (
        pp.designation ILIKE $${params.length}
        OR pp.organization ILIKE $${params.length}
        OR pp.skills ILIKE $${params.length}
        OR bp.business_name ILIKE $${params.length}
        OR bc.name ILIKE $${params.length}
      ))
    )`);
  }
  if (regCategory) {
    params.push(regCategory);
    filterClauses.push(`p.registration_category = $${params.length}`);
  }
  if (professionalCategory) {
    params.push(`%${professionalCategory}%`);
    filterClauses.push(`p.profile_visibility->>'professional' = 'true'
      AND (pp.professional_category ILIKE $${params.length}
        OR pp.skills ILIKE $${params.length}
        OR bp.business_name ILIKE $${params.length}
        OR bc.name ILIKE $${params.length})`);
  }
  if (location) {
    params.push(`%${location}%`);
    filterClauses.push(`(p.current_city ILIKE $${params.length}
      OR p.district ILIKE $${params.length}
      OR p.village ILIKE $${params.length}
      OR p.taluka ILIKE $${params.length})`);
  }
  if (taluka) {
    params.push(`%${taluka}%`);
    filterClauses.push(`(p.taluka ILIKE $${params.length} OR p.district ILIKE $${params.length})`);
  }
  if (lookingFor) {
    params.push(`%${lookingFor}%`);
    filterClauses.push(`(p.interests ILIKE $${params.length}
      OR (p.profile_visibility->>'professional' = 'true' AND pp.skills ILIKE $${params.length}))`);
  }

  let candidateSql;
  if (hasExplicitFilters) {
    params.push(CANDIDATE_LIMITS.maxCandidates);
    candidateSql = `
      WITH my_connections AS (
        SELECT CASE WHEN c.requester_id = $1 THEN c.recipient_id ELSE c.requester_id END AS peer_id
          FROM connections c
         WHERE (c.requester_id = $1 OR c.recipient_id = $1) AND c.status = 'ACCEPTED'
      ),
      my_events AS (
        SELECT er.event_id
          FROM event_registrations er
         WHERE er.user_id = $1 AND er.status IN ('REGISTERED', 'ATTENDED')
      ),
      candidate_ids AS (
        SELECT u.id
          FROM users u
          JOIN profiles p ON p.id = u.id
          LEFT JOIN student_profiles sp ON sp.user_id = u.id
          LEFT JOIN professional_profiles pp ON pp.user_id = u.id
          LEFT JOIN business_profiles bp ON bp.user_id = u.id
          LEFT JOIN business_categories bc ON bc.id = bp.category_id
         WHERE ${filterClauses.join(" AND ")}
         ORDER BY p.profile_completion_percent DESC, u.created_at DESC, u.id ASC
         LIMIT $${params.length}
      )
    `;
  } else {
    const cityLower = normalizeText(requester.current_city);
    const districtLower = normalizeText(requester.district);
    const talukaLower = normalizeText(requester.taluka);
    const collegeLower = normalizeText(requester.college_institution);
    const profCatLower = normalizeText(requester.professional_category);
    const reqCatId = requester.category_id || null;
    const reqRegCat = normalizeText(requester.registration_category) || "other";

    params.push(
      CANDIDATE_LIMITS.poolPerSignal, // $2
      cityLower,                      // $3
      districtLower,                  // $4
      talukaLower,                    // $5
      collegeLower,                   // $6
      reqCatId,                       // $7
      profCatLower,                   // $8
      reqRegCat,                      // $9
      CANDIDATE_LIMITS.maxCandidates  // $10
    );

    const baseEligibility = filterClauses.join(" AND ");
    candidateSql = `
      WITH my_connections AS (
        SELECT CASE WHEN c.requester_id = $1 THEN c.recipient_id ELSE c.requester_id END AS peer_id
          FROM connections c
         WHERE (c.requester_id = $1 OR c.recipient_id = $1) AND c.status = 'ACCEPTED'
      ),
      my_events AS (
        SELECT er.event_id
          FROM event_registrations er
         WHERE er.user_id = $1 AND er.status IN ('REGISTERED', 'ATTENDED')
      ),
      pool_mutual AS (
        SELECT c2.peer_id AS id
          FROM (
            SELECT CASE WHEN c.requester_id = mc.peer_id THEN c.recipient_id ELSE c.requester_id END AS peer_id
              FROM connections c
              JOIN my_connections mc ON (c.requester_id = mc.peer_id OR c.recipient_id = mc.peer_id)
             WHERE c.status = 'ACCEPTED'
          ) c2
         GROUP BY c2.peer_id
         ORDER BY COUNT(*) DESC
         LIMIT $2
      ),
      pool_location AS (
        SELECT p.id
          FROM profiles p
         WHERE ($3 <> '' AND LOWER(p.current_city) = $3)
            OR ($4 <> '' AND LOWER(p.district) = $4)
            OR ($5 <> '' AND LOWER(p.taluka) = $5)
         LIMIT $2
      ),
      pool_education AS (
        SELECT sp.user_id AS id
          FROM student_profiles sp
         WHERE $6 <> '' AND LOWER(sp.college_institution) = $6
         LIMIT $2
      ),
      pool_sector AS (
        SELECT u.id
          FROM users u
          JOIN profiles p ON p.id = u.id
          LEFT JOIN business_profiles bp ON bp.user_id = u.id
          LEFT JOIN professional_profiles pp ON pp.user_id = u.id
         WHERE ($7::uuid IS NOT NULL AND bp.category_id = $7::uuid)
            OR ($8 <> '' AND LOWER(pp.professional_category) = $8)
            OR p.registration_category = $9
         LIMIT $2
      ),
      pool_events AS (
        SELECT DISTINCT er.user_id AS id
          FROM event_registrations er
          JOIN my_events me ON me.event_id = er.event_id
         WHERE er.status IN ('REGISTERED', 'ATTENDED')
         LIMIT $2
      ),
      pool_fallback AS (
        SELECT u.id
          FROM users u
          JOIN profiles p ON p.id = u.id
         WHERE u.status = 'ACTIVE'
           AND (u.role = 'GENERAL_MEMBER' OR u.role = 'SYSTEM_ADMIN')
           AND p.profile_visibility->>'profile' = 'true'
         ORDER BY p.profile_completion_percent DESC, u.updated_at DESC, u.id ASC
         LIMIT $2
      ),
      merged_pool AS (
        SELECT id FROM pool_mutual
        UNION
        SELECT id FROM pool_location
        UNION
        SELECT id FROM pool_education
        UNION
        SELECT id FROM pool_sector
        UNION
        SELECT id FROM pool_events
        UNION
        SELECT id FROM pool_fallback
      ),
      candidate_ids AS (
        SELECT u.id
          FROM merged_pool mp
          JOIN users u ON u.id = mp.id
          JOIN profiles p ON p.id = u.id
         WHERE ${baseEligibility}
         ORDER BY p.profile_completion_percent DESC, u.id ASC
         LIMIT $10
      )
    `;
  }

  const enrichmentQuery = `
    ${candidateSql},
    mutual_counts AS (
      SELECT cand_id, COUNT(*)::int AS mutual_count
        FROM (
          SELECT CASE WHEN c.requester_id = mc.peer_id THEN c.recipient_id ELSE c.requester_id END AS cand_id
            FROM connections c
            JOIN my_connections mc ON (c.requester_id = mc.peer_id OR c.recipient_id = mc.peer_id)
           WHERE c.status = 'ACCEPTED'
        ) edges
        JOIN candidate_ids ci ON ci.id = edges.cand_id
       GROUP BY cand_id
    ),
    shared_event_counts AS (
      SELECT er.user_id AS cand_id, COUNT(DISTINCT er.event_id)::int AS shared_event_count
        FROM event_registrations er
        JOIN my_events me ON me.event_id = er.event_id
        JOIN candidate_ids ci ON ci.id = er.user_id
       WHERE er.status IN ('REGISTERED', 'ATTENDED')
       GROUP BY er.user_id
    ),
    activity_signals AS (
      SELECT ci.id AS cand_id,
             (
               COALESCE((SELECT COUNT(*) FROM event_registrations er
                          WHERE er.user_id = ci.id AND er.status IN ('REGISTERED', 'ATTENDED')
                            AND er.created_at >= NOW() - INTERVAL '45 days'), 0) * 2 +
               COALESCE((SELECT COUNT(*) FROM jobs j
                          WHERE j.posted_by = ci.id AND j.created_at >= NOW() - INTERVAL '60 days'), 0) * 3 +
               COALESCE((SELECT COUNT(*) FROM announcements a
                          WHERE a.created_by = ci.id AND a.status = 'PUBLISHED'
                            AND a.published_at >= NOW() - INTERVAL '60 days'), 0) * 2 +
               COALESCE((SELECT COUNT(*) FROM job_applications ja
                          WHERE ja.applicant_id = ci.id AND ja.created_at >= NOW() - INTERVAL '45 days'), 0)
             )::int AS activity_points
        FROM candidate_ids ci
    )
    SELECT u.id AS member_id, u.created_at AS joined_at,
           p.full_name, p.registration_category, p.village, p.taluka, p.district, p.current_city,
           p.biography, p.interests, p.profile_visibility, p.email, p.whatsapp_mobile,
           p.profile_completion_percent, p.updated_at AS profile_updated_at,
           (SELECT f.id FROM files f
              WHERE f.entity_type = 'PROFILE_IMAGE' AND f.entity_id = p.id
              ORDER BY f.created_at DESC LIMIT 1) AS profile_image_file_id,
           sp.college_institution, sp.course_degree, sp.branch_department, sp.class_year,
           pp.designation, pp.organization, pp.professional_category, pp.experience, pp.skills,
           bp.business_name, bp.business_description, bp.website, bc.name AS business_category,
           NULL::text AS connection_status,
           COALESCE(mc.mutual_count, 0) AS mutual_count,
           COALESCE(sec.shared_event_count, 0) AS shared_event_count,
           (COALESCE(act.activity_points, 0) + CASE WHEN p.updated_at >= NOW() - INTERVAL '30 days' THEN 2 ELSE 0 END)::int AS recent_activity_points
      FROM candidate_ids ci
      JOIN users u ON u.id = ci.id
      JOIN profiles p ON p.id = u.id
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      LEFT JOIN professional_profiles pp ON pp.user_id = u.id
      LEFT JOIN business_profiles bp ON bp.user_id = u.id
      LEFT JOIN business_categories bc ON bc.id = bp.category_id
      LEFT JOIN mutual_counts mc ON mc.cand_id = u.id
      LEFT JOIN shared_event_counts sec ON sec.cand_id = u.id
      LEFT JOIN activity_signals act ON act.cand_id = u.id
  `;

  const { rows: candidateRows } = await pool.query(enrichmentQuery, params);
  const ranked = rankCandidates(requester, candidateRows, { mode, search });

  const filteredByCursor = cursor
    ? ranked.filter(
        (item) =>
          item.finalScore < cursor.score ||
          (item.finalScore === cursor.score && item.row.member_id > cursor.memberId)
      )
    : ranked;

  const pageItems = filteredByCursor.slice(0, limitRaw);
  const hasMore = filteredByCursor.length > limitRaw;
  const nextCursor = hasMore ? encodeCursor(pageItems[pageItems.length - 1]) : null;

  const data = pageItems.map((item) => ({
    ...publicProfile(item.row),
    social_score: item.scores.socialScore,
    professional_score: item.scores.professionalScore,
    hybrid_score: item.scores.hybridScore,
    match_percentage: item.matchPercentage,
    recommendation_reason: item.reason,
  }));

  return {
    data,
    nextCursor,
    hasMore,
    meta: {
      mode,
      totalCandidates: ranked.length,
    },
  };
}

module.exports = {
  computeCandidateProfessionalCompleteness,
  computeEducationHierarchyScore,
  computeExpertiseScore,
  computeLocationHierarchyScore,
  computeSearchRelevance,
  computeSectorAndRoleRelevance,
  decodeCursor,
  encodeCursor,
  extractSectors,
  getMemberRecommendations,
  jaccardSimilarity,
  parseExperienceYears,
  rankCandidates,
  scoreCandidatePair,
  tokenizeAttributes,
};
