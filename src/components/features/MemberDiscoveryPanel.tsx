"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Filter, Search, X } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { EntrepreneurCard } from "@/components/shared/EntrepreneurCard";
import { MemberCardGridSkeleton } from "@/components/shared/MemberCardGridSkeleton";
import { apiRequest } from "@/lib/api";
import type { ApiPage, ApiPublicMember } from "@/types/api";
import type { Entrepreneur, Role } from "@/types";

function toEntrepreneur(member: ApiPublicMember): Entrepreneur {
  const isBusiness = member.registration_category === "business";
  const isStudent = member.registration_category === "student";
  const isProfessional = member.registration_category === "professional" || member.registration_category === "government";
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
    : "Maharashtra";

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
    currentCity: member.current_city || member.district || "Maharashtra",
    district: member.district || member.current_city || "",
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
  };
}

export function MemberDiscoveryPanel() {
  const { currentUser, connections } = useAppContext();
  const searchParams = useSearchParams();

  const [members, setMembers] = useState<ApiPublicMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState(searchParams?.get("q") || "");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [taluka, setTaluka] = useState("");
  const [lookingFor, setLookingFor] = useState("");
  const [sortBy, setSortBy] = useState("recommended");
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const q = searchParams?.get("q");
    if (q !== null && q !== undefined) {
      setSearch(q);
    }
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    apiRequest<ApiPage<ApiPublicMember>>("/api/members?page=1&limit=50")
      .then((result) => {
        if (active) {
          setMembers(result.data);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load members.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Map real backend members to Entrepreneur models
  const allEntrepreneurs = useMemo(() => {
    return members
      .filter((m) => m.member_id !== currentUser?.id)
      .map(toEntrepreneur);
  }, [members, currentUser?.id]);

  // Derived filter dropdown options from real member data
  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    allEntrepreneurs.forEach((e) => {
      if (e.category) set.add(e.category);
      if (e.businessCategory) set.add(e.businessCategory);
      if (e.role) {
        set.add(e.role.charAt(0).toUpperCase() + e.role.slice(1));
      }
    });
    return Array.from(set).sort();
  }, [allEntrepreneurs]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    allEntrepreneurs.forEach((e) => {
      const loc = e.location?.split(",")[0]?.trim();
      if (loc) set.add(loc);
      if (e.currentCity) set.add(e.currentCity);
    });
    return Array.from(set).sort();
  }, [allEntrepreneurs]);

  const talukaOptions = useMemo(() => {
    const set = new Set<string>();
    allEntrepreneurs.forEach((e) => {
      if (e.address?.taluka) set.add(e.address.taluka);
    });
    return Array.from(set).sort();
  }, [allEntrepreneurs]);

  const lookingForOptions = useMemo(() => {
    const set = new Set<string>();
    allEntrepreneurs.forEach((e) => {
      e.lookingFor?.forEach((item) => {
        if (item) set.add(item);
      });
    });
    return Array.from(set).sort();
  }, [allEntrepreneurs]);

  // Connected member IDs (from context)
  const connectedMemberIds = useMemo(() => {
    return connections
      .filter(
        (c) =>
          c.status === "Connected" &&
          (c.requesterId === currentUser?.id || c.recipientId === currentUser?.id)
      )
      .flatMap((c) => [c.requesterId, c.recipientId]);
  }, [connections, currentUser?.id]);

  // Filtered entrepreneurs
  const filteredEntrepreneurs = useMemo(() => {
    // If there are only a few total members in the database (e.g. <= 3), show all real non-self members so Discover isn't empty!
    // When there are many members and no search, we prioritize members not already connected.
    const isSmallNetwork = allEntrepreneurs.length <= 3;

    let result = allEntrepreneurs.filter((e) => {
      if (isSmallNetwork || search.trim()) return true;
      return !connectedMemberIds.includes(e.id);
    });

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (e) =>
          e.name?.toLowerCase().includes(q) ||
          e.companyName?.toLowerCase().includes(q) ||
          e.category?.toLowerCase().includes(q) ||
          e.designation?.toLowerCase().includes(q) ||
          e.location?.toLowerCase().includes(q) ||
          e.lookingFor?.some((lf) => lf?.toLowerCase().includes(q))
      );
    }

    if (category) {
      const catLower = category.toLowerCase();
      result = result.filter(
        (e) =>
          e.category?.toLowerCase() === catLower ||
          e.businessCategory?.toLowerCase() === catLower ||
          e.role?.toLowerCase() === catLower
      );
    }

    if (location) {
      const locLower = location.toLowerCase();
      result = result.filter(
        (e) =>
          e.location?.toLowerCase().includes(locLower) ||
          e.currentCity?.toLowerCase().includes(locLower)
      );
    }

    if (taluka) {
      result = result.filter((e) => e.address?.taluka === taluka);
    }

    if (lookingFor) {
      result = result.filter((e) => e.lookingFor?.includes(lookingFor));
    }

    switch (sortBy) {
      case "az":
        result.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "za":
        result.sort((a, b) => b.name.localeCompare(a.name));
        break;
      case "newest":
        result.sort((a, b) => Number(b.memberSince || 0) - Number(a.memberSince || 0));
        break;
      case "recommended":
      default:
        // Default ranking
        break;
    }

    return result;
  }, [allEntrepreneurs, connectedMemberIds, search, category, location, taluka, lookingFor, sortBy]);

  const clearFilters = () => {
    setSearch("");
    setCategory("");
    setLocation("");
    setTaluka("");
    setLookingFor("");
    setSortBy("recommended");
  };

  const hasActiveFilters = Boolean(search || category || location || taluka || lookingFor || sortBy !== "recommended");

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6 animate-in fade-in duration-500">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Find Members</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Discover businesses, professionals and potential partners across the network.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Search and Filters Bar */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by entrepreneur, company, service or keyword..."
            className="pl-9 bg-card"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button
          variant="outline"
          onClick={() => setFiltersOpen(!filtersOpen)}
          className={hasActiveFilters ? "border-primary text-primary" : ""}
        >
          <Filter className="mr-2 h-4 w-4" /> Filters
          {hasActiveFilters && <span className="ml-2 flex h-2 w-2 rounded-full bg-primary" />}
        </Button>
      </div>

      {/* Collapsible Filters Card */}
      {filtersOpen && (
        <Card className="p-4 border-dashed bg-muted/20">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Category</label>
              <select
                className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">All Categories</option>
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Location</label>
              <select
                className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  setTaluka("");
                }}
              >
                <option value="">All Locations</option>
                {locationOptions.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>

            {location && talukaOptions.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Taluka</label>
                <select
                  className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
                  value={taluka}
                  onChange={(e) => setTaluka(e.target.value)}
                >
                  <option value="">All Talukas</option>
                  {talukaOptions.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Looking For</label>
              <select
                className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
                value={lookingFor}
                onChange={(e) => setLookingFor(e.target.value)}
              >
                <option value="">Anything</option>
                {lookingForOptions.map((lf) => (
                  <option key={lf} value={lf}>{lf}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Sort By</label>
              <select
                className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="recommended">Recommended</option>
                <option value="newest">Newest Members</option>
                <option value="az">A-Z</option>
                <option value="za">Z-A</option>
              </select>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="mt-4 flex justify-end">
              <Button variant="ghost" size="sm" onClick={clearFilters} className="text-xs text-muted-foreground">
                <X className="mr-1 h-3 w-3" /> Clear Filters
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* Results Count */}
      {!loading && (
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-muted-foreground">
            {filteredEntrepreneurs.length} Entrepreneurs Found
          </p>
        </div>
      )}

      {/* Grid of Entrepreneur Cards or Empty State */}
      {loading ? (
        <MemberCardGridSkeleton className="grid-cols-1 md:grid-cols-2 xl:grid-cols-3" />
      ) : filteredEntrepreneurs.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredEntrepreneurs.map((person) => (
            <EntrepreneurCard key={person.id} entrepreneur={person} />
          ))}
        </div>
      ) : (
        <div className="text-center py-20 border rounded-2xl bg-card border-dashed border-orange-200/60 shadow-sm">
          <div className="mx-auto w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center mb-4">
            <Search className="h-6 w-6 text-primary" />
          </div>
          <h3 className="text-lg font-semibold mb-2">No entrepreneurs found</h3>
          <p className="text-muted-foreground mb-6 text-sm">
            Try changing your filters or search terms.
          </p>
          <Button onClick={clearFilters} variant="outline">
            Clear Filters
          </Button>
        </div>
      )}
    </div>
  );
}
