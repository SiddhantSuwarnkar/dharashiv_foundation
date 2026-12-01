"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { apiRequest } from "@/lib/api";
import { useAppContext } from "@/context/AppContext";
import type { ApiData, ApiEvent, ApiJobApplication, ApiPage } from "@/types/api";

interface AdminRegistration {
  id: string;
  event_id?: string;
  status: "REGISTERED" | "ATTENDED" | "CANCELLED";
  event_title: string;
  start_at: string;
  location: string | null;
  full_name: string;
  email?: string;
  phone?: string;
  notes?: string;
  created_at?: string;
  payment_status: string;
  transaction_reference: string | null;
  payment_amount: number | null;
}

interface DistributionItem {
  label: string;
  count: number;
}

interface MemberAnalytics {
  total: number;
  active: number;
  profession_distribution: DistributionItem[];
  location_distribution: DistributionItem[];
  industry_distribution: DistributionItem[];
  education_distribution: DistributionItem[];
  growth_by_month: { month: string; count: number }[];
}

interface AdminMember {
  id: string;
  role: "SYSTEM_ADMIN" | "GENERAL_MEMBER";
  status: string;
  full_name: string;
  email: string;
  registration_category: string;
  current_city: string | null;
}

interface RoleChange {
  id: string;
  target_name: string;
  changed_by_name: string;
  previous_role: string;
  new_role: string;
  changed_at: string;
}

const pageLimit = 20;

