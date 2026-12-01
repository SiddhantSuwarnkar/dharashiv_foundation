import type { ApiPublicMember } from "@/types/api";
import type { Entrepreneur, Role } from "@/types";

/**
 * Converts a backend public member record into the card-ready Entrepreneur model
 * shared across MemberDashboard, AdminDashboard, and MemberDiscoveryPanel.
 */
export function mapPublicMemberToEntrepreneur(member: ApiPublicMember): Entrepreneur {
  const isBusiness = member.registration_category === "business";
  const isStudent = member.registration_category === "student";
  const isProfessional =
    member.registration_category === "professional" ||
    member.registration_category === "government";
  const initials = member.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join("+");
  const avatarUrl = member.profile_image_file_id
    ? `/api/files/${member.profile_image_file_id}`
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(initials || "Member")}&background=FDBA74&color=7C2D12`;

  const skillsList = member.professional_profile?.skills
    ? member.professional_profile.skills.split(",").map((s) => s.trim()).filter(Boolean)
    : ["Networking"];

  const locationStr = member.current_city
    ? `${member.current_city}${member.district ? `, ${member.district}` : ""}`
    : member.district
      ? member.district
      : "Pune, Maharashtra";

  return {
    id: member.member_id,
    name: member.full_name,
    email: member.email || "",
    role: (member.registration_category as Role) || "other",
    membershipType: isBusiness ? "Business / Member" : isStudent ? "Student" : "General Member",
    designation:
      member.professional_profile?.designation ||
      (isStudent ? "Student" : isBusiness ? "Entrepreneur" : isProfessional ? "Professional" : "Member"),
    companyName:
      member.professional_profile?.business_name ||
      member.professional_profile?.organization ||
      member.education?.college_institution ||
      (isStudent ? "Student" : "Self Employed"),
    location: locationStr,
    currentCity: member.current_city || member.district || "Pune",
    district: member.district || member.current_city || "Pune",
    address: {
      village: undefined,
      taluka: member.district || "",
      district: member.district || "",
      currentCity: member.current_city || "",
    },
    profileImage: avatarUrl,
    category:
      member.professional_profile?.business_category ||
      member.professional_profile?.professional_category ||
      (isBusiness ? "Business" : isStudent ? "Education" : "General"),
    businessCategory: member.professional_profile?.business_category || undefined,
    industry: member.professional_profile?.business_category || "General",
    yearsInBusiness: member.professional_profile?.experience || "1 Year",
    description:
      member.biography ||
      member.professional_profile?.business_description ||
      "Community member of Dharashiv Foundation.",
    services: [],
    targetCustomers: [],
    industriesServed: [],
    lookingFor: skillsList.length > 0 ? skillsList : ["Networking"],
    businessNeeds: "",
    phone: member.phone || "",
    verified: true,
    memberSince: new Date(member.joined_at || Date.now()).getFullYear().toString(),
    status: "Active",
    recommendationReason: member.recommendation_reason || undefined,
    matchPercentage: member.match_percentage,
  };
}
