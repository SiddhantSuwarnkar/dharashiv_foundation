const assert = require("node:assert/strict");
const http = require("node:http");
const { test } = require("node:test");
const express = require("express");
const membersController = require("../src/controllers/members");
const membersRouter = require("../src/routes/members");
const { createAuthorizationMiddleware } = require("../src/middleware/auth");
const { handleError } = require("../src/lib/errors");
const {
  computeEducationHierarchyScore,
  computeExpertiseScore,
  computeLocationHierarchyScore,
  computeSectorAndRoleRelevance,
  decodeCursor,
  encodeCursor,
  getMemberRecommendations,
  jaccardSimilarity,
  rankCandidates,
  scoreCandidatePair,
} = require("../src/services/recommendations");

const DEFAULT_VISIBILITY = {
  profile: true,
  email: false,
  phone: true,
  professional: true,
  education: true,
  biography: true,
  interests: true,
};

function makeUuid(index) {
  const hex = index.toString(16).padStart(12, "0");
  return `00000000-0000-4000-8000-${hex}`;
}

function makeMember(overrides = {}, index = 1) {
  return {
    member_id: overrides.member_id || makeUuid(index),
    role: "GENERAL_MEMBER",
    full_name: `Member ${index}`,
    registration_category: "professional",
    village: null,
    taluka: null,
    district: null,
    current_city: null,
    email: `member${index}@example.com`,
    phone: `980000${String(index).padStart(4, "0")}`,
    profile_photo_url: null,
    biography: null,
    interests: null,
    looking_for: null,
    profile_completion_percent: 60,
    profile_visibility: { ...DEFAULT_VISIBILITY },
    created_at: "2026-01-01T00:00:00Z",
    college_institution: null,
    course_degree: null,
    branch_department: null,
    class_year: null,
    designation: null,
    organization: null,
    professional_category: null,
    experience: null,
    skills: null,
    resume_url: null,
    category_id: null,
    business_type: null,
    business_name: null,
    business_description: null,
    website: null,
    business_category: null,
    mutual_connections_count: 0,
    shared_events_count: 0,
    activity_days_ago: 120,
    activity_count_30d: 0,
    ...overrides,
  };
}

function fakePool(queryHandler) {
  const queries = [];
  return {
    queries,
    async query(sql, values) {
      queries.push({ sql, values });
      return queryHandler(sql, values);
    },
  };
}

test("social hierarchies and Jaccard scoring satisfy monotonic ordering and zero-inflation rules", () => {
  const requester = makeMember({
    member_id: makeUuid(1),
    village: "Ter",
    taluka: "Dharashiv",
    district: "Dharashiv",
    current_city: "Pune",
    college_institution: "COEP Technological University",
    course_degree: "B.Tech",
    branch_department: "Civil Engineering",
    interests: "Entrepreneurship, Startups, Real Estate",
    skills: "AutoCAD, Project Management",
  }, 1);

  const exactTown = makeMember({ village: "Ter", taluka: "Dharashiv", district: "Dharashiv", current_city: "Pune" }, 2);
  const sameCity = makeMember({ village: "Other", taluka: "Tuljapur", district: "Dharashiv", current_city: "Pune" }, 3);
  const sameTaluka = makeMember({ taluka: "Dharashiv", district: "Dharashiv", current_city: "Mumbai" }, 4);
  const sameDistrict = makeMember({ taluka: "Omerga", district: "Dharashiv", current_city: "Mumbai" }, 5);
  const unrelatedLoc = makeMember({ taluka: "Baramati", district: "Pune", current_city: "Nashik" }, 6);

  const lExact = computeLocationHierarchyScore(requester, exactTown).score;
  const lCity = computeLocationHierarchyScore(requester, sameCity).score;
  const lTaluka = computeLocationHierarchyScore(requester, sameTaluka).score;
  const lDistrict = computeLocationHierarchyScore(requester, sameDistrict).score;
  const lNone = computeLocationHierarchyScore(requester, unrelatedLoc).score;

  assert.ok(lExact > lCity && lCity > lTaluka && lTaluka > lDistrict && lDistrict > lNone);
  assert.equal(lNone, 0);

  const eduBoth = makeMember({ college_institution: "COEP Technological University", branch_department: "Civil Engineering" }, 7);
  const eduCollege = makeMember({ college_institution: "COEP Technological University", branch_department: "Mechanical" }, 8);
  const eduBranch = makeMember({ college_institution: "VJTI Mumbai", branch_department: "Civil Engineering" }, 9);
  const eduNone = makeMember({ college_institution: "MIT", branch_department: "Music" }, 10);

  const eBoth = computeEducationHierarchyScore(requester, eduBoth).score;
  const eCollege = computeEducationHierarchyScore(requester, eduCollege).score;
  const eBranch = computeEducationHierarchyScore(requester, eduBranch).score;
  const eNone = computeEducationHierarchyScore(requester, eduNone).score;

  assert.ok(eBoth > eCollege && eCollege > eBranch && eBranch > eNone);
  assert.equal(eNone, 0);

  // Empty sets return 0 (no zero-inflation)
  assert.equal(jaccardSimilarity(new Set(), new Set()), 0);
  assert.equal(jaccardSimilarity(new Set(["a"]), new Set()), 0);
  assert.equal(jaccardSimilarity(new Set(["a", "b"]), new Set(["b", "c"])), 1 / 3);
});

