"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Briefcase, CalendarDays, Megaphone, UserCheck, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { apiRequest } from "@/lib/api";

interface DashboardStats {
  members: Record<"total" | "ACTIVE" | "PENDING" | "SUSPENDED" | "REJECTED", number>;
  jobs: Record<"PENDING" | "OPEN" | "CLOSED" | "REJECTED" | "EXPIRED", number>;
  applications: Record<"APPLIED" | "UNDER_REVIEW" | "SHORTLISTED" | "REJECTED" | "HIRED" | "WITHDRAWN", number>;
  events: Record<"UPCOMING" | "ONGOING" | "COMPLETED" | "CANCELLED", number>;
  published_announcements: number;
  upcoming_events: { id: string; title: string; start_at: string; location: string | null }[];
  recent_applications: { id: string; full_name: string; status: string; created_at: string; job_title: string }[];
  recent_registrations: { id: string; status: string; created_at: string; event_title: string; start_at: string; full_name: string }[];
  recent_announcements: { id: string; title: string; content?: string; is_pinned?: boolean; published_at: string | null; updated_at: string }[];
}

export function AdminDashboardStats() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ data: DashboardStats }>("/api/admin/dashboard")
      .then((result) => { if (active) setStats(result.data); })
      .catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load dashboard statistics."); });
    return () => { active = false; };
  }, []);

  const cards = stats ? [
    { title: "Total members", value: stats.members.total, icon: <Users className="h-5 w-5" /> },
    { title: "Active members", value: stats.members.ACTIVE, icon: <UserCheck className="h-5 w-5" /> },
    { title: "Suspended members", value: stats.members.SUSPENDED, icon: <Users className="h-5 w-5" /> },
    { title: "Rejected members", value: stats.members.REJECTED, icon: <Users className="h-5 w-5" /> },
    { title: "Open jobs", value: stats.jobs.OPEN, icon: <Briefcase className="h-5 w-5" /> },
    { title: "Active applications", value: stats.applications.APPLIED + stats.applications.UNDER_REVIEW, icon: <Briefcase className="h-5 w-5" /> },
    { title: "Upcoming events", value: stats.events.UPCOMING, icon: <CalendarDays className="h-5 w-5" /> },
    { title: "Published announcements", value: stats.published_announcements, icon: <Megaphone className="h-5 w-5" /> },
  ] : [];

  if (error) return <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>;
  if (!stats) return <div role="status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 9 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-xl bg-muted" />)}<span className="sr-only">Loading dashboard statistics...</span></div>;

  return <div className="space-y-8">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cards.map((card) => <Card key={card.title}><CardContent className="flex items-center justify-between p-5"><div><p className="text-sm text-muted-foreground">{card.title}</p><p className="mt-1 text-2xl font-bold">{card.value}</p></div><div className="rounded-full bg-primary/10 p-3 text-primary">{card.icon}</div></CardContent></Card>)}</div>
    <div className="grid gap-6 lg:grid-cols-2">
      <ActivitySection title="Job applications by status" href="/admin/jobs">
        {Object.entries(stats.applications).map(([status, count]) => <div key={status} className="flex justify-between border-b py-2 text-sm last:border-0"><span>{status.replaceAll("_", " ")}</span><strong>{count}</strong></div>)}
      </ActivitySection>
      <ActivitySection title="Jobs and events by status">
        <p className="mb-2 text-sm font-medium">Jobs</p>{Object.entries(stats.jobs).map(([status, count]) => <div key={status} className="flex justify-between border-b py-1.5 text-sm last:border-0"><span>{status}</span><strong>{count}</strong></div>)}
        <p className="mb-2 mt-4 text-sm font-medium">Events</p>{Object.entries(stats.events).map(([status, count]) => <div key={status} className="flex justify-between border-b py-1.5 text-sm last:border-0"><span>{status}</span><strong>{count}</strong></div>)}
      </ActivitySection>
      <ActivitySection title="Upcoming events" href="/admin/events">
        {stats.upcoming_events.length ? stats.upcoming_events.map((event) => <div key={event.id} className="border-b py-2 text-sm last:border-0"><p className="font-medium">{event.title}</p><p className="text-muted-foreground">{new Date(event.start_at).toLocaleString()} · {event.location || "Location not specified"}</p></div>) : <p className="text-sm text-muted-foreground">No upcoming events.</p>}
      </ActivitySection>
      <ActivitySection title="Community Updates (Announcements)" href="/admin/announcements">
        {stats.recent_announcements.length ? stats.recent_announcements.map((announcement) => (
          <Link key={announcement.id} href="/admin/announcements" className="block border-b py-2 text-sm last:border-0 hover:bg-muted/30 rounded px-1 transition-colors">
            <div className="flex items-center gap-2">
              <p className="font-medium text-foreground">{announcement.title}</p>
              {announcement.is_pinned && <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-orange-100 text-primary">Pinned</span>}
            </div>
            {announcement.content && <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{announcement.content}</p>}
            <p className="text-xs text-muted-foreground mt-0.5">Published {announcement.published_at ? new Date(announcement.published_at).toLocaleDateString() : "date unavailable"}</p>
          </Link>
        )) : <p className="text-sm text-muted-foreground">No published announcements.</p>}
      </ActivitySection>
      <ActivitySection title="Recent applications" href="/admin/jobs">
        {stats.recent_applications.length ? stats.recent_applications.map((application) => <div key={application.id} className="border-b py-2 text-sm last:border-0"><p className="font-medium">{application.full_name} · {application.job_title}</p><p className="text-muted-foreground">{application.status.replaceAll("_", " ")} · {new Date(application.created_at).toLocaleString()}</p></div>) : <p className="text-sm text-muted-foreground">No applications yet.</p>}
      </ActivitySection>
      <ActivitySection title="Recent event registrations" href="/admin/events">
        {stats.recent_registrations.length ? stats.recent_registrations.map((registration) => <div key={registration.id} className="border-b py-2 text-sm last:border-0"><p className="font-medium">{registration.full_name} · {registration.event_title}</p><p className="text-muted-foreground">{registration.status} · {new Date(registration.created_at).toLocaleString()}</p></div>) : <p className="text-sm text-muted-foreground">No registrations yet.</p>}
      </ActivitySection>
      <p className="text-xs text-muted-foreground lg:col-span-2">Administrative action history is not available because the current schema has no audit log table. Recent applications and registrations are shown from their existing records.</p>
    </div>
  </div>;
}

function ActivitySection({ title, href, children }: { title: string; href?: string; children: ReactNode }) {
  return <Card><CardContent className="p-5">
    <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-semibold">{title}</h2>{href && <Link className="text-sm text-primary hover:underline" href={href}>View all</Link>}</div>
    {children}
  </CardContent></Card>;
}
