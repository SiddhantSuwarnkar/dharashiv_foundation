"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Clock3, Search, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { MemberIdentityLink } from "@/components/features/MemberIdentityLink";
import { apiRequest } from "@/lib/api";
import type { ApiData, ApiPage, ApiPublicMember } from "@/types/api";

export function MemberDiscoveryPanel() {
  const [members, setMembers] = useState<ApiPublicMember[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [profession, setProfession] = useState("");
  const [location, setLocation] = useState("");
  const [loading, setLoading] = useState(true);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    const query = new URLSearchParams({ page: "1", limit: "50", search });
    if (category) query.set("registrationCategory", category);
    if (profession) query.set("professionalCategory", profession);
    if (location) query.set("location", location);
    const result = await apiRequest<ApiPage<ApiPublicMember>>(`/api/members?${query}`);
    setMembers(result.data);
    setError(null);
  }, [category, location, profession, search]);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: "1", limit: "50", search });
    if (category) query.set("registrationCategory", category);
    if (profession) query.set("professionalCategory", profession);
    if (location) query.set("location", location);
    apiRequest<ApiPage<ApiPublicMember>>(`/api/members?${query}`)
      .then((result) => {
        if (active) {
          setMembers(result.data);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load members.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [category, location, profession, search]);

  async function sendRequest(member: ApiPublicMember) {
    setSendingTo(member.member_id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<ApiData<{ id: string }>>("/api/connections/requests", {
        method: "POST",
        body: JSON.stringify({ memberId: member.member_id }),
      });
      setMembers((current) => current.map((item) =>
        item.member_id === member.member_id
          ? { ...item, connection_status: "OUTGOING_PENDING" }
          : item
      ));
      setNotice(`Connection request sent to ${member.full_name}.`);
      try {
        await loadMembers();
      } catch {
        setError("Your request was sent, but the member list could not be refreshed.");
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to send the connection request.");
    } finally {
      setSendingTo(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Discover members</h1>
        <p className="mt-1 text-sm text-muted-foreground">Find active members and build your Dharashiv community network.</p>
      </header>

      <div className="grid gap-3 rounded-2xl border border-orange-100 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search members by name" className="pl-9" placeholder="Search names" value={search} maxLength={100} onChange={(event) => { setLoading(true); setError(null); setSearch(event.target.value); }} />
        </div>
        <select aria-label="Filter by professional category" className="h-10 rounded-md border bg-background px-3 text-sm" value={category} onChange={(event) => { setLoading(true); setCategory(event.target.value); }}>
          <option value="">All categories</option><option value="student">Student</option><option value="professional">Working professional</option><option value="business">Business owner</option><option value="freelancer">Freelancer</option><option value="government">Government service</option><option value="other">Other</option>
        </select>
        <Input aria-label="Filter by profession, industry, or skills" placeholder="Profession, industry, or skills" value={profession} maxLength={100} onChange={(event) => { setLoading(true); setProfession(event.target.value); }} />
        <Input aria-label="Filter by location" placeholder="City or district" value={location} maxLength={100} onChange={(event) => { setLoading(true); setLocation(event.target.value); }} />
      </div>

      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-primary">{notice}</div>}

      {loading ? (
        <p role="status" className="py-8 text-center text-sm text-muted-foreground">Loading members...</p>
      ) : members.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center sm:p-12">
            <Users className="mx-auto h-10 w-10 text-muted-foreground" />
            <h2 className="mt-4 text-lg font-semibold">No members found</h2>
            <p className="mt-2 text-sm text-muted-foreground">Try another name or check back later.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {members.map((member) => (
            <Card key={member.member_id} className="border-orange-100/80 shadow-sm">
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                <MemberIdentityLink memberId={member.member_id} name={member.full_name} />
                <div className="w-full pl-15 text-xs text-muted-foreground">
                  <span className="capitalize">{member.registration_category}</span>
                  {(member.current_city || member.district) && ` · ${[member.current_city, member.district].filter(Boolean).join(", ")}`}
                  {member.professional_profile?.designation && ` · ${member.professional_profile.designation}`}
                </div>
                {member.connection_status === "CONNECTED" ? (
                  <Button variant="outline" size="sm" asChild><Link href="/member/network"><Check className="mr-2 h-4 w-4" />Connected</Link></Button>
                ) : member.connection_status === "OUTGOING_PENDING" ? (
                  <Button variant="outline" size="sm" asChild><Link href="/member/network"><Clock3 className="mr-2 h-4 w-4" />Request sent</Link></Button>
                ) : member.connection_status === "INCOMING_PENDING" ? (
                  <Button variant="outline" size="sm" asChild><Link href="/member/network">Respond</Link></Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={sendingTo === member.member_id}
                    onClick={() => void sendRequest(member)}
                  >
                    <UserPlus className="mr-2 h-4 w-4" />
                    {sendingTo === member.member_id ? "Sending..." : "Connect"}
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {!loading && members.length === 50 && (
        <p className="text-center text-xs text-muted-foreground">Showing the first 50 results. Refine your search to find a specific member.</p>
      )}
    </div>
  );
}
