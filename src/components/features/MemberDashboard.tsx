"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Bell, Briefcase, CalendarDays, Megaphone, UserRound } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { apiRequest } from "@/lib/api";
import type { ApiAnnouncement, ApiEvent, ApiJob, ApiJobApplication, ApiNotification, ApiPage } from "@/types/api";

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
}

export function MemberDashboard() {
  const { currentUser, applicationProfile } = useAppContext();
  const [data, setData] = useState<MemberDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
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
    ]).then(([jobs, events, announcements, notifications, applications, registrations]) => {
      if (active) setData({ jobs, events, announcements, notifications, applications, registrations });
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
    { label: "Explore events", description: "See upcoming events", href: "/member/events", icon: <CalendarDays className="h-5 w-5" /> },
    { label: "Read announcements", description: "View foundation updates", href: "/member/announcements", icon: <Megaphone className="h-5 w-5" /> },
    { label: "Notifications", description: "Review your updates", href: "/member/notifications", icon: <Bell className="h-5 w-5" /> },
  ];

  return <div className="space-y-8 animate-in fade-in duration-500">
    <div><h1 className="text-3xl font-bold tracking-tight">Welcome, {displayName} 👋</h1><p className="mt-2 text-muted-foreground">Discover opportunities, participate in events, and stay up to date with Dharashiv Foundation.</p></div>
    {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
    {loading ? <div role="status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-xl bg-muted" />)}<span className="sr-only">Loading dashboard data...</span></div> : data && <>
      <section aria-label="Live updates" className="overflow-hidden rounded-xl border border-black/10 bg-white/70 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
          <div className="font-bold uppercase tracking-wider text-primary">Your updates</div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <span><strong className="text-foreground">{data.jobs.pagination.total}</strong> open jobs</span>
            <span><strong className="text-foreground">{data.events.pagination.total}</strong> upcoming events</span>
            <span><strong className="text-foreground">{data.announcements.pagination.total}</strong> published announcements</span>
            <span><strong className="text-foreground">{data.notifications.unreadCount}</strong> unread notifications</span>
          </div>
        </div>
      </section>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[
        { label: "Available jobs", value: data.jobs.pagination.total, icon: <Briefcase className="h-5 w-5" />, href: "/member/jobs" },
        { label: "Upcoming events", value: data.events.pagination.total, icon: <CalendarDays className="h-5 w-5" />, href: "/member/events" },
        { label: "My applications", value: data.applications.pagination.total, icon: <Briefcase className="h-5 w-5" />, href: "/member/jobs" },
        { label: "My registrations", value: data.registrations.pagination.total, icon: <CalendarDays className="h-5 w-5" />, href: "/member/events" },
        { label: "Published announcements", value: data.announcements.pagination.total, icon: <Megaphone className="h-5 w-5" />, href: "/member/announcements" },
        { label: "Unread notifications", value: data.notifications.unreadCount, icon: <Bell className="h-5 w-5" />, href: "/member/notifications" },
      ].map((item) => <Link key={item.label} href={item.href} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Card className="h-full transition-shadow hover:shadow-md"><CardContent className="flex items-center justify-between p-5"><div><p className="text-sm text-muted-foreground">{item.label}</p><p className="mt-1 text-2xl font-bold">{item.value}</p></div><div className="rounded-full bg-primary/10 p-3 text-primary">{item.icon}</div></CardContent></Card></Link>)}</div>
      <Card><CardContent className="flex flex-wrap items-center justify-between gap-4 p-5"><div className="flex items-center gap-3"><UserRound className="h-5 w-5 text-primary" /><div><h2 className="font-semibold">Profile completion</h2><p className="text-sm text-muted-foreground">{applicationProfile ? `${applicationProfile.profile_completion_percent}% complete` : "Profile information unavailable"}</p></div></div><Button variant="outline" asChild><Link href="/member/profile/edit">Update profile</Link></Button>{applicationProfile && <div className="h-2 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${applicationProfile.profile_completion_percent}%` }} /></div>}</CardContent></Card>
      <section aria-labelledby="member-quick-actions">
        <div className="mb-3"><h2 id="member-quick-actions" className="text-lg font-semibold">Quick actions</h2><p className="text-sm text-muted-foreground">Jump to services available in your member portal.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{quickActions.map((action) => <Link key={action.href} href={action.href} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Card className="h-full transition-shadow hover:shadow-md"><CardContent className="flex items-center justify-between gap-3 p-4"><div className="flex items-center gap-3"><span className="rounded-full bg-primary/10 p-2 text-primary">{action.icon}</span><div><p className="font-medium">{action.label}</p><p className="text-xs text-muted-foreground">{action.description}</p></div></div><ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" /></CardContent></Card>
        </Link>)}</div>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <DashboardSection title="Recent applications" href="/member/jobs">
          {data.applications.data.length ? data.applications.data.map((application) => <div key={application.id} className="border-b py-2 text-sm last:border-0"><p className="font-medium">{application.job_title ?? "Job application"}</p><p className="text-muted-foreground">{application.status.replaceAll("_", " ")} · {new Date(application.created_at).toLocaleDateString()}</p></div>) : <p className="text-sm text-muted-foreground">You have not applied to any jobs yet.</p>}
        </DashboardSection>
        <DashboardSection title="Upcoming events" href="/member/events">
          {data.events.data.length ? data.events.data.map((event) => <div key={event.id} className="border-b py-2 text-sm last:border-0"><p className="font-medium">{event.title}</p><p className="text-muted-foreground">{new Date(event.start_at).toLocaleString()} · {event.location || "Location not specified"}</p></div>) : <p className="text-sm text-muted-foreground">No upcoming events.</p>}
        </DashboardSection>
        <DashboardSection title="My event registrations" href="/member/events">
          {data.registrations.data.length ? data.registrations.data.map((registration) => <div key={registration.id} className="border-b py-2 text-sm last:border-0"><p className="font-medium">{registration.event_title}</p><p className="text-muted-foreground">{registration.status} · {new Date(registration.start_at).toLocaleDateString()}</p></div>) : <p className="text-sm text-muted-foreground">You have no event registrations yet.</p>}
        </DashboardSection>
        <DashboardSection title="Published announcements" href="/member/announcements">
          {data.announcements.data.length ? data.announcements.data.map((announcement) => <div key={announcement.id} className="border-b py-2 text-sm last:border-0"><p className="font-medium">{announcement.title}</p><p className="text-muted-foreground">{announcement.published_at ? new Date(announcement.published_at).toLocaleDateString() : ""}</p></div>) : <p className="text-sm text-muted-foreground">No published announcements.</p>}
        </DashboardSection>
        <DashboardSection title="Available jobs" href="/member/jobs">
          {data.jobs.data.length ? data.jobs.data.map((job) => <div key={job.id} className="border-b py-2 text-sm last:border-0"><p className="font-medium">{job.title}</p><p className="text-muted-foreground">{job.organization_name || "Organization not specified"} · {job.location || "Location not specified"}</p></div>) : <p className="text-sm text-muted-foreground">No open jobs are available.</p>}
        </DashboardSection>
      </div>
    </>}
  </div>;
}

function DashboardSection({ title, href, children }: { title: string; href: string; children: ReactNode }) {
  return <Card><CardContent className="p-5">
    <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-semibold">{title}</h2><Link className="text-sm text-primary hover:underline" href={href}>View all</Link></div>
    {children}
  </CardContent></Card>;
}
