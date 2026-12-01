"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useAppContext } from "@/context/AppContext";
import { EntrepreneurCard } from "@/components/shared/EntrepreneurCard";
import { MemberCardGridSkeleton } from "@/components/shared/MemberCardGridSkeleton";
import { apiRequest } from "@/lib/api";
import { mapPublicMemberToEntrepreneur } from "@/lib/member-mapper";
import type { ApiPage, ApiPublicMember } from "@/types/api";
import type { Entrepreneur } from "@/types";

const CARDS_PER_PAGE = 6; // 3 above, 3 below on desktop

const slideVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 72 : -72,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -72 : 72,
    opacity: 0,
  }),
};

interface PeopleYouMayKnowSectionProps {
  members?: Entrepreneur[];
  loading?: boolean;
  title?: string;
  viewAllHref?: string;
}

export function PeopleYouMayKnowSection({
  members: providedMembers,
  loading: providedLoading,
  title = "People You May Know",
  viewAllHref,
}: PeopleYouMayKnowSectionProps) {
  const { currentUser } = useAppContext();
  const [fetchedMembers, setFetchedMembers] = useState<ApiPublicMember[]>([]);
  const [internalLoading, setInternalLoading] = useState(providedMembers === undefined);
  const [page, setPage] = useState(0);
  const [direction, setDirection] = useState(1);

  const shouldFetchInternally = providedMembers === undefined;

  useEffect(() => {
    if (!shouldFetchInternally) return;
    let active = true;
    setInternalLoading(true);
    apiRequest<ApiPage<ApiPublicMember>>("/api/members?page=1&limit=100")
      .then((res) => {
        if (active && res?.data) {
          setFetchedMembers(res.data);
        }
      })
      .catch(() => {
        // Keep empty state cleanly if fetch fails
      })
      .finally(() => {
        if (active) setInternalLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shouldFetchInternally]);

  const people = useMemo(() => {
    if (providedMembers !== undefined) return providedMembers;
    return fetchedMembers
      .filter((m) => m.member_id !== currentUser?.id)
      .map(mapPublicMemberToEntrepreneur);
  }, [providedMembers, fetchedMembers, currentUser?.id]);

  const loading = providedLoading ?? internalLoading;
  const totalPages = Math.max(1, Math.ceil(people.length / CARDS_PER_PAGE));

  useEffect(() => {
    if (page >= totalPages) {
      setPage(Math.max(0, totalPages - 1));
    }
  }, [page, totalPages]);

  const visiblePeople = useMemo(() => {
    const start = page * CARDS_PER_PAGE;
    return people.slice(start, start + CARDS_PER_PAGE);
  }, [people, page]);

  const isAdmin = currentUser?.applicationRole === "SYSTEM_ADMIN";
  const resolvedViewAllHref = viewAllHref ?? (isAdmin ? "/admin/members" : "/member/discover");

  const canGoPrev = page > 0;
  const canGoNext = page < totalPages - 1;

  const handlePrev = () => {
    if (!canGoPrev) return;
    setDirection(-1);
    setPage((prev) => Math.max(0, prev - 1));
  };

  const handleNext = () => {
    if (!canGoNext) return;
    setDirection(1);
    setPage((prev) => Math.min(totalPages - 1, prev + 1));
  };

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight flex items-center gap-2.5">
          {title}
          {!loading && (
            <span className="flex h-6 min-w-6 px-1.5 items-center justify-center rounded-full bg-orange-100 text-primary text-xs font-bold border border-orange-200">
              {people.length}
            </span>
          )}
        </h2>
        <div className="flex items-center gap-3">
          {!loading && totalPages > 1 && (
            <span className="text-xs font-medium text-muted-foreground hidden sm:inline">
              {page + 1} / {totalPages}
            </span>
          )}
          <Link
            href={resolvedViewAllHref}
            className="text-sm font-medium text-primary hover:underline"
          >
            View All
          </Link>
        </div>
      </div>

      {loading ? (
        <MemberCardGridSkeleton count={6} compact />
      ) : people.length > 0 ? (
        <div className="relative px-9 sm:px-11">
          <button
            type="button"
            onClick={handlePrev}
            disabled={!canGoPrev}
            aria-label="Previous members"
            className={`absolute left-0 top-1/2 -translate-y-1/2 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border bg-card shadow-md transition-all duration-200 ${
              canGoPrev
                ? "border-primary/40 text-primary hover:bg-primary hover:text-white hover:scale-105 cursor-pointer"
                : "border-border/60 text-muted-foreground/35 cursor-not-allowed bg-muted/40 shadow-none"
            }`}
          >
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>

          <div className="overflow-hidden py-1">
            <AnimatePresence mode="wait" custom={direction} initial={false}>
              <motion.div
                key={page}
                custom={direction}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                {visiblePeople.map((person) => (
                  <EntrepreneurCard key={person.id} entrepreneur={person} compact />
                ))}
              </motion.div>
            </AnimatePresence>
          </div>

          <button
            type="button"
            onClick={handleNext}
            disabled={!canGoNext}
            aria-label="Next members"
            className={`absolute right-0 top-1/2 -translate-y-1/2 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border bg-card shadow-md transition-all duration-200 ${
              canGoNext
                ? "border-primary/40 text-primary hover:bg-primary hover:text-white hover:scale-105 cursor-pointer"
                : "border-border/60 text-muted-foreground/35 cursor-not-allowed bg-muted/40 shadow-none"
            }`}
          >
            <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-center gap-1.5">
              {Array.from({ length: totalPages }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Go to page ${idx + 1}`}
                  onClick={() => {
                    setDirection(idx > page ? 1 : -1);
                    setPage(idx);
                  }}
                  className={`h-2 rounded-full transition-all duration-200 ${
                    idx === page ? "w-5 bg-primary" : "w-2 bg-border hover:bg-primary/40"
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-10 border border-dashed border-orange-200/60 rounded-2xl bg-card">
          <p className="text-muted-foreground text-sm">No members to show right now.</p>
        </div>
      )}
    </div>
  );
}