test("mutual connections apply logarithmic normalization so super-connectors do not dominate", () => {
  const requester = makeMember({
    member_id: makeUuid(1),
    current_city: "Pune",
    taluka: "Dharashiv",
    district: "Dharashiv",
    college_institution: "COEP",
    interests: "Startups, Construction, Sustainability",
  }, 1);

  // Well-matched local classmate with 4 mutual connections
  const wellMatched = makeMember({
    current_city: "Pune",
    taluka: "Dharashiv",
    district: "Dharashiv",
    college_institution: "COEP",
    interests: "Startups, Construction",
    mutual_connections_count: 4,
  }, 2);

  // Super-connector with 500 mutuals but zero shared location/college/interests
  const superConnector = makeMember({
    current_city: "Delhi",
    taluka: "Noida",
    district: "NCR",
    college_institution: "DU",
    interests: "Culinary Arts",
    mutual_connections_count: 500,
  }, 3);

  const sWell = scoreCandidatePair(requester, wellMatched).socialScore;
  const sSuper = scoreCandidatePair(requester, superConnector).socialScore;
  assert.ok(sWell > sSuper, `Expected balanced peer (${sWell}) to outscore zero-context super-connector (${sSuper})`);
});

test("opportunities engine adapts by role, uses complementary sectors, and never confuses connections with expertise", () => {
  // Case A: Construction business owner -> recommends Architect / Civil Engineer above unrelated retail & student
  const builder = makeMember({
    member_id: makeUuid(1),
    registration_category: "business",
    business_category: "Construction & Infrastructure",
    business_type: "Civil Contractor",
    business_description: "Commercial concrete buildings and infrastructure",
    skills: "Construction, Contracting, Procurement",
  }, 1);

  const architect = makeMember({
    member_id: makeUuid(2),
    registration_category: "professional",
    designation: "Principal Architect",
    professional_category: "Architecture & Urban Design",
    experience: "10 years",
    skills: "Architecture, Structural Design, AutoCAD",
    profile_completion_percent: 85,
  }, 2);

  const unrelatedRetail = makeMember({
    member_id: makeUuid(3),
    registration_category: "business",
    business_category: "Beauty & Wellness",
    business_type: "Salon",
    business_description: "Hair and skin care",
    mutual_connections_count: 250, // high connections should NOT inflate expertise or rank above architect
  }, 3);

  const sArch = scoreCandidatePair(builder, architect);
  const sRetail = scoreCandidatePair(builder, unrelatedRetail);

  assert.ok(sArch.professionalScore > sRetail.professionalScore);
  assert.ok(
    computeExpertiseScore(architect) > computeExpertiseScore(unrelatedRetail),
    "High connection count must not inflate expertise score"
  );
  assert.ok(
    computeSectorAndRoleRelevance(builder, architect).professionalIndustryScore >= 0.7,
    "Construction owner should get high complementary sector relevance for Architect"
  );

  // Case B: Student -> recommends experienced mentors/professionals/founders above unestablished students
  const student = makeMember({
    member_id: makeUuid(10),
    registration_category: "student",
    college_institution: "COEP",
    course_degree: "B.Tech",
    branch_department: "Computer Science",
    interests: "Software Engineering, AI, SaaS",
    skills: "TypeScript, React, Python",
  }, 10);

  const techFounder = makeMember({
    member_id: makeUuid(11),
    registration_category: "business",
    business_category: "Technology & IT",
    business_name: "Dharashiv Cloud Labs",
    business_description: "Enterprise SaaS and AI platforms",
    skills: "Software Engineering, Architecture, Startups",
    profile_completion_percent: 90,
  }, 11);

  const anotherFreshman = makeMember({
    member_id: makeUuid(12),
    registration_category: "student",
    college_institution: "COEP",
    course_degree: "B.Tech",
    branch_department: "Computer Science",
    interests: "Software Engineering, AI, SaaS",
    skills: "TypeScript, React, Python",
    profile_completion_percent: 40,
  }, 12);

  const mentorScore = scoreCandidatePair(student, techFounder).professionalScore;
  const peerScore = scoreCandidatePair(student, anotherFreshman).professionalScore;
  assert.ok(mentorScore > peerScore, `Student opportunities should favor tech founder (${mentorScore}) over freshman peer (${peerScore})`);
});

