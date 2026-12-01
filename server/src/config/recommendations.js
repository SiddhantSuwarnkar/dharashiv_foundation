/**
 * Central configuration for the Dharashiv Foundation Hybrid Recommendation Engine.
 * Weights and category relationships are kept here so product tuning does not
 * require touching core ranking logic.
 */

const SOCIAL_WEIGHTS = Object.freeze({
  mutualConnections: 0.30,
  locationHierarchy: 0.20,
  collegeMatch: 0.15,
  commonInterests: 0.15,
  professionIndustry: 0.10,
  sharedEvents: 0.05,
  recentActivity: 0.05,
});

const PROFESSIONAL_WEIGHTS = Object.freeze({
  industryRelevance: 0.35,
  expertiseExperience: 0.25,
  complementarySkills: 0.15,
  communityActivity: 0.10,
  profileCompleteness: 0.10,
  mutualProfessionalConnections: 0.05,
});

const DISCOVER_WEIGHTS = Object.freeze({
  social: 0.50,
  professional: 0.50,
});

const CANDIDATE_LIMITS = Object.freeze({
  poolPerSignal: 150,
  maxCandidates: 500,
  defaultDashboardBatch: 12,
  defaultDiscoverBatch: 24,
  maxPageLimit: 50,
});

const NORMALIZATION_CAPS = Object.freeze({
  mutualConnectionsLogBase: 10,
  mutualProfessionalLogBase: 8,
  sharedEventsLogBase: 3,
  experienceYearsLogBase: 15,
  recentActivityMaxPoints: 10,
  overlapSocialThreshold: 0.45,
  overlapPenalty: 0.10,
  diversityPenaltyStep: 0.025,
});

/**
 * Canonical sector taxonomy & cross-domain complementary mappings.
 * Keys and values represent normalized sector slugs.
 */
const SECTOR_RELATIONS = Object.freeze({
  construction: ["real estate", "architecture", "civil engineering", "infrastructure", "manufacturing", "energy", "professional services"],
  "real estate": ["construction", "finance", "architecture", "civil engineering", "professional services"],
  technology: ["software", "it", "media", "education", "finance", "professional services", "engineering"],
  agriculture: ["food", "logistics", "retail", "energy", "manufacturing", "social"],
  food: ["agriculture", "hospitality", "retail", "logistics", "manufacturing"],
  healthcare: ["beauty", "education", "social", "pharma", "biotech", "research"],
  finance: ["professional services", "real estate", "retail", "technology", "legal", "accounting"],
  "professional services": ["finance", "legal", "construction", "technology", "real estate", "manufacturing"],
  manufacturing: ["automobile", "textile", "logistics", "construction", "retail", "engineering"],
  education: ["technology", "healthcare", "social", "professional services", "research"],
  logistics: ["retail", "manufacturing", "agriculture", "automobile", "food"],
  hospitality: ["food", "real estate", "media", "beauty", "retail"],
  retail: ["food", "textile", "agriculture", "logistics", "finance", "manufacturing"],
  media: ["technology", "hospitality", "education", "retail", "professional services"],
  textile: ["manufacturing", "retail", "beauty", "logistics"],
  beauty: ["healthcare", "hospitality", "retail", "textile"],
  automobile: ["manufacturing", "logistics", "energy", "retail"],
  energy: ["construction", "manufacturing", "agriculture", "technology", "automobile"],
  social: ["education", "healthcare", "agriculture", "government"],
});

/**
 * Keyword aliases mapping user-entered titles, degrees, skills, and business
 * descriptions onto canonical sector slugs so cross-role matching works
 * naturally (e.g., "Architect" / "Civil Engineer" <-> "Construction & Infrastructure").
 */