export function AdminApplicationsPanel() {
  const [items, setItems] = useState<ApiJobApplication[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<Record<string, { new_status: string; previous_status: string | null; changed_at: string; changed_by_name: string }[]>>({});

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: String(page), limit: String(pageLimit), search, sort: "created_at", order: "DESC" });
      if (status) query.set("status", status);
      const result = await apiRequest<ApiPage<ApiJobApplication>>(`/api/admin/applications?${query}`);
      setItems(result.data);
      setTotalPages(result.pagination.totalPages);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load applications.");
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function save(application: ApiJobApplication, status: ApiJobApplication["status"]) {
    try {
      await apiRequest(`/api/jobs/applications/${application.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, reviewerNotes: notes[application.id] ?? application.reviewer_notes ?? "" }),
      });
      setNotice("Application review saved.");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to update the application.");
    }
  }

  async function toggleHistory(applicationId: string) {
    if (history[applicationId]) {
      setHistory((current) => { const next = { ...current }; delete next[applicationId]; return next; });
      return;
    }
    try {
      const result = await apiRequest<ApiData<{ new_status: string; previous_status: string | null; changed_at: string; changed_by_name: string }[]>>(`/api/admin/applications/${applicationId}/history`);
      setHistory((current) => ({ ...current, [applicationId]: result.data }));
    } catch (historyError) {
      setError(historyError instanceof Error ? historyError.message : "Unable to load application history.");
    }
  }

  return <section className="mx-auto max-w-6xl space-y-5">
    <header><h1 className="text-2xl font-bold">Job applications</h1><p className="mt-1 text-sm text-muted-foreground">Review all applications, add private notes, and maintain status history.</p></header>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    <div className="flex flex-wrap gap-2">
      <Input aria-label="Search applications" placeholder="Search applicants or jobs" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} />
      <select aria-label="Filter applications by status" className="h-10 rounded-md border bg-background px-3 text-sm font-medium" value={status} onChange={(event) => { setLoading(true); setPage(1); setStatus(event.target.value); }}>
        <option value="">All</option>
        <option value="SHORTLISTED">Shortlisted</option>
        <option value="REJECTED">Rejected</option>
      </select>
    </div>
    <Card><CardContent className="divide-y p-5">
      {loading ? <p role="status">Loading applications...</p> : items.length === 0 ? <p className="text-sm text-muted-foreground">No applications found.</p> : items.map((item) => <article key={item.id} className="space-y-3 py-5 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{item.full_name} · {item.job_title}</h2><p className="text-sm text-muted-foreground">{item.email} · Applied {new Date(item.created_at).toLocaleDateString()}</p><p className="mt-2 whitespace-pre-wrap text-sm">{item.cover_letter}</p></div><Badge variant={item.status === "SHORTLISTED" ? "secondary" : item.status === "REJECTED" ? "destructive" : "outline"}>{item.status.replaceAll("_", " ")}</Badge></div>
        <label className="block space-y-1 text-sm">Private reviewer notes<textarea maxLength={10000} className="min-h-20 w-full rounded-md border bg-background px-3 py-2" value={notes[item.id] ?? item.reviewer_notes ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} /></label>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            type="button"
            variant={item.status === "SHORTLISTED" ? "default" : "outline"}
            className={item.status === "SHORTLISTED" ? "bg-green-600 hover:bg-green-700 text-white font-medium" : "border-green-600 text-green-700 hover:bg-green-50 font-medium"}
            onClick={() => void save(item, "SHORTLISTED")}
          >
            {item.status === "SHORTLISTED" ? "✓ Shortlisted" : "Shortlist"}
          </Button>
          <Button
            size="sm"
            type="button"
            variant={item.status === "REJECTED" ? "destructive" : "outline"}
            className={item.status === "REJECTED" ? "bg-red-600 hover:bg-red-700 text-white font-medium" : "border-red-600 text-red-600 hover:bg-red-50 font-medium"}
            onClick={() => void save(item, "REJECTED")}
          >
            {item.status === "REJECTED" ? "✕ Rejected" : "Reject"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => void save(item, item.status)}>Save notes</Button>
          <Button size="sm" variant="outline" onClick={() => void toggleHistory(item.id)}>Status history</Button>
        </div>
        {history[item.id] && <ol className="space-y-1 rounded-lg bg-muted/40 p-3 text-sm">{history[item.id].map((row, index) => <li key={`${row.changed_at}-${index}`}>{row.previous_status ?? "Submitted"} → {row.new_status} · {row.changed_by_name} · {new Date(row.changed_at).toLocaleString()}</li>)}</ol>}
      </article>)}
    </CardContent></Card>
    {!loading && totalPages > 1 && <div className="flex items-center justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button></div>}
  </section>;
}

export function AdminRegistrationsPanel() {
  const [events, setEvents] = useState<ApiEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventSearch, setEventSearch] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<ApiEvent | null>(null);

  const [items, setItems] = useState<AdminRegistration[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const loadEvents = useCallback(async () => {
    try {
      setEventsLoading(true);
      const query = new URLSearchParams({ page: "1", limit: "50", sort: "start_at", order: "ASC" });
      if (eventSearch) query.set("search", eventSearch);
      const result = await apiRequest<ApiPage<ApiEvent>>(`/api/events?${query}`);
      setEvents(result.data);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load events.");
    } finally {
      setEventsLoading(false);
    }
  }, [eventSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadEvents(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadEvents]);

  const loadRegistrations = useCallback(async (eventId: string) => {
    try {
      setLoading(true);
      const query = new URLSearchParams({ page: String(page), limit: String(pageLimit), search, sort: "created_at", order: "DESC" });
      if (status) query.set("status", status);
      const result = await apiRequest<ApiPage<AdminRegistration>>(`/api/events/${eventId}/registrations?${query}`);
      setItems(result.data);
      setTotalPages(result.pagination.totalPages);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load registrations.");
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    if (selectedEvent) {
      const timer = window.setTimeout(() => { void loadRegistrations(selectedEvent.id); }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [selectedEvent, loadRegistrations]);

  async function update(id: string, nextStatus: AdminRegistration["status"]) {
    try {
      await apiRequest(`/api/events/registrations/${id}`, { method: "PATCH", body: JSON.stringify({ status: nextStatus }) });
      setNotice("Registration status updated.");
      if (selectedEvent) {
        await loadRegistrations(selectedEvent.id);
        await loadEvents();
      }
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update registration.");
    }
  }

  if (!selectedEvent) {
    return (
      <section className="mx-auto max-w-6xl space-y-5">
        <header>
          <h1 className="text-2xl font-bold">Event Registrations</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Select an event to view registered participants, attendance details, and attendee contacts.
          </p>
        </header>
        {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
        <div className="flex flex-wrap gap-2">
          <Input
            aria-label="Search events"
            placeholder="Search events by title or location..."
            value={eventSearch}
            onChange={(e) => setEventSearch(e.target.value)}
          />
        </div>
        <Card>
          <CardContent className="divide-y p-5">
            {eventsLoading ? (
              <p role="status" className="py-4 text-sm text-muted-foreground">Loading events...</p>
            ) : events.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No events found.</p>
            ) : (
              events.map((event) => (
                <article
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0 hover:bg-muted/30 px-3 rounded-lg transition-colors cursor-pointer"
                  onClick={() => { setSelectedEvent(event); setPage(1); setSearch(""); setStatus(""); }}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="font-semibold text-base text-foreground hover:text-primary transition-colors">
                        {event.title}
                      </h2>
                      <Badge variant="outline" className="text-xs">
                        {event.status}
                      </Badge>
                      <Badge variant="secondary" className="text-xs bg-orange-100 text-orange-800 border-orange-200 font-semibold">
                        {event.registered_count ?? 0} {event.registered_count === 1 ? "Registration" : "Registrations"}
                        {event.capacity ? ` / ${event.capacity} Max` : ""}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      📅 {new Date(event.start_at).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}
                      {event.location ? ` · 📍 ${event.location}` : ""}
                    </p>
                    {event.description && (
                      <p className="text-xs text-muted-foreground line-clamp-1 max-w-2xl">{event.description}</p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    className="bg-primary hover:bg-accent text-white font-medium"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEvent(event);
                      setPage(1);
                      setSearch("");
                      setStatus("");
                    }}
                  >
                    View Registrations ({event.registered_count ?? 0}) →
                  </Button>
                </article>
              ))
            )}
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Button
            variant="ghost"
            size="sm"
            className="mb-2 -ml-2 text-muted-foreground hover:text-foreground font-medium"
            onClick={() => { setSelectedEvent(null); setItems([]); }}
          >
            ← Back to all events
          </Button>
          <h1 className="text-2xl font-bold">{selectedEvent.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            📅 {new Date(selectedEvent.start_at).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}
            {selectedEvent.location ? ` · 📍 ${selectedEvent.location}` : ""}
            {` · Total: ${selectedEvent.registered_count ?? items.length} registered`}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => { setSelectedEvent(null); setItems([]); }}>
          Back to events
        </Button>
      </div>

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Search registrations"
          placeholder="Search by attendee name, email, or phone..."
          value={search}
          onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }}
        />
      </div>

      <Card>
        <CardContent className="divide-y p-5">
          {loading ? (
            <p role="status" className="py-4 text-sm text-muted-foreground">Loading attendees...</p>
          ) : items.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No active registrations found for this event.</p>
          ) : (
            items.map((item) => (
              <article key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="font-semibold text-base text-foreground">{item.full_name}</h2>
                    <Badge
                      variant="secondary"
                      className="bg-green-100 text-green-800 border-green-200 font-medium text-xs"
                    >
                      ✓ {item.status === "ATTENDED" ? "Attended" : "Registered"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    {item.email && <span>✉️ {item.email}</span>}
                    {item.phone && <span>📞 {item.phone}</span>}
                    {item.created_at && <span>📅 Registered {new Date(item.created_at).toLocaleDateString()}</span>}
                  </div>
                  {item.notes && <p className="text-xs text-foreground/80 mt-1">Note: {item.notes}</p>}
                  <p className="text-[11px] text-muted-foreground">
                    Payment: {item.payment_status === "PAID" ? "SIMULATED (no real charge)" : item.payment_status}
                    {item.payment_amount == null ? "" : ` · INR ${Number(item.payment_amount).toFixed(2)}`}
                    {item.transaction_reference ? ` · Ref: ${item.transaction_reference}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-green-50 text-green-700 border border-green-200">
                    Active Registration
                  </span>
                </div>
              </article>
            ))
          )}
        </CardContent>
      </Card>

      {!loading && totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <span className="text-sm">Page {page} of {totalPages}</span>
          <Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </div>
      )}
    </section>
  );
}

