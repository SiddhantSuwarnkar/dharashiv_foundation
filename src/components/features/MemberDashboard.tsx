"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Briefcase,
  CalendarDays,
  Check,
  Clock3,
  Megaphone,
  UserPlus,
  Users,
} from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { apiRequest } from "@/lib/api";
import type {
  ApiAnnouncement,
  ApiDiscoverMember,
  ApiEvent,
  ApiJob,
  ApiJobApplication,
  ApiNotification,
  ApiPage,
} from "@/types/api";

interface ApiRegistration {
  id: string;
  status: "REGISTERED" | "ATTENDED" | "CANCELLED";
  event_title: string;
  start_at: string;
  location: string | null;
}

interface MemberDashboardData {
  jobs: ApiPage<ApiJob>;
  events: ApiPage<ApiEvent>;
  announcements: ApiPage<ApiAnnouncement>;
  notifications: ApiPage<ApiNotification> & { unreadCount: number };
  applications: ApiPage<ApiJobApplication>;
  registrations: ApiPage<ApiRegistration>;
  members: ApiPage<ApiDiscoverMember>;
}

export function MemberDashboard() {
  const { currentUser, applicationProfile } = useAppContext();
  const [data, setData] = useState<MemberDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<ApiPage<ApiJob>>("/api/jobs?page=1&limit=3"),
      apiRequest<ApiPage<ApiEvent>>("/api/events?page=1&limit=3&status=UPCOMING"),
      apiRequest<ApiPage<ApiAnnouncement>>("/api/announcements?page=1&limit=3"),
      apiRequest<ApiPage<ApiNotification> & { unreadCount: number }>("/api/notifications?page=1&limit=1"),
      apiRequest<ApiPage<ApiJobApplication>>("/api/jobs/applications/mine?page=1&limit=3"),
      apiRequest<ApiPage<ApiRegistration>>("/api/events/registrations/mine?page=1&limit=3"),
      apiRequest<ApiPage<ApiDiscoverMember>>("/api/connections/members?page=1&limit=3"),
    ]).then(([jobs, events, announcements, notifications, applications, registrations, members]) => {
      if (active) setData({ jobs, events, announcements, notifications, applications, registrations, members });
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load dashboard data.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const displayName = applicationProfile?.full_name?.split(" ")[0] || currentUser?.name || "Member";
  const quickActions = [
    { label: "Browse jobs", description: "Explore open opportunities", href: "/member/jobs", icon: <Briefcase className="h-5 w-5" /> },
    { label: "Explore events", description: "See what's coming up", href: "/member/events", icon: <CalendarDays className="h-5 w-5" /> },
    { label: "Read announcements", description: "Foundation news and updates", href: "/member/announcements", icon: <Megaphone className="h-5 w-5" /> },
    { label: "My network", description: "Requests and connections", href: "/member/network", icon: <Users className="h-5 w-5" /> },
  ];

  async function sendConnectionRequest(member: ApiDiscoverMember) {
    setSendingTo(member.member_id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<{ data: { id: string } }>("/api/connections/requests", {
        method: "POST",
        body: JSON.stringify({ memberId: member.member_id }),
      });
      setData((current) => current && ({
        ...current,
        members: {
          ...current.members,
          data: current.members.data.map((item) => item.member_id === member.member_id
            ? { ...item, connection_status: "OUTGOING_PENDING" }
            : item),
        },
      }));
      setNotice(`Connection request sent to ${member.full_name}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to send the connection request.");
    } finally {
      setSendingTo(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 pb-8">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#5c1c04] via-[#8f2d08] to-[#c74a0a] px-6 py-8 text-white shadow-lg sm:px-9 sm:py-10">
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 h-72 w-72 rounded-full border-[40px] border-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 right-40 h-56 w-56 rounded-full bg-orange-300/10 blur-2xl" />
        <div className="relative max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-100/80">Dharashiv Foundation · Member community</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Welcome, {displayName}</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-orange-50/90 sm:text-base">
            Grow your network, discover opportunities, and stay connected with your community.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild className="bg-white text-[#8f2d08] hover:bg-orange-50">
              <Link href="/member/discover"><Users className="mr-2 h-4 w-4" />Discover members</Link>
            </Button>
            <Button asChild variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20 hover:text-white">
              <Link href="/member/jobs">Browse opportunities<ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
          </div>
          <Link href="/member/profile/edit" className="mt-6 inline-flex items-center gap-2 text-sm text-orange-100 underline decoration-white/40 underline-offset-4 hover:text-white">
            Profile completion: {applicationProfile ? `${applicationProfile.profile_completion_percent}%` : "View profile"}
            {applicationProfile && <span className="h-1.5 w-24 overflow-hidden rounded-full bg-white/25"><span className="block h-full rounded-full bg-white" style={{ width: `${applicationProfile.profile_completion_percent}%` }} /></span>}
          </Link>
        </div>
      </section>

      {error && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm text-primary">{notice}</div>}

      {loading ? (
        <div role="status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-2xl bg-muted" />)}
          <span className="sr-only">Loading dashboard data...</span>
        </div>
      ) : data && <>
        <section aria-label="Community updates" className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-orange-100 bg-white px-5 py-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary"><span className="h-2 w-2 rounded-full bg-primary" />Community pulse</div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <span><strong className="text-foreground">{data.jobs.pagination.total}</strong> open jobs</span>
            <span><strong className="text-foreground">{data.events.pagination.total}</strong> upcoming events</span>
            <span><strong className="text-foreground">{data.announcements.pagination.total}</strong> announcements</span>
            <span><strong className="text-foreground">{data.notifications.unreadCount}</strong> unread notifications</span>
          </div>
        </section>

        <section aria-label="Member activity" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[
            { label: "Open opportunities", value: data.jobs.pagination.total, icon: <Briefcase className="h-5 w-5" />, href: "/member/jobs", tone: "bg-orange-50 text-orange-700" },
            { label: "Upcoming events", value: data.events.pagination.total, icon: <CalendarDays className="h-5 w-5" />, href: "/member/events", tone: "bg-amber-50 text-amber-700" },
            { label: "My applications", value: data.applications.pagination.total, icon: <Briefcase className="h-5 w-5" />, href: "/member/jobs", tone: "bg-rose-50 text-rose-700" },
            { label: "My registrations", value: data.registrations.pagination.total, icon: <CalendarDays className="h-5 w-5" />, href: "/member/events", tone: "bg-yellow-50 text-yellow-700" },
            { label: "Announcements", value: data.announcements.pagination.total, icon: <Megaphone className="h-5 w-5" />, href: "/member/announcements", tone: "bg-red-50 text-red-700" },
            { label: "Unread notifications", value: data.notifications.unreadCount, icon: <Bell className="h-5 w-5" />, href: "/member/notifications", tone: "bg-orange-50 text-orange-700" },
          ].map((item) => <Link key={item.label} href={item.href} className="group rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full border-orange-100/80 shadow-sm transition hover:border-orange-200 hover:shadow-md">
              <CardContent className="flex items-center justify-between p-5">
                <div><p className="text-sm text-muted-foreground">{item.label}</p><p className="mt-1 text-3xl font-bold tracking-tight">{item.value}</p></div>
                <span className={`rounded-2xl p-3 ${item.tone}`}>{item.icon}</span>
              </CardContent>
            </Card>
          </Link>)}
        </section>

        <section aria-labelledby="people-you-may-know">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Grow together</p><h2 id="people-you-may-know" className="mt-1 text-2xl font-bold tracking-tight">People you may know</h2></div>
            <Button asChild variant="link" className="px-0"><Link href="/member/discover">View all members<ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
          </div>
          {data.members.data.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.members.data.map((member) => <MemberSuggestion key={member.member_id} member={member} sending={sendingTo === member.member_id} onConnect={() => void sendConnectionRequest(member)} />)}
          </div> : <Card className="border-dashed border-orange-200"><CardContent className="flex flex-wrap items-center justify-between gap-3 p-5"><p className="text-sm text-muted-foreground">There are no member suggestions to show right now.</p><Button asChild variant="outline"><Link href="/member/discover">Explore members</Link></Button></CardContent></Card>}
        </section>

        <section aria-labelledby="quick-actions">
          <div className="mb-4"><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Your member portal</p><h2 id="quick-actions" className="mt-1 text-2xl font-bold tracking-tight">Explore the community</h2></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{quickActions.map((action) => <Link key={action.href} href={action.href} className="group rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full border-orange-100/80 shadow-sm transition hover:border-orange-200 hover:shadow-md"><CardContent className="flex items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3"><span className="rounded-xl bg-orange-50 p-2.5 text-primary">{action.icon}</span><div><p className="font-semibold">{action.label}</p><p className="mt-0.5 text-xs text-muted-foreground">{action.description}</p></div></div><ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-1 group-hover:text-primary" />
            </CardContent></Card>
          </Link>)}</div>
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          <DashboardSection title="Recent applications" href="/member/jobs" icon={<Briefcase className="h-4 w-4" />}>
            {data.applications.data.length ? data.applications.data.map((application) => <DashboardRow key={application.id} title={application.job_title ?? "Job application"} detail={`${application.status.replaceAll("_", " ")} · ${new Date(application.created_at).toLocaleDateString()}`} />) : <EmptyRow>No applications yet. Open jobs are waiting to be explored.</EmptyRow>}
          </DashboardSection>
          <DashboardSection title="Upcoming events" href="/member/events" icon={<CalendarDays className="h-4 w-4" />}>
            {data.events.data.length ? data.events.data.map((event) => <DashboardRow key={event.id} title={event.title} detail={`${new Date(event.start_at).toLocaleString()} · ${event.location || "Location not specified"}`} />) : <EmptyRow>No upcoming events are listed right now.</EmptyRow>}
          </DashboardSection>
          <DashboardSection title="My event registrations" href="/member/events" icon={<CalendarDays className="h-4 w-4" />}>
            {data.registrations.data.length ? data.registrations.data.map((registration) => <DashboardRow key={registration.id} title={registration.event_title} detail={`${registration.status} · ${new Date(registration.start_at).toLocaleDateString()}`} />) : <EmptyRow>Your event registrations will appear here.</EmptyRow>}
          </DashboardSection>
          <DashboardSection title="Foundation announcements" href="/member/announcements" icon={<Megaphone className="h-4 w-4" />}>
            {data.announcements.data.length ? data.announcements.data.map((announcement) => <DashboardRow key={announcement.id} title={announcement.title} detail={announcement.published_at ? new Date(announcement.published_at).toLocaleDateString() : "Published update"} />) : <EmptyRow>No announcements have been published yet.</EmptyRow>}
          </DashboardSection>
        </div>
      </>}
    </div>
  );
}

function MemberSuggestion({
  member,
  sending,
  onConnect,
}: {
  member: ApiDiscoverMember;
  sending: boolean;
  onConnect: () => void;
}) {
  const initials = member.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const profileHref = `/member/profile/${encodeURIComponent(member.member_id)}`;

  return (
    <Card className="overflow-hidden border-orange-100/80 shadow-sm">
      <CardContent className="flex items-center justify-between gap-3 p-4">
        <Link href={profileHref} className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-orange-100 to-amber-50 text-sm font-bold text-orange-800">{initials || "M"}</span>
          <span className="min-w-0"><span className="block truncate font-semibold">{member.full_name}</span><span className="mt-0.5 block text-xs text-muted-foreground">View member profile</span></span>
        </Link>
        {member.connection_status === "CONNECTED" ? (
          <Button size="sm" variant="outline" asChild><Link href="/member/network"><Check className="mr-1.5 h-4 w-4" />Connected</Link></Button>
        ) : member.connection_status === "OUTGOING_PENDING" ? (
          <Button size="sm" variant="outline" asChild><Link href="/member/network"><Clock3 className="mr-1.5 h-4 w-4" />Pending</Link></Button>
        ) : member.connection_status === "INCOMING_PENDING" ? (
          <Button size="sm" variant="outline" asChild><Link href="/member/network">Respond</Link></Button>
        ) : (
          <Button size="sm" disabled={sending} onClick={onConnect}><UserPlus className="mr-1.5 h-4 w-4" />{sending ? "Sending" : "Connect"}</Button>
        )}
      </CardContent>
    </Card>
  );
}

function DashboardSection({ title, href, icon, children }: { title: string; href: string; icon: ReactNode; children: ReactNode }) {
  return <Card className="border-orange-100/80 shadow-sm">
    <CardContent className="p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">{icon}<span>{title}</span></h2>
        <Link className="text-sm font-medium text-primary hover:underline" href={href}>View all</Link>
      </div>
      <div className="divide-y divide-border/70">{children}</div>
    </CardContent>
  </Card>;
}

function DashboardRow({ title, detail }: { title: string; detail: string }) {
  return <div className="py-3 first:pt-1 last:pb-1"><p className="font-medium">{title}</p><p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground"><Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" />{detail}</p></div>;
}

function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="py-3 text-sm text-muted-foreground">{children}</p>;
}
