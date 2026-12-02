"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { EntrepreneurCard } from "@/components/shared/EntrepreneurCard";
import { apiRequest } from "@/lib/api";
import { mapPublicMemberToEntrepreneur } from "@/lib/member-mapper";
import type { ApiPublicMember, ApiRecommendationPage } from "@/types/api";
import type { Entrepreneur } from "@/types";

const INITIAL_BATCH_LIMIT = 12;
const CARDS_PER_PAGE = 6;

interface RecommendationCarouselSectionProps {
  mode: "social" | "opportunities";
  title: string;
  viewAllHref?: string;
  onCountLoaded?: (count: number) => void;
}

/**
 * Paged 3x2 recommendation grid carousel.
 * - Shows up to 6 cards per page (3 top row, 3 bottom row on desktop; responsive on mobile/tablet).
 * - Smoothly slides between pages with left/right arrows while progressively fetching
 *   subsequent batches via backend cursor pagination without duplicates or reordering.
 */
export function RecommendationCarouselSection({
  mode,
  title,
  viewAllHref,
  onCountLoaded,
}: RecommendationCarouselSectionProps) {
  const { currentUser } = useAppContext();
  const [items, setItems] = useState<Entrepreneur[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<"next" | "prev">("next");
  const [fetchError, setFetchError] = useState(false);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const fetchingMoreRef = useRef(false);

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
        setPageIndex(0);
        setItems(mapped);
        setNextCursor(res.nextCursor ?? null);
        setHasMore(Boolean(res.hasMore && res.nextCursor));
        const total = res.meta?.totalCandidates ?? mapped.length;
        setTotalCount(total);
        onCountLoaded?.(total);
      } catch {
        if (isActive()) {
          setItems([]);
          setPageIndex(0);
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
        setPageIndex(0);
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
          setPageIndex(0);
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
      setHasMore(false);
    } finally {
      fetchingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, mode, nextCursor]);

  const pages = useMemo(() => {
    const chunks: Entrepreneur[][] = [];
    for (let i = 0; i < items.length; i += CARDS_PER_PAGE) {
      chunks.push(items.slice(i, i + CARDS_PER_PAGE));
    }
    return chunks;
  }, [items]);

  const totalPages = pages.length;
  const safePageIndex = totalPages > 0 ? Math.min(pageIndex, totalPages - 1) : 0;
  const canGoLeft = safePageIndex > 0;
  const canGoRight = safePageIndex < totalPages - 1 || hasMore;

  const handlePageChange = async (direction: -1 | 1) => {
    if (direction === -1 && canGoLeft) {
      setSlideDirection("prev");
      setPageIndex(safePageIndex - 1);
      return;
    }
    if (direction === 1) {
      const nextIdx = safePageIndex + 1;
      if (nextIdx < totalPages) {
        setSlideDirection("next");
        setPageIndex(nextIdx);
        if (nextIdx >= totalPages - 1 && hasMore && !fetchingMoreRef.current) {
          void loadMore();
        }
      } else if (hasMore && !fetchingMoreRef.current) {
        await loadMore();
        setSlideDirection("next");
        setPageIndex((curr) => curr + 1);
      }
    }
  };

  const isAdmin = currentUser?.applicationRole === "SYSTEM_ADMIN";
  const resolvedViewAllHref =
    viewAllHref ?? (isAdmin ? "/admin/members" : `/member/discover?mode=${mode}`);

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
          {title}
          {!loading && (
            <span className="flex h-6 min-w-6 px-2 items-center justify-center rounded-full bg-secondary text-secondary-foreground text-xs font-semibold">
              {totalCount}
            </span>
          )}
        </h2>
        <div className="flex items-center gap-3">
          {totalPages > 1 && (
            <div className="flex sm:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handlePageChange(-1)}
                disabled={!canGoLeft}
                aria-label={`Previous ${title} page`}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-foreground disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void handlePageChange(1)}
                disabled={!canGoRight || loadingMore}
                aria-label={`Next ${title} page`}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-foreground disabled:opacity-40"
              >
                {loadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            </div>
          )}
          <Link
            href={resolvedViewAllHref}
            className="text-sm font-semibold text-foreground hover:text-primary transition-colors"
          >
            View All
          </Link>
        </div>
      </div>

      {loading ? (
        <div role="status" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((skeleton) => (
            <div
              key={skeleton}
              className="h-[390px] rounded-2xl border border-zinc-200 bg-card p-6 animate-pulse space-y-4"
            >
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-full bg-zinc-200 shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-3/4 rounded bg-zinc-200" />
                  <div className="h-3.5 w-1/2 rounded bg-zinc-200" />
                </div>
              </div>
              <div className="space-y-2.5 pt-3">
                <div className="h-3.5 w-full rounded bg-zinc-200" />
                <div className="h-3.5 w-2/3 rounded bg-zinc-200" />
              </div>
              <div className="pt-4 flex gap-3">
                <div className="h-11 flex-1 rounded-[12px] bg-zinc-200" />
                <div className="h-11 flex-1 rounded-[12px] bg-zinc-200" />
              </div>
            </div>
          ))}
          <span className="sr-only">Loading {title}...</span>
        </div>
      ) : items.length > 0 ? (
        <div className="relative">
          {(totalPages > 1 || hasMore) && (
            <>
              <button
                type="button"
                onClick={() => void handlePageChange(-1)}
                disabled={!canGoLeft}
                aria-label={`Previous ${title}`}
                className={`hidden sm:flex absolute -left-3 lg:-left-5 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border bg-card/95 backdrop-blur-sm shadow-md transition-all duration-200 ${
                  canGoLeft
                    ? "border-border text-foreground hover:bg-secondary hover:text-secondary-foreground cursor-pointer hover:scale-105"
                    : "border-border text-muted-foreground/30 cursor-not-allowed opacity-50"
                }`}
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => void handlePageChange(1)}
                disabled={!canGoRight || loadingMore}
                aria-label={`Next ${title}`}
                className={`hidden sm:flex absolute -right-3 lg:-right-5 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border bg-card/95 backdrop-blur-sm shadow-md transition-all duration-200 ${
                  canGoRight
                    ? "border-border text-foreground hover:bg-secondary hover:text-secondary-foreground cursor-pointer hover:scale-105"
                    : "border-border text-muted-foreground/30 cursor-not-allowed opacity-50"
                }`}
              >
                {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronRight className="h-5 w-5" />}
              </button>
            </>
          )}

          <div className="overflow-hidden">
            <div
              key={safePageIndex}
              className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 py-1 content-start animate-in fade-in duration-300 ${
                slideDirection === "next" ? "slide-in-from-right-4" : "slide-in-from-left-4"
              }`}
            >
              {(pages[safePageIndex] || []).map((person) => (
                <EntrepreneurCard
                  key={person.id}
                  entrepreneur={person}
                />
              ))}
            </div>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-1.5 mt-4">
              {pages.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setSlideDirection(idx >= safePageIndex ? "next" : "prev");
                    setPageIndex(idx);
                  }}
                  aria-label={`Go to ${title} page ${idx + 1}`}
                  className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                    idx === safePageIndex ? "w-6 bg-zinc-900" : "w-2 bg-zinc-300 hover:bg-zinc-500"
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      ) : fetchError ? (
        <div className="text-center py-8 border border-dashed border-zinc-300 rounded-2xl bg-card space-y-3">
          <p className="text-zinc-800 text-sm font-medium">Recommendations are temporarily unavailable.</p>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center rounded-full border border-zinc-900 px-4 py-1.5 text-xs font-medium text-zinc-900 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="text-center py-8 border border-dashed border-zinc-200 rounded-2xl bg-card">
          <p className="text-zinc-700 text-sm">No recommendations available right now.</p>
        </div>
      )}
    </section>
  );
}