export function AdminAnalyticsPanel() {
  const [analytics, setAnalytics] = useState<MemberAnalytics | null>(null);
  const [filters, setFilters] = useState({ registrationCategory: "", status: "", location: "", from: "", to: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
      const result = await apiRequest<ApiData<MemberAnalytics>>(`/api/admin/members/analytics?${query}`);
      setAnalytics(result.data);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load analytics.");
    } finally {
      setLoading(false);
    }
  }, [filters]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  const charts: [string, DistributionItem[]][] = analytics ? [
    ["Member categories", analytics.profession_distribution],
    ["Locations", analytics.location_distribution],
    ["Professions and industries", analytics.industry_distribution],
    ["Education", analytics.education_distribution],
  ] : [];
  return <section className="mx-auto max-w-6xl space-y-5">
    <header><h1 className="text-2xl font-bold">Member analytics</h1><p className="mt-1 text-sm text-muted-foreground">Aggregated General Member statistics using active filters.</p></header>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    <Card><CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
      <select aria-label="Filter by category" className="h-10 rounded-md border bg-background px-3 text-sm" value={filters.registrationCategory} onChange={(event) => { setLoading(true); setFilters({ ...filters, registrationCategory: event.target.value }); }}><option value="">All categories</option>{["business", "student", "professional", "government", "freelancer", "other"].map((value) => <option key={value}>{value}</option>)}</select>
      <select aria-label="Filter by account status" className="h-10 rounded-md border bg-background px-3 text-sm" value={filters.status} onChange={(event) => { setLoading(true); setFilters({ ...filters, status: event.target.value }); }}><option value="">All statuses</option>{["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"].map((value) => <option key={value}>{value}</option>)}</select>
      <Input aria-label="Filter by location" placeholder="Location" value={filters.location} onChange={(event) => { setLoading(true); setFilters({ ...filters, location: event.target.value }); }} />
      <Input aria-label="From date" type="date" value={filters.from} onChange={(event) => { setLoading(true); setFilters({ ...filters, from: event.target.value }); }} />
      <Input aria-label="To date" type="date" value={filters.to} onChange={(event) => { setLoading(true); setFilters({ ...filters, to: event.target.value }); }} />
    </CardContent></Card>
    {loading ? <p role="status">Loading analytics...</p> : analytics && <>
      <div className="grid gap-4 sm:grid-cols-2"><Card><CardHeader><CardTitle>Total matching members</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold">{analytics.total}</p></CardContent></Card><Card><CardHeader><CardTitle>Active members</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold">{analytics.active}</p></CardContent></Card></div>
      <div className="grid gap-4 lg:grid-cols-2">{charts.map(([title, rows]) => <Card key={title}><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent className="space-y-3">{rows.length === 0 ? <p className="text-sm text-muted-foreground">No data for these filters.</p> : rows.map((row) => <div key={row.label} className="flex items-center justify-between gap-4 text-sm"><span>{row.label}</span><span className="font-semibold">{row.count}</span></div>)}</CardContent></Card>)}</div>
      <Card><CardHeader><CardTitle>Member growth by month</CardTitle></CardHeader><CardContent className="flex flex-wrap gap-2">{analytics.growth_by_month.length ? analytics.growth_by_month.map((row) => <Badge key={row.month} variant="outline">{row.month}: {row.count}</Badge>) : <p className="text-sm text-muted-foreground">No growth data for these filters.</p>}</CardContent></Card>
    </>}
  </section>;
}