test("Discover ranking balances 0.5 social + 0.5 professional and prioritizes name search relevance", () => {
  const requester = makeMember({
    member_id: makeUuid(1),
    current_city: "Pune",
    taluka: "Dharashiv",
    district: "Dharashiv",
    registration_category: "professional",
    designation: "Software Engineer",
    skills: "React, Node.js, PostgreSQL",
  }, 1);

  const targetExact = makeMember({
    member_id: makeUuid(2),
    full_name: "Rohan Deshmukh",
    current_city: "Mumbai",
    skills: "Accounting",
  }, 2);

  const targetNonExact = makeMember({
    member_id: makeUuid(3),
    full_name: "Amit Kulkarni",
    current_city: "Pune",
    taluka: "Dharashiv",
    district: "Dharashiv",
    skills: "React, Node.js, PostgreSQL",
    experience: "8 years",
    organization: "Tech Corp (with Rohan)",
  }, 3);

  const scores = scoreCandidatePair(requester, targetNonExact);
  assert.equal(
    scores.hybridScore,
    Number((0.5 * scores.socialScore + 0.5 * scores.professionalScore).toFixed(6))
  );

  const searchRanked = rankCandidates(requester, [targetNonExact, targetExact], {
    mode: "recommended",
    search: "Rohan",
  });
  assert.equal(searchRanked[0].row.member_id, targetExact.member_id, "Name prefix match must rank ahead of secondary description match");
});

