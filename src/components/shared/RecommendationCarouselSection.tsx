"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { EntrepreneurCard } from "@/components/shared/EntrepreneurCard";
import { apiRequest } from "@/lib/api";
import { mapPublicMemberToEntrepreneur } from "@/lib/member-mapper";
import type { ApiPublicMember, ApiRecommendationPage } from "@/types/api";
import type { Entrepreneur } from "@/types";

const INITIAL_BATCH_LIMIT = 12;

interface RecommendationCarouselSectionProps {
  mode: "social" | "opportunities";
  title: string;
  viewAllHref?: string;
  showMatchPercentage?: boolean;
  onCountLoaded?: (count: number) => void;
}

/**
 * Instagram-style horizontally scrollable recommendation carousel.
 * - Initially fetches the top 12 ranked recommendations via backend cursor API.
 * - Progressively fetches the next 12 as the user scrolls near the end.
 * - Preserves already loaded items without repeating or reordering cards.
 */
export function RecommendationCarouselSection({
  mode,
  title,
  viewAllHref,
  showMatchPercentage = false,
  onCountLoaded,
}: RecommendationCarouselSectionProps) {
  const { currentUser } = useAppContext();
  const [items, setItems] = useState<Entrepreneur[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [fetchError, setFetchError] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const fetchingMoreRef = useRef(false);

  const updateScrollButtons = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 12);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 12 || hasMore);
  }, [hasMore]);

  const loadInitial = useCallback(
    async (isActive: () => boolean) => {
      seenIdsRef.current = new Set();
      const params = new URLSearchParams({
        mode,
        limit: String(INITIAL_BATCH_LIMIT),
      });
      try {
        const res = await apiRequest<ApiRecommendationPage<ApiPublicMember>>(
          `/api/members/recommendations?${params}`
        );
        if (!isActive()) return;
        const mapped: Entrepreneur[] = [];
        for (const member of res.data || []) {
          if (seenIdsRef.current.has(member.member_id)) continue;
          seenIdsRef.current.add(member.member_id);
          mapped.push(mapPublicMemberToEntrepreneur(member));
        }
        setFetchError(false);
        setItems(mapped);
        setNextCursor(res.nextCursor ?? null);
        setHasMore(Boolean(res.hasMore && res.nextCursor));
        const total = res.meta?.totalCandidates ?? mapped.length;
        setTotalCount(total);
        onCountLoaded?.(total);
      } catch {
        if (isActive()) {
          setItems([]);
          setHasMore(false);
          setNextCursor(null);
          setTotalCount(0);
          setFetchError(true);
          onCountLoaded?.(0);
        }
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [mode, onCountLoaded]
  );

  useEffect(() => {
    let active = true;
    seenIdsRef.current = new Set();
    const params = new URLSearchParams({
      mode,
      limit: String(INITIAL_BATCH_LIMIT),
    });

    apiRequest<ApiRecommendationPage<ApiPublicMember>>(`/api/members/recommendations?${params}`)
      .then((res) => {
        if (!active) return;
        const mapped: Entrepreneur[] = [];
        for (const member of res.data || []) {
          if (seenIdsRef.current.has(member.member_id)) continue;
          seenIdsRef.current.add(member.member_id);
          mapped.push(mapPublicMemberToEntrepreneur(member));
        }
        setFetchError(false);
        setItems(mapped);
        setNextCursor(res.nextCursor ?? null);
        setHasMore(Boolean(res.hasMore && res.nextCursor));
        const total = res.meta?.totalCandidates ?? mapped.length;
        setTotalCount(total);
        onCountLoaded?.(total);
      })
      .catch(() => {
        if (active) {
          setItems([]);
          setHasMore(false);
          setNextCursor(null);
          setTotalCount(0);
          setFetchError(true);
          onCountLoaded?.(0);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [mode, onCountLoaded]);

  const handleRetry = () => {
    setLoading(true);
    setFetchError(false);
    void loadInitial(() => true);
  };

  const loadMore = useCallback(async () => {
    if (!hasMore || !nextCursor || fetchingMoreRef.current) return;
    fetchingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const params = new URLSearchParams({
        mode,
        limit: String(INITIAL_BATCH_LIMIT),
        cursor: nextCursor,
      });
      const res = await apiRequest<ApiRecommendationPage<ApiPublicMember>>(
        `/api/members/recommendations?${params}`
      );
      const fresh: Entrepreneur[] = [];
      for (const member of res.data || []) {
        if (seenIdsRef.current.has(member.member_id)) continue;
        seenIdsRef.current.add(member.member_id);
        fresh.push(mapPublicMemberToEntrepreneur(member));
      }
      if (fresh.length > 0) {
        setItems((prev) => [...prev, ...fresh]);
      }
      setNextCursor(res.nextCursor ?? null);
      setHasMore(Boolean(res.hasMore && res.nextCursor));
    } catch {
      // Stop attempting auto-pagination on transient failure
      setHasMore(false);
    } finally {
      fetchingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, mode, nextCursor]);

  useEffect(() => {
    updateScrollButtons();
    const el = scrollRef.current;
    if (!el) return;
    const handleResize = () => updateScrollButtons();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [items.length, hasMore, updateScrollButtons]);

  const handleScroll = () => {
    updateScrollButtons();
    const el = scrollRef.current;
    if (!el) return;
    const nearEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 380;
    if (nearEnd && hasMore && !fetchingMoreRef.current) {
      void loadMore();
    }
  };

  const scrollTrack = (direction: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(280, Math.floor(el.clientWidth * 0.78));
    el.scrollBy({ left: direction * step, behavior: "smooth" });
    if (direction === 1 && hasMore && !fetchingMoreRef.current) {
      const nearEndAfterScroll = el.scrollLeft + step + el.clientWidth >= el.scrollWidth - 380;
      if (nearEndAfterScroll) {
        void loadMore();
      }
    }
  };

  const isAdmin = currentUser?.applicationRole === "SYSTEM_ADMIN";
  const resolvedViewAllHref =
    viewAllHref ?? (isAdmin ? "/admin/members" : `/member/discover?mode=${mode}`);

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight flex items-center gap-2.5">
          {title}
          {!loading && (
            <span className="flex h-6 min-w-6 px-1.5 items-center justify-center rounded-full bg-orange-100 text-primary text-xs font-bold border border-orange-200">
              {totalCount}
            </span>
          )}
        </h2>
        <Link
          href={resolvedViewAllHref}
          className="text-sm font-medium text-primary hover:underline"
        >
          View All
        </Link>
      </div>

      {loading ? (
        <div role="status" className="flex gap-4 overflow-hidden pb-2">
          {[1, 2, 3, 4].map((skeleton) => (
            <div
              key={skeleton}
              className="w-[260px] sm:w-[285px] lg:w-[300px] h-64 shrink-0 rounded-2xl border border-border/60 bg-card p-4 animate-pulse space-y-3"
            >
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-full bg-muted shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-3/4 rounded bg-muted" />
                  <div className="h-3 w-1/2 rounded bg-muted" />
                </div>
              </div>
              <div className="space-y-2 pt-2">
                <div className="h-3 w-full rounded bg-muted" />
                <div className="h-3 w-2/3 rounded bg-muted" />
              </div>
              <div className="pt-3 flex gap-2">
                <div className="h-8 flex-1 rounded-lg bg-muted" />
                <div className="h-8 flex-1 rounded-lg bg-muted" />
              </div>
            </div>
          ))}
          <span className="sr-only">Loading {title}...</span>
        </div>
      ) : items.length > 0 ? (
        <div className="relative group/carousel">
          <button
            type="button"
            onClick={() => scrollTrack(-1)}
            disabled={!canScrollLeft}
            aria-label={`Scroll ${title} left`}
            className={`hidden sm:flex absolute left-1 top-1/2 -translate-y-1/2 z-20 h-9 w-9 items-center justify-center rounded-full border bg-card/95 backdrop-blur-sm shadow-md transition-all duration-200 ${
              canScrollLeft
                ? "border-primary/40 text-primary hover:bg-primary hover:text-white cursor-pointer opacity-95 hover:scale-105"
                : "border-border/50 text-muted-foreground/30 cursor-not-allowed opacity-0 group-hover/carousel:opacity-60"
            }`}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="flex gap-4 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-2 no-scrollbar"
          >
            {items.map((person) => (
              <div
                key={person.id}
                className="w-[265px] sm:w-[285px] lg:w-[300px] shrink-0 snap-start"
              >
                <EntrepreneurCard
                  entrepreneur={person}
                  matchPercentage={showMatchPercentage ? person.matchPercentage : undefined}
                  compact
                />
              </div>
            ))}

            {loadingMore && (
              <div className="w-[180px] shrink-0 flex flex-col items-center justify-center rounded-2xl border border-dashed border-orange-200 bg-card/70 p-4 text-xs text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-primary mb-2" />
                <span>Loading more...</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => scrollTrack(1)}
            disabled={!canScrollRight}
            aria-label={`Scroll ${title} right`}
            className={`hidden sm:flex absolute right-1 top-1/2 -translate-y-1/2 z-20 h-9 w-9 items-center justify-center rounded-full border bg-card/95 backdrop-blur-sm shadow-md transition-all duration-200 ${
              canScrollRight
                ? "border-primary/40 text-primary hover:bg-primary hover:text-white cursor-pointer opacity-95 hover:scale-105"
                : "border-border/50 text-muted-foreground/30 cursor-not-allowed opacity-0 group-hover/carousel:opacity-60"
            }`}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      ) : fetchError ? (
        <div className="text-center py-8 border border-dashed border-orange-200/80 rounded-2xl bg-card space-y-3">
          <p className="text-muted-foreground text-sm">Recommendations are temporarily unavailable.</p>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center rounded-full border border-primary/40 px-4 py-1.5 text-xs font-medium text-primary hover:bg-primary hover:text-white transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="text-center py-8 border border-dashed border-orange-200/60 rounded-2xl bg-card">
          <p className="text-muted-foreground text-sm">No recommendations available right now.</p>
        </div>
      )}
    </section>
  );
}
