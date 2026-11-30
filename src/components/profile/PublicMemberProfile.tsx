"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Briefcase,
  CalendarDays,
  Clock3,
  GraduationCap,
  MapPin,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { apiFetch, apiRequest } from "@/lib/api";
import type { ApiData, ApiPublicMember } from "@/types/api";

export function PublicMemberProfile({ memberId }: { memberId: string }) {
  const [member, setMember] = useState<ApiPublicMember | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<ApiData<ApiPublicMember>>(`/api/members/${encodeURIComponent(memberId)}`)
      .then((result) => { if (active) setMember(result.data); })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load this member profile.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [memberId]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const fileId = member?.profile_image_file_id;
    if (!fileId) return () => { active = false; };
    apiFetch(`/api/files/${encodeURIComponent(fileId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load this profile photo.");
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) setImageUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch((imageError: unknown) => {
        if (active) setError(imageError instanceof Error ? imageError.message : "Unable to load this profile photo.");
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [member?.profile_image_file_id]);

  async function sendRequest() {
    if (!member) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<ApiData<{ id: string }>>("/api/connections/requests", {
        method: "POST",
        body: JSON.stringify({ memberId: member.member_id }),
      });
      setMember({ ...member, connection_status: "OUTGOING_PENDING" });
      setNotice(`Your connection request to ${member.full_name} was sent.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to send the connection request.");
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return <div role="status" className="mx-auto max-w-4xl animate-pulse space-y-4"><div className="h-48 rounded-3xl bg-muted" /><div className="h-56 rounded-3xl bg-muted" /><span className="sr-only">Loading member profile...</span></div>;
  }

  if (!member) {
    return <div className="mx-auto max-w-3xl space-y-4">
      <Button variant="ghost" asChild><Link href="/member/discover"><ArrowLeft className="mr-2 h-4 w-4" />Back to Community</Link></Button>
      <div role="alert" className="rounded-2xl border border-orange-100 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Member profile unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error ?? "This member could not be found or has chosen not to show a profile."}</p>
      </div>
    </div>;
  }

  const initials = member.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const professional = member.professional_profile;
  const education = member.education;

  return <div className="mx-auto max-w-4xl space-y-5 pb-8">
    <Button variant="ghost" asChild><Link href="/member/discover"><ArrowLeft className="mr-2 h-4 w-4" />Back to Community</Link></Button>
    {error && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm text-primary">{notice}</div>}

    <Card className="overflow-hidden border-orange-100 shadow-sm">
      <div aria-hidden="true" className="h-36 bg-gradient-to-r from-[#5c1c04] via-[#9f3408] to-[#ed7b19] sm:h-48" />
      <CardContent className="px-5 pb-6 sm:px-8">
        <div className="-mt-12 flex flex-wrap items-end justify-between gap-4 sm:-mt-14">
          {imageUrl
            ? <img src={imageUrl} alt="" className="h-24 w-24 rounded-full border-4 border-white object-cover shadow-sm sm:h-28 sm:w-28" />
            : <div aria-hidden="true" className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-white bg-orange-100 text-2xl font-bold text-orange-900 shadow-sm sm:h-28 sm:w-28">{initials || "M"}</div>}
          <RelationshipAction member={member} sending={sending} onConnect={() => void sendRequest()} />
        </div>
        <div className="mt-4">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Dharashiv Foundation · {member.registration_category}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{member.full_name}</h1>
          {(member.current_city || member.district) && <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4" />{[member.current_city, member.district].filter(Boolean).join(", ")}</p>}
        </div>
      </CardContent>
    </Card>

    <div className="grid gap-5 md:grid-cols-2">
      <Card className="border-orange-100 shadow-sm">
        <CardContent className="space-y-5 p-5">
          <section><h2 className="text-lg font-semibold">About</h2><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{member.biography || "No public biography has been shared."}</p></section>
          {member.interests && <section><h3 className="text-sm font-semibold">Interests</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{member.interests}</p></section>}
          {member.email && <section><h3 className="text-sm font-semibold">Email</h3><a className="mt-1 block break-all text-sm text-primary hover:underline" href={`mailto:${member.email}`}>{member.email}</a></section>}
          {member.phone && <section><h3 className="text-sm font-semibold">Phone</h3><a className="mt-1 block text-sm text-primary hover:underline" href={`tel:${member.phone}`}>{member.phone}</a></section>}
        </CardContent>
      </Card>

      <div className="space-y-5">
        {professional && <Card className="border-orange-100 shadow-sm"><CardContent className="p-5">
          <div className="flex items-center gap-2"><Briefcase className="h-4 w-4 text-primary" /><h2 className="text-lg font-semibold">{professional.business_name ? "Business" : "Professional experience"}</h2></div>
          <div className="mt-4 space-y-3 text-sm">
            {professional.designation && <ProfileDetail label="Designation" value={professional.designation} />}
            {professional.organization && <ProfileDetail label="Organization" value={professional.organization} />}
            {professional.professional_category && <ProfileDetail label="Industry" value={professional.professional_category} />}
            {professional.experience && <ProfileDetail label="Experience" value={professional.experience} />}
            {professional.business_name && <ProfileDetail label="Business" value={professional.business_name} />}
            {professional.business_category && <ProfileDetail label="Business category" value={professional.business_category} />}
            {professional.business_description && <ProfileDetail label="About the business" value={professional.business_description} />}
            {professional.skills && <ProfileDetail label="Skills" value={professional.skills} />}
            {professional.website && <ProfileDetail label="Website" value={professional.website} link />}
          </div>
        </CardContent></Card>}
        {education && <Card className="border-orange-100 shadow-sm"><CardContent className="p-5">
          <div className="flex items-center gap-2"><GraduationCap className="h-4 w-4 text-primary" /><h2 className="text-lg font-semibold">Education</h2></div>
          <div className="mt-4 space-y-3 text-sm">
            {education.course_degree && <ProfileDetail label="Course or degree" value={education.course_degree} />}
            {education.college_institution && <ProfileDetail label="Institution" value={education.college_institution} />}
            {education.branch_department && <ProfileDetail label="Department" value={education.branch_department} />}
            {education.class_year && <ProfileDetail label="Class or year" value={education.class_year} />}
          </div>
        </CardContent></Card>}
        {!professional && !education && <Card className="border-orange-100 shadow-sm"><CardContent className="p-5">
          <h2 className="text-lg font-semibold">Professional &amp; education</h2>
          <p className="mt-3 text-sm text-muted-foreground">No additional professional or education information is shared.</p>
        </CardContent></Card>}
      </div>
    </div>

    <Card className="border-orange-100 shadow-sm"><CardContent className="p-5">
      <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-primary" /><h2 className="text-lg font-semibold">Recent activity</h2></div>
      <div className="mt-4 flex items-start gap-3 rounded-xl bg-muted/50 p-4">
        <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div><p className="text-sm font-medium">Joined the community</p><p className="mt-1 text-sm text-muted-foreground">{new Date(member.joined_at).toLocaleDateString()}</p></div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Other members&apos; event registrations and job applications are private and are not available in a public activity feed.</p>
    </CardContent></Card>
  </div>;
}

function ProfileDetail({ label, value, link = false }: { label: string; value: string; link?: boolean }) {
  const content = link
    ? <a href={value} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">{value}</a>
    : <span className="whitespace-pre-wrap">{value}</span>;
  return <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-1">{content}</p></div>;
}

function RelationshipAction({ member, sending, onConnect }: { member: ApiPublicMember; sending: boolean; onConnect: () => void }) {
  if (member.connection_status === "CONNECTED") {
    return <Button variant="outline" asChild><Link href="/member/network"><Users className="mr-2 h-4 w-4" />Connected · Manage</Link></Button>;
  }
  if (member.connection_status === "OUTGOING_PENDING") {
    return <Button variant="outline" asChild><Link href="/member/network"><Clock3 className="mr-2 h-4 w-4" />Request pending</Link></Button>;
  }
  if (member.connection_status === "INCOMING_PENDING") {
    return <Button variant="outline" asChild><Link href="/member/network">Respond in My Network</Link></Button>;
  }
  return <Button disabled={sending} onClick={onConnect}><UserPlus className="mr-2 h-4 w-4" />{sending ? "Sending..." : "Connect"}</Button>;
}