test("recommendations respect privacy visibility, exclude connected members, and serve valid HTTP + cursor pagination", async () => {
  const requesterId = makeUuid(1);
  const candidateRows = [];
  for (let i = 2; i <= 31; i += 1) {
    candidateRows.push(makeMember({
      member_id: makeUuid(i),
      full_name: `Candidate ${i}`,
      current_city: i % 2 === 0 ? "Pune" : "Dharashiv",
      taluka: "Dharashiv",
      district: "Dharashiv",
      college_institution: "COEP",
      branch_department: "Computer",
      designation: "Senior Developer",
      experience: "6 years",
      skills: "React, Node.js",
      interests: "Tech, Startups",
      mutual_connections_count: i % 5,
      profile_visibility: i === 2
        ? { ...DEFAULT_VISIBILITY, education: false, professional: false, email: false }
        : { ...DEFAULT_VISIBILITY },
    }, i));
  }

  let executedStage1Sql = "";
  const pool = fakePool((sql) => {
    if (sql.includes("SELECT id, role, status") && sql.includes("WHERE supabase_uid = $1")) {
      return { rows: [{ id: requesterId, role: "GENERAL_MEMBER", status: "ACTIVE" }] };
    }
    if (sql.includes("FROM users u") && sql.includes("WHERE u.id = $1")) {
      return { rows: [makeMember({ member_id: requesterId, current_city: "Pune", taluka: "Dharashiv", district: "Dharashiv", college_institution: "COEP", branch_department: "Computer", skills: "React, Node.js", interests: "Tech, Startups" }, 1)] };
    }
    executedStage1Sql = sql;
    return { rows: candidateRows };
  });

  // Fetch all 30 candidates across consecutive pages of 12 via cursor
  const collectedIds = [];
  let cursor = null;
  let pageCount = 0;
  do {
    const page = await getMemberRecommendations(pool, requesterId, {
      mode: "social",
      limit: "12",
      ...(cursor ? { cursor } : {}),
    });
    pageCount += 1;
    for (const item of page.data) {
      collectedIds.push(item.member_id);
      if (item.member_id === makeUuid(2)) {
        // Privacy verification: hidden education/professional attributes must not leak
        assert.equal(item.education, null);
        assert.equal(item.professional_profile, null);
        assert.ok(
          !item.recommendation_reason.includes("COEP") && !item.recommendation_reason.includes("Senior Developer"),
          `Hidden fields leaked in recommendation_reason: ${item.recommendation_reason}`
        );
      }
    }
    cursor = page.nextCursor;
  } while (cursor);

  assert.equal(pageCount, 3); // 12 + 12 + 6
  assert.equal(collectedIds.length, 30);
  assert.equal(new Set(collectedIds).size, 30, "Cursor pagination must produce zero duplicates");
  assert.match(executedStage1Sql, /status IN \('PENDING', 'ACCEPTED'\)/);
  assert.match(executedStage1Sql, /p\.profile_visibility->>'profile' = 'true'/);

  // Express route ordering check: /recommendations must precede /:memberId
  const routePaths = membersRouter.stack.filter((layer) => layer.route).map((layer) => layer.route.path);
  assert.ok(
    routePaths.indexOf("/recommendations") !== -1 &&
      routePaths.indexOf("/recommendations") < routePaths.indexOf("/:memberId"),
    `Expected /recommendations before /:memberId in router stack, got: ${routePaths.join(", ")}`
  );

  // Express HTTP endpoint check (authorizeRoles + controller + service + error handler)
  const { authorizeRoles } = createAuthorizationMiddleware(pool);
  const testMembersRouter = express.Router();
  testMembersRouter.use(authorizeRoles("GENERAL_MEMBER", "SYSTEM_ADMIN"));
  testMembersRouter.get("/recommendations", membersController.recommendations);

  const app = express();
  app.locals.databasePool = pool;
  app.use((req, _res, next) => {
    req.user = { id: "supabase-uid-1" };
    next();
  });
  app.use("/api/members", testMembersRouter);
  app.use(handleError);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    const okRes = await fetch(`http://127.0.0.1:${port}/api/members/recommendations?mode=social&limit=12`);
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.data.length, 12);
    assert.equal(body.hasMore, true);
    assert.ok(body.nextCursor);
    assert.equal(body.meta.mode, "social");

    const badModeRes = await fetch(`http://127.0.0.1:${port}/api/members/recommendations?mode=bogus`);
    assert.equal(badModeRes.status, 400);

    const badCursorRes = await fetch(`http://127.0.0.1:${port}/api/members/recommendations?cursor=not-valid`);
    assert.equal(badCursorRes.status, 400);

    // Check cursor encode/decode roundtrip & validation
    const sample = { row: { member_id: makeUuid(9) }, finalScore: 0.7251 };
    const encoded = encodeCursor(sample);
    assert.deepEqual(decodeCursor(encoded), { score: 0.7251, memberId: makeUuid(9) });
    assert.throws(() => decodeCursor("not-valid-base64url"), { status: 400 });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("scalability: ranks 1,000 synthetic diverse candidates across all modes smoothly with strict cursor consistency", () => {
  const cities = ["Pune", "Mumbai", "Dharashiv", "Latur", "Solapur", "Aurangabad", "Nashik"];
  const talukas = ["Dharashiv", "Tuljapur", "Omerga", "Kalamb", "Bhoom", "Paranda", "Washi", "Lohara"];
  const colleges = ["COEP", "VJTI", "SPPU", "Government Polytechnic Dharashiv", "Walchand Sangli", "MIT Pune"];
  const branches = ["Civil Engineering", "Computer Science", "Mechanical", "Commerce", "Architecture", "Agriculture"];
  const sectors = [
    "Construction & Infrastructure",
    "Technology & IT",
    "Manufacturing",
    "Agriculture & Allied",
    "Finance & Accounting",
    "Education",
    "Retail & Trading",
  ];
  const regCats = ["business", "professional", "student", "freelancer", "government"];
  const skillPool = ["React", "AutoCAD", "Project Management", "Accounting", "Supply Chain", "Solar", "Python", "Sales"];

  const requester = makeMember({
    member_id: makeUuid(1),
    registration_category: "business",
    business_category: "Construction & Infrastructure",
    business_type: "Builder & Developer",
    business_description: "Residential housing, roads, and civil contracting",
    current_city: "Pune",
    taluka: "Dharashiv",
    district: "Dharashiv",
    college_institution: "COEP",
    branch_department: "Civil Engineering",
    interests: "Startups, Real Estate, Construction, Sustainability",
    skills: "AutoCAD, Project Management, Procurement",
  }, 1);

  const syntheticPool = [];
  for (let i = 2; i <= 1001; i += 1) {
    const reg = regCats[i % regCats.length];
    const s1 = skillPool[i % skillPool.length];
    const s2 = skillPool[(i + 3) % skillPool.length];
    syntheticPool.push(makeMember({
      member_id: makeUuid(i),
      full_name: `Synthetic Member ${i}`,
      registration_category: reg,
      current_city: cities[i % cities.length],
      taluka: talukas[i % talukas.length],
      district: i % 4 === 0 ? "Pune" : "Dharashiv",
      college_institution: colleges[i % colleges.length],
      branch_department: branches[i % branches.length],
      business_category: reg === "business" ? sectors[i % sectors.length] : null,
      professional_category: reg === "professional" ? sectors[i % sectors.length] : null,
      designation: reg === "professional" ? (i % 5 === 0 ? "Architect" : "Senior Engineer") : null,
      experience: `${(i % 15) + 1} years`,
      skills: `${s1}, ${s2}`,
      interests: i % 3 === 0 ? "Startups, Real Estate" : "Agriculture, Finance",
      mutual_connections_count: i % 20,
      shared_events_count: i % 4,
      activity_days_ago: i % 90,
      activity_count_30d: i % 5,
      profile_completion_percent: 40 + (i % 60),
    }, i));
  }

  for (const mode of ["recommended", "social", "opportunities"]) {
    const start = performance.now();
    const ranked = rankCandidates(requester, syntheticPool, { mode });
    const elapsedMs = performance.now() - start;

    assert.equal(ranked.length, 1000);
    assert.ok(elapsedMs < 350, `Expected 1,000-member ranking (${mode}) < 350ms, got ${elapsedMs.toFixed(1)}ms`);

    // Verify monotonic sort order (finalScore DESC, member_id ASC)
    for (let idx = 1; idx < ranked.length; idx += 1) {
      const prev = ranked[idx - 1];
      const curr = ranked[idx];
      const validOrder =
        prev.finalScore > curr.finalScore ||
        (prev.finalScore === curr.finalScore && prev.row.member_id < curr.row.member_id);
      assert.ok(validOrder, `Non-monotonic order at index ${idx} in mode ${mode}`);
    }
  }
});