const SECTOR_KEYWORDS = Object.freeze({
  construction: ["construction", "infrastructure", "builder", "contractor", "architect", "architecture", "civil", "structural", "interior"],
  "real estate": ["real estate", "property", "housing", "realtor", "land", "broker"],
  technology: ["technology", "software", "developer", "engineer", "computer", "data", "ai", "cloud", "web", "app", "cyber", "cs", "mca", "bca", "btech"],
  agriculture: ["agriculture", "agri", "farming", "farm", "dairy", "horticulture", "seed", "crop", "irrigation"],
  food: ["food", "beverage", "catering", "restaurant", "bakery", "hotel", "agro processing", "snacks"],
  healthcare: ["health", "medical", "doctor", "pharma", "clinic", "hospital", "nursing", "dental", "physio", "biotech"],
  finance: ["finance", "accounting", "ca", "chartered accountant", "tax", "banking", "investment", "audit", "insurance"],
  "professional services": ["advocate", "law", "legal", "consultant", "consulting", "advisory", "hr", "management", "ca"],
  manufacturing: ["manufacturing", "factory", "industrial", "production", "machinery", "steel", "packaging", "mechanical"],
  education: ["education", "teacher", "professor", "college", "institute", "coaching", "edtech", "trainer", "academic"],
  logistics: ["transport", "logistics", "fleet", "supply chain", "courier", "warehousing", "cargo"],
  hospitality: ["hospitality", "tourism", "travel", "resort", "event management", "hotel"],
  retail: ["retail", "trading", "kirana", "grocery", "store", "wholesale", "ecommerce", "distributor", "merchant"],
  media: ["media", "creative", "design", "marketing", "branding", "digital marketing", "advertising", "video", "content"],
  textile: ["textile", "garment", "apparel", "fashion", "tailor", "fabric", "weaving"],
  beauty: ["beauty", "wellness", "salon", "fitness", "yoga", "ayurveda", "spa"],
  automobile: ["automobile", "auto", "ev", "garage", "motors", "dealership", "spare parts"],
  energy: ["energy", "solar", "renewable", "power", "electrical", "wind"],
  social: ["ngo", "social", "foundation", "charity", "welfare", "community development", "trust"],
});

/**
 * Role affinity multipliers for Opportunities mode based on requester role
 * paired with candidate registration_category.
 */
const ROLE_OPPORTUNITY_AFFINITY = Object.freeze({
  business: {
    business: 1.0,
    professional: 0.90,
    freelancer: 0.80,
    government: 0.72,
    other: 0.55,
    student: 0.35,
  },
  student: {
    professional: 1.0,
    business: 0.95,
    government: 0.88,
    freelancer: 0.75,
    other: 0.55,
    student: 0.40,
  },
  professional: {
    professional: 1.0,
    business: 0.92,
    government: 0.85,
    freelancer: 0.78,
    other: 0.55,
    student: 0.38,
  },
  government: {
    government: 0.95,
    professional: 0.92,
    business: 0.88,
    other: 0.65,
    freelancer: 0.60,
    student: 0.45,
  },
  freelancer: {
    business: 1.0,
    professional: 0.92,
    freelancer: 0.82,
    other: 0.60,
    government: 0.55,
    student: 0.35,
  },
  other: {
    business: 0.90,
    professional: 0.90,
    government: 0.80,
    freelancer: 0.78,
    other: 0.65,
    student: 0.50,
  },
});

const SENIORITY_KEYWORDS = Object.freeze([
  "founder", "co-founder", "ceo", "director", "managing", "owner", "proprietor",
  "partner", "principal", "chief", "vp", "head", "lead", "senior", "manager",
  "architect", "advocate", "doctor", "professor", "chartered accountant",
]);

module.exports = {
  CANDIDATE_LIMITS,
  DISCOVER_WEIGHTS,
  NORMALIZATION_CAPS,
  PROFESSIONAL_WEIGHTS,
  ROLE_OPPORTUNITY_AFFINITY,
  SECTOR_KEYWORDS,
  SECTOR_RELATIONS,
  SENIORITY_KEYWORDS,
  SOCIAL_WEIGHTS,
};
