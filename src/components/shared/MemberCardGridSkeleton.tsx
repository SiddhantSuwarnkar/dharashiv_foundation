export function MemberCardGridSkeleton({
  className = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  count = 3,
  compact = false,
}: {
  className?: string;
  count?: number;
  compact?: boolean;
}) {
  return (
    <div role="status" className={`grid gap-4 ${className}`}>
      {Array.from({ length: count }, (_, idx) => idx).map((item) => (
        <div
          key={item}
          className={`${compact ? "h-52 p-4" : "h-72 p-6"} rounded-2xl border border-border/60 bg-card animate-pulse space-y-3`}
        >
          <div className="flex items-center gap-3">
            <div className={`${compact ? "h-11 w-11" : "h-14 w-14"} rounded-full bg-muted shrink-0`} />
            <div className="space-y-2 flex-1">
              <div className="h-3.5 w-3/4 rounded bg-muted" />
              <div className="h-3 w-1/2 rounded bg-muted" />
            </div>
          </div>
          <div className="space-y-2 pt-1">
            <div className="h-3 w-full rounded bg-muted" />
            <div className="h-3 w-2/3 rounded bg-muted" />
          </div>
          <div className="pt-2 flex gap-2">
            <div className={`${compact ? "h-8" : "h-10"} flex-1 rounded-lg bg-muted`} />
            <div className={`${compact ? "h-8" : "h-10"} flex-1 rounded-lg bg-muted`} />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading members...</span>
    </div>
  );
}