export function AdminRoleChangesPanel() {
  const { currentUser } = useAppContext();
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [changes, setChanges] = useState<RoleChange[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [memberResult, roleResult] = await Promise.all([
        apiRequest<ApiPage<AdminMember>>(`/api/admin/members?status=ACTIVE&search=${encodeURIComponent(search)}&page=1&limit=100`),
        apiRequest<ApiPage<RoleChange>>("/api/admin/role-changes?page=1&limit=20"),
      ]);
      setMembers(memberResult.data);
      setChanges(roleResult.data);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load role management data.");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function promote(member: AdminMember) {
    if (!window.confirm(`Make ${member.full_name} a System Admin? This grants administrative access.`)) return;
    setActingId(member.id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/members/${member.id}/promote`, { method: "POST" });
      setNotice(`${member.full_name} is now a System Admin. The change was recorded in the audit history.`);
      await load();
    } catch (promoteError) {
      setError(promoteError instanceof Error ? promoteError.message : "Unable to promote this member.");
    } finally {
      setActingId(null);
    }
  }

  async function demote(member: AdminMember) {
    if (!window.confirm(`Remove System Admin access for ${member.full_name}? They will return to General Member.`)) return;
    setActingId(member.id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/members/${member.id}/demote`, { method: "POST" });
      setNotice(`Removed System Admin role from ${member.full_name}. The change was recorded in the audit history.`);
      await load();
    } catch (demoteError) {
      setError(demoteError instanceof Error ? demoteError.message : "Unable to remove admin role.");
    } finally {
      setActingId(null);
    }
  }

  const adminMembers = members.filter((member) => member.role === "SYSTEM_ADMIN");
  const generalMembers = members.filter((member) => member.role === "GENERAL_MEMBER");

  return <section className="mx-auto max-w-6xl space-y-5">
    <header><h1 className="text-2xl font-bold">Role management</h1><p className="mt-1 text-sm text-muted-foreground">Grant or remove System Admin access for active members and review the audited role-change log.</p></header>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    <Input aria-label="Search active members" placeholder="Search active members by name, email, or city..." value={search} onChange={(event) => { setLoading(true); setSearch(event.target.value); }} />

    <Card>
      <CardHeader><CardTitle>System Administrators ({adminMembers.length})</CardTitle></CardHeader>
      <CardContent className="divide-y">
        {loading ? <p role="status" className="py-3 text-sm text-muted-foreground">Loading administrators...</p> : adminMembers.length === 0 ? <p className="py-3 text-sm text-muted-foreground">No matching System Administrators found.</p> : adminMembers.map((member) => {
          const isSelf = member.id === currentUser?.id;
          return (
            <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-medium">{member.full_name}</p>
                  <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px]">Admin</Badge>
                  {isSelf && <Badge variant="outline" className="text-[10px]">You</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">{member.email} · {member.registration_category} · {member.current_city ?? "Location not provided"}</p>
              </div>
              {isSelf ? (
                <span className="text-xs text-muted-foreground font-medium">Current admin session</span>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="border-red-300 text-red-600 hover:bg-red-50"
                  disabled={actingId === member.id}
                  onClick={() => void demote(member)}
                >
                  {actingId === member.id ? "Updating..." : "Remove Admin"}
                </Button>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle>Active General Members ({generalMembers.length})</CardTitle></CardHeader>
      <CardContent className="divide-y">
        {loading ? <p role="status" className="py-3 text-sm text-muted-foreground">Loading members...</p> : generalMembers.length === 0 ? <p className="py-3 text-sm text-muted-foreground">No active General Members found.</p> : generalMembers.map((member) => (
          <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div>
              <p className="font-medium">{member.full_name}</p>
              <p className="text-sm text-muted-foreground">{member.email} · {member.registration_category} · {member.current_city ?? "Location not provided"}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="border-primary text-primary hover:bg-orange-50"
              disabled={actingId === member.id}
              onClick={() => void promote(member)}
            >
              {actingId === member.id ? "Updating..." : "Make Admin"}
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>

    <Card><CardHeader><CardTitle>Role-change audit log</CardTitle></CardHeader><CardContent className="divide-y">{changes.length === 0 ? <p className="text-sm text-muted-foreground">No role changes recorded.</p> : changes.map((item) => <p key={item.id} className="py-3 text-sm"><strong>{item.target_name}</strong>: {item.previous_role === "SYSTEM_ADMIN" ? "Admin" : "General Member"} → {item.new_role === "SYSTEM_ADMIN" ? "Admin" : "General Member"} · by {item.changed_by_name} · {new Date(item.changed_at).toLocaleString()}</p>)}</CardContent></Card>
  </section>;
}
