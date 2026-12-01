export function MemberCardGridSkeleton({ className = "grid-cols-1 md:grid-cols-2 lg:grid-cols-3" }: { className?: string }) {
  return (
    <div role="status" className={`grid gap-6 ${className}`}>
      {[1, 2, 3].map((item) => (
        <div key={item} className="h-72 rounded-2xl border border-border/60 bg-card p-6 animate-pulse space-y-4">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-full bg-muted" />
            <div className="space-y-2 flex-1">
              <div className="h-4 w-3/4 rounded bg-muted" />
              <div className="h-3 w-1/2 rounded bg-muted" />
            </div>
          </div>
          <div className="space-y-2 pt-2">
            <div className="h-3 w-full rounded bg-muted" />
            <div className="h-3 w-2/3 rounded bg-muted" />
          </div>
          <div className="pt-4 flex gap-3">
            <div className="h-10 flex-1 rounded-xl bg-muted" />
            <div className="h-10 flex-1 rounded-xl bg-muted" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading members...</span>
    </div>
  );
}
