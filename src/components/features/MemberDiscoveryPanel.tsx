"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Briefcase, Filter, Loader2, Search, Sparkles, Users, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { EntrepreneurCard } from "@/components/shared/EntrepreneurCard";
import { MemberCardGridSkeleton } from "@/components/shared/MemberCardGridSkeleton";
import { apiRequest } from "@/lib/api";
import { mapPublicMemberToEntrepreneur } from "@/lib/member-mapper";
import type { ApiPublicMember, ApiRecommendationPage } from "@/types/api";
import type { Entrepreneur } from "@/types";

type RecommendationMode = "recommended" | "social" | "opportunities";

const DISCOVER_BATCH_SIZE = 24;

const REGISTRATION_CATEGORIES = [
  { value: "business", label: "Business" },
  { value: "professional", label: "Professional" },
  { value: "student", label: "Student" },
  { value: "government", label: "Government Service" },
  { value: "freelancer", label: "Freelancer" },
  { value: "other", label: "Other" },
];

const COMMON_LOCATIONS = [
  "Dharashiv",
  "Tuljapur",
  "Omerga",
  "Paranda",
  "Kalamb",
  "Bhum",
  "Washi",
  "Lohara",
  "Pune",
  "Mumbai",
  "Chhatrapati Sambhajinagar",
  "Solapur",
  "Nashik",
  "Nagpur",
  "Kolhapur",
  "Latur",
];

const DHARASHIV_TALUKAS = [
  "Dharashiv",
  "Tuljapur",
  "Omerga",
  "Lohara",
  "Kalamb",
  "Bhum",
  "Paranda",
  "Washi",
];

function resolveInitialMode(raw: string | null | undefined): RecommendationMode {
  if (raw === "social" || raw === "opportunities" || raw === "recommended") {
    return raw;
  }
  return "recommended";
}

