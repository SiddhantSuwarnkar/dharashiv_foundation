import { PublicMemberProfile } from "@/components/profile/PublicMemberProfile";

export default async function AdminPublicMemberProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PublicMemberProfile key={id} memberId={id} backHref="/admin" backLabel="Back to Dashboard" />;
}
