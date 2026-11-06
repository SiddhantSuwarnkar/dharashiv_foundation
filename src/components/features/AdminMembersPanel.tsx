"use client";

import { useCallback, useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { apiRequest } from "@/lib/api";
import type { ApplicationProfile } from "@/lib/supabase/auth";
import type { ApiData, ApiPage } from "@/types/api";

type AccountStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";
interface AdminMember {
  id: string;
  role: "SYSTEM_ADMIN" | "GENERAL_MEMBER";
  status: AccountStatus;
  created_at: string;
  full_name: string;
  email: string;
  registration_category: string;
  village: string;
  taluka: string;
  district: string;
  current_city: string;
  whatsapp_mobile: string;
}

interface MemberDetails extends Omit<AdminMember, "full_name" | "registration_category" | "village" | "taluka" | "district" | "current_city" | "whatsapp_mobile"> {
  profile: (ApplicationProfile & {
    student_profile: Record<string, string | number | null> | null;
    professional_profile: Record<string, string | number | null> | null;
  }) | null;
}

const nextStatuses: Record<AccountStatus, AccountStatus[]> = {
  PENDING: ["ACTIVE", "REJECTED"],
  ACTIVE: ["SUSPENDED"],
  SUSPENDED: ["ACTIVE"],
  REJECTED: [],
};
const accountStatuses: AccountStatus[] = ["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"];

export function AdminMembersPanel({ initialStatus = "" }: { initialStatus?: string }) {
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [registrationCategory, setRegistrationCategory] = useState("");
  const [sort, setSort] = useState("created_at");
  const [order, setOrder] = useState("DESC");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [details, setDetails] = useState<MemberDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const makeQuery = useCallback(() => {
    const query = new URLSearchParams({ page: String(page), limit: "20", search, sort, order });
    if (status) query.set("status", status);
    if (registrationCategory) query.set("registrationCategory", registrationCategory);
    return query;
  }, [page, registrationCategory, search, sort, status, order]);

  const loadMembers = useCallback(async () => {
    try {
      const result = await apiRequest<ApiPage<AdminMember>>(`/api/admin/members?${makeQuery()}`);
      setMembers(result.data);
      setTotalPages(result.pagination.totalPages);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load members.");
    } finally {
      setLoading(false);
    }
  }, [makeQuery]);

  useEffect(() => {
    let active = true;
    apiRequest<ApiPage<AdminMember>>(`/api/admin/members?${makeQuery()}`)
      .then((result) => {
        if (active) {
          setMembers(result.data);
          setTotalPages(result.pagination.totalPages);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load members.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [makeQuery]);

  async function viewDetails(member: AdminMember) {
    setDetails(null);
    setDetailLoading(true);
    try {
      const result = await apiRequest<ApiData<MemberDetails>>(`/api/admin/members/${member.id}`);
      setDetails(result.data);
    } catch (detailError) {
      setError(detailError instanceof Error ? detailError.message : "Unable to load member details.");
    } finally {
      setDetailLoading(false);
    }
  }

  async function updateStatus(member: AdminMember, nextStatus: AccountStatus) {
    try {
      setLoading(true);
      await apiRequest(`/api/admin/members/${member.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice(`${member.full_name}'s account status was updated.`);
      await loadMembers();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update member status.");
    }
  }

  function resetPage() {
    setLoading(true);
    setPage(1);
  }

  const detailProfile = details?.profile;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header><h1 className="text-2xl font-bold tracking-tight">{status === "PENDING" ? "Pending Member Approvals" : "Registered Members"}</h1><p className="mt-1 text-sm text-muted-foreground">Manage member access using the PostgreSQL account status.</p></header>
      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative min-w-[240px]"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" aria-label="Search members" placeholder="Search name, email, village, or city" value={search} onChange={(event) => { resetPage(); setSearch(event.target.value); }} /></div>
        <select aria-label="Filter by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { resetPage(); setStatus(event.target.value); }}><option value="">All statuses</option>{accountStatuses.map((item) => <option key={item} value={item}>{item}</option>)}</select>
        <select aria-label="Filter by registration category" className="h-10 rounded-md border bg-background px-3 text-sm" value={registrationCategory} onChange={(event) => { resetPage(); setRegistrationCategory(event.target.value); }}><option value="">All classifications</option>{["business", "student", "professional", "government", "freelancer", "other"].map((item) => <option key={item} value={item}>{item}</option>)}</select>
        <select aria-label="Sort members" className="h-10 rounded-md border bg-background px-3 text-sm" value={`${sort}:${order}`} onChange={(event) => { const [nextSort, nextOrder] = event.target.value.split(":"); setLoading(true); setSort(nextSort); setOrder(nextOrder); }}><option value="created_at:DESC">Newest first</option><option value="created_at:ASC">Oldest first</option><option value="full_name:ASC">Name A–Z</option><option value="full_name:DESC">Name Z–A</option><option value="status:ASC">Status</option></select>
      </div>
      {loading ? <p role="status">Loading members...</p> : members.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center"><Users className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">No members found</p></div> : <Card className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground"><tr><th className="px-4 py-3">Member</th><th className="px-4 py-3">Classification</th><th className="px-4 py-3">Location</th><th className="px-4 py-3">Joined</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Details</th></tr></thead><tbody>{members.map((member) => <tr key={member.id} className="border-b last:border-0"><td className="px-4 py-3"><p className="font-medium">{member.full_name}</p><p className="text-xs text-muted-foreground">{member.email}</p><p className="text-xs text-muted-foreground">{member.whatsapp_mobile}</p></td><td className="px-4 py-3"><Badge variant="outline">{member.registration_category}</Badge><p className="mt-1 text-xs text-muted-foreground">{member.role.replace("_", " ")}</p></td><td className="px-4 py-3">{[member.village, member.taluka, member.district, member.current_city].filter(Boolean).join(", ")}</td><td className="px-4 py-3">{new Date(member.created_at).toLocaleDateString()}</td><td className="px-4 py-3"><select aria-label={`Account status for ${member.full_name}`} className="h-9 rounded-md border bg-background px-2 text-sm" value={member.status} disabled={member.role === "SYSTEM_ADMIN" || nextStatuses[member.status].length === 0} onChange={(event) => void updateStatus(member, event.target.value as AccountStatus)}>{[member.status, ...nextStatuses[member.status]].map((item) => <option key={item} value={item}>{item}</option>)}</select></td><td className="px-4 py-3"><Button size="sm" variant="outline" onClick={() => void viewDetails(member)}>View profile</Button></td></tr>)}</tbody></table></Card>}
      {!loading && totalPages > 1 && <div className="flex justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</Button><span className="self-center text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button></div>}
      {detailLoading && <p role="status">Loading member profile...</p>}
      {details && detailProfile && <Card><CardContent className="grid gap-4 p-5 sm:grid-cols-2"><div className="sm:col-span-2 flex items-center justify-between"><div><h2 className="text-lg font-semibold">{detailProfile.full_name}</h2><p className="text-sm text-muted-foreground">{details.email} · {details.role.replaceAll("_", " ")} · {details.status}</p></div><Button variant="outline" onClick={() => setDetails(null)}>Close</Button></div>
        <Detail label="Registration classification" value={detailProfile.registration_category} /><Detail label="Date of birth" value={detailProfile.date_of_birth} /><Detail label="Gender" value={detailProfile.gender} /><Detail label="WhatsApp mobile" value={detailProfile.whatsapp_mobile} /><Detail label="Calling mobile" value={detailProfile.calling_mobile} /><Detail label="Village / taluka" value={`${detailProfile.village}, ${detailProfile.taluka}`} /><Detail label="District" value={detailProfile.district} /><Detail label="Current city" value={detailProfile.current_city} /><Detail label="Profile completion" value={`${detailProfile.profile_completion_percent}%`} />
        {detailProfile.student_profile && <Detail label="Student details" value={Object.entries(detailProfile.student_profile).filter(([, value]) => value !== null).map(([key, value]) => `${key.replaceAll("_", " ")}: ${value}`).join(" · ")} />}
        {detailProfile.professional_profile && <Detail label="Professional details" value={Object.entries(detailProfile.professional_profile).filter(([, value]) => value !== null).map(([key, value]) => `${key.replaceAll("_", " ")}: ${value}`).join(" · ")} />}
        {detailProfile.business_profile && <Detail label="Business details" value={[detailProfile.business_profile.business_name, detailProfile.business_profile.category_name, detailProfile.business_profile.business_type].filter(Boolean).join(" · ")} />}
      </CardContent></Card>}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return <div><p className="text-xs uppercase text-muted-foreground">{label}</p><p className="mt-1 text-sm">{value || "Not provided"}</p></div>;
}