export function MemberDiscoveryPanel() {
  const searchParams = useSearchParams();

  const [mode, setMode] = useState<RecommendationMode>(() =>
    resolveInitialMode(searchParams?.get("mode"))
  );
  const [members, setMembers] = useState<Entrepreneur[]>([]);
  const [totalCandidates, setTotalCandidates] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState(searchParams?.get("q") || "");
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams?.get("q") || "");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [taluka, setTaluka] = useState("");
  const [lookingFor, setLookingFor] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const fetchingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = searchParams?.get("q");
    if (q !== null && q !== undefined) {
      setSearch(q);
      setDebouncedSearch(q);
    }
    const modeParam = searchParams?.get("mode");
    if (modeParam) {
      setMode(resolveInitialMode(modeParam));
    }
  }, [searchParams]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const buildQueryParams = useCallback(
    (cursorValue?: string | null) => {
      const params = new URLSearchParams({
        mode,
        limit: String(DISCOVER_BATCH_SIZE),
      });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (category) params.set("registrationCategory", category);
      if (location) params.set("location", location);
      if (taluka) params.set("taluka", taluka);
      if (lookingFor) params.set("lookingFor", lookingFor);
      if (cursorValue) params.set("cursor", cursorValue);
      return params;
    },
    [mode, debouncedSearch, category, location, taluka, lookingFor]
  );

  // Initial batch fetch (top 24 ranked matches) whenever mode or filters change
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    seenIdsRef.current = new Set();
    fetchingMoreRef.current = false;

    const params = buildQueryParams();
    apiRequest<ApiRecommendationPage<ApiPublicMember>>(`/api/members/recommendations?${params}`)
      .then((res) => {
        if (!active) return;
        const mapped: Entrepreneur[] = [];
        for (const item of res.data || []) {
          if (seenIdsRef.current.has(item.member_id)) continue;
          seenIdsRef.current.add(item.member_id);
          mapped.push(mapPublicMemberToEntrepreneur(item));
        }
        setMembers(mapped);
        setNextCursor(res.nextCursor ?? null);
        setHasMore(Boolean(res.hasMore && res.nextCursor));
        setTotalCandidates(res.meta?.totalCandidates ?? mapped.length);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load recommendations.");
          setMembers([]);
          setHasMore(false);
          setNextCursor(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [buildQueryParams]);

  const loadMore = useCallback(async () => {
    if (!hasMore || !nextCursor || fetchingMoreRef.current || loading) return;
    fetchingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const params = buildQueryParams(nextCursor);
      const res = await apiRequest<ApiRecommendationPage<ApiPublicMember>>(
        `/api/members/recommendations?${params}`
      );
      const fresh: Entrepreneur[] = [];
      for (const item of res.data || []) {
        if (seenIdsRef.current.has(item.member_id)) continue;
        seenIdsRef.current.add(item.member_id);
        fresh.push(mapPublicMemberToEntrepreneur(item));
      }
      if (fresh.length > 0) {
        setMembers((prev) => [...prev, ...fresh]);
      }
      setNextCursor(res.nextCursor ?? null);
      setHasMore(Boolean(res.hasMore && res.nextCursor));
    } catch {
      setHasMore(false);
    } finally {
      fetchingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [buildQueryParams, hasMore, loading, nextCursor]);

  // Progressive scroll trigger via IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { rootMargin: "240px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, loadMore]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>(COMMON_LOCATIONS);
    members.forEach((m) => {
      if (m.currentCity) set.add(m.currentCity);
    });
    return Array.from(set).sort();
  }, [members]);

  const lookingForOptions = useMemo(() => {
    const set = new Set<string>([
      "Networking",
      "Mentorship",
      "Partnerships",
      "Hiring",
      "Consulting",
      "Internship",
      "Technology",
      "Construction",
      "Agriculture",
      "Finance",
    ]);
    members.forEach((m) => {
      m.lookingFor?.forEach((item) => {
        if (item) set.add(item);
      });
    });
    return Array.from(set).sort();
  }, [members]);

  const clearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setCategory("");
    setLocation("");
    setTaluka("");
    setLookingFor("");
  };

  const hasActiveFilters = Boolean(search || category || location || taluka || lookingFor);

  const modes: { id: RecommendationMode; label: string; icon: React.ReactNode }[] = [
    {
      id: "recommended",
      label: "Recommended for You",
      icon: <Sparkles className="h-4 w-4" />,
    },
    {
      id: "social",
      label: "People You May Know",
      icon: <Users className="h-4 w-4" />,
    },
    {
      id: "opportunities",
      label: "Professional Opportunities",
      icon: <Briefcase className="h-4 w-4" />,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-1 sm:px-4 lg:px-6 space-y-6 animate-in fade-in duration-500">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Discover Community</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Personalized recommendations ranked by social proximity and professional relevance.
        </p>
      </div>

      {/* Recommendation Mode Selector */}
      <div className="flex flex-wrap items-center gap-2">
        {modes.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all duration-200 border ${
                active
                  ? "bg-primary text-white border-primary shadow-sm"
                  : "bg-card text-foreground/80 border-border hover:border-primary/40 hover:text-primary"
              }`}
            >
              {m.icon}
              <span>{m.label}</span>
            </button>
          );
        })}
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
            placeholder="Search by name, company, skill, or city..."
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Member Category</label>
              <select
                className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">All Categories</option>
                {REGISTRATION_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">City / District</label>
              <select
                className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              >
                <option value="">All Locations</option>
                {locationOptions.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Taluka</label>
              <select
                className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
                value={taluka}
                onChange={(e) => setTaluka(e.target.value)}
              >
                <option value="">All Talukas</option>
                {DHARASHIV_TALUKAS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Skills / Interests</label>
              <select
                className="flex h-10 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
                value={lookingFor}
                onChange={(e) => setLookingFor(e.target.value)}
              >
                <option value="">Any Focus</option>
                {lookingForOptions.map((lf) => (
                  <option key={lf} value={lf}>{lf}</option>
                ))}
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
        <div className="flex items-center justify-between text-sm text-muted-foreground font-medium">
          <p>
            Showing {members.length} of {totalCandidates} personalized{" "}
            {totalCandidates === 1 ? "match" : "matches"}
          </p>
        </div>
      )}

      {/* Grid of Recommended Member Cards or Empty State */}
      {loading ? (
        <MemberCardGridSkeleton className="grid-cols-1 md:grid-cols-2 xl:grid-cols-3" count={6} />
      ) : members.length > 0 ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {members.map((person) => (
              <EntrepreneurCard
                key={person.id}
                entrepreneur={person}
                matchPercentage={mode !== "social" ? person.matchPercentage : undefined}
              />
            ))}
          </div>

          {/* Infinite Scroll Sentinel + Fallback Load More */}
          <div ref={sentinelRef} className="py-4 flex justify-center">
            {loadingMore ? (
              <div className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Loading more recommendations...</span>
              </div>
            ) : hasMore ? (
              <Button variant="outline" size="sm" onClick={() => void loadMore()}>
                Load More Recommendations
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <div className="text-center py-20 border rounded-2xl bg-card border-dashed border-orange-200/60 shadow-sm">
          <div className="mx-auto w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center mb-4">
            <Search className="h-6 w-6 text-primary" />
          </div>
          <h3 className="text-lg font-semibold mb-2">No matching recommendations found</h3>
          <p className="text-muted-foreground mb-6 text-sm">
            Try switching recommendation mode or adjusting your filters.
          </p>
          {hasActiveFilters && (
            <Button onClick={clearFilters} variant="outline">
              Clear Filters
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
