import Link from "next/link";

export function MemberIdentityLink({
  memberId,
  name,
}: {
  memberId: string;
  name: string;
}) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const href = `/member/profile/${encodeURIComponent(memberId)}`;

  return (
    <Link
      href={href}
      aria-label={`View ${name}'s profile`}
      className="group flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-orange-100 to-amber-50 text-sm font-bold text-orange-800">
        {initials || "M"}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold group-hover:text-primary">{name}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">View member profile</span>
      </span>
    </Link>
  );
}
