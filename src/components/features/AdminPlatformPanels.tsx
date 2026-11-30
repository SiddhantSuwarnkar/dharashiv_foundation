"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { apiRequest } from "@/lib/api";
import type { ApiData, ApiJobApplication, ApiPage } from "@/types/api";

interface AdminRegistration {
  id: string;
  status: "REGISTERED" | "ATTENDED" | "CANCELLED";
  event_title: string;
  start_at: string;
  location: string | null;
  full_name: string;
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
    <div className="flex flex-wrap gap-2"><Input aria-label="Search applications" placeholder="Search applicants or jobs" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} /><select aria-label="Filter applications by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { setLoading(true); setPage(1); setStatus(event.target.value); }}><option value="">All statuses</option>{["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "REJECTED", "HIRED", "WITHDRAWN"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</select></div>
    <Card><CardContent className="divide-y p-5">
      {loading ? <p role="status">Loading applications...</p> : items.length === 0 ? <p className="text-sm text-muted-foreground">No applications found.</p> : items.map((item) => <article key={item.id} className="space-y-3 py-5 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{item.full_name} · {item.job_title}</h2><p className="text-sm text-muted-foreground">{item.email} · Applied {new Date(item.created_at).toLocaleDateString()}</p><p className="mt-2 whitespace-pre-wrap text-sm">{item.cover_letter}</p></div><Badge variant="outline">{item.status.replaceAll("_", " ")}</Badge></div>
        <label className="block space-y-1 text-sm">Private reviewer notes<textarea maxLength={10000} className="min-h-20 w-full rounded-md border bg-background px-3 py-2" value={notes[item.id] ?? item.reviewer_notes ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} /></label>
        <div className="flex flex-wrap gap-2"><select aria-label={`Review status for ${item.full_name}`} className="h-10 rounded-md border bg-background px-3 text-sm" value={item.status} onChange={(event) => void save(item, event.target.value as ApiJobApplication["status"])}>{["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "REJECTED", "HIRED"].map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</select><Button size="sm" variant="outline" onClick={() => void save(item, item.status)}>Save notes</Button><Button size="sm" variant="outline" onClick={() => void toggleHistory(item.id)}>Status history</Button></div>
        {history[item.id] && <ol className="space-y-1 rounded-lg bg-muted/40 p-3 text-sm">{history[item.id].map((row, index) => <li key={`${row.changed_at}-${index}`}>{row.previous_status ?? "Submitted"} → {row.new_status} · {row.changed_by_name} · {new Date(row.changed_at).toLocaleString()}</li>)}</ol>}
      </article>)}
    </CardContent></Card>
    {!loading && totalPages > 1 && <div className="flex items-center justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button></div>}
  </section>;
}

export function AdminRegistrationsPanel() {
  const [items, setItems] = useState<AdminRegistration[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: String(page), limit: String(pageLimit), search, sort: "created_at", order: "DESC" });
      if (status) query.set("status", status);
      const result = await apiRequest<ApiPage<AdminRegistration>>(`/api/admin/registrations?${query}`);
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
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function update(id: string, nextStatus: AdminRegistration["status"]) {
    try {
      await apiRequest(`/api/events/registrations/${id}`, { method: "PATCH", body: JSON.stringify({ status: nextStatus }) });
      setNotice("Registration status updated.");
      await load();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update registration.");
    }
  }

  return <section className="mx-auto max-w-6xl space-y-5">
    <header><h1 className="text-2xl font-bold">Event registrations</h1><p className="mt-1 text-sm text-muted-foreground">Review attendance and simulated-payment records. A “PAID” record is simulated only; no real charge was made.</p></header>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    <div className="flex flex-wrap gap-2"><Input aria-label="Search registrations" placeholder="Search event or member" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} /><select aria-label="Filter registrations by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { setLoading(true); setPage(1); setStatus(event.target.value); }}><option value="">All statuses</option>{["REGISTERED", "ATTENDED", "CANCELLED"].map((item) => <option key={item}>{item}</option>)}</select></div>
    <Card><CardContent className="divide-y p-5">{loading ? <p role="status">Loading registrations...</p> : items.length === 0 ? <p className="text-sm text-muted-foreground">No registrations found.</p> : items.map((item) => <article key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"><div><h2 className="font-semibold">{item.event_title}</h2><p className="text-sm text-muted-foreground">{item.full_name} · {new Date(item.start_at).toLocaleString()} · {item.location ?? "Location not specified"}</p><p className="mt-1 text-xs text-muted-foreground">Payment: {item.payment_status === "PAID" ? "SIMULATED (no real charge)" : item.payment_status}{item.payment_amount == null ? "" : ` · INR ${Number(item.payment_amount).toFixed(2)}`}{item.transaction_reference ? ` · ${item.transaction_reference}` : ""}</p></div><select aria-label={`Registration status for ${item.full_name}`} className="h-10 rounded-md border bg-background px-3 text-sm" value={item.status} onChange={(event) => void update(item.id, event.target.value as AdminRegistration["status"])}>{["REGISTERED", "ATTENDED", "CANCELLED"].map((value) => <option key={value}>{value}</option>)}</select></article>)}</CardContent></Card>
    {!loading && totalPages > 1 && <div className="flex items-center justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button></div>}
  </section>;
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
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [changes, setChanges] = useState<RoleChange[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      const [memberResult, roleResult] = await Promise.all([
        apiRequest<ApiPage<AdminMember>>(`/api/admin/members?status=ACTIVE&search=${encodeURIComponent(search)}&page=1&limit=20`),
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
    if (!window.confirm(`Promote ${member.full_name} to System Admin? This grants administrative access.`)) return;
    try {
      await apiRequest(`/api/admin/members/${member.id}/promote`, { method: "POST" });
      setNotice(`${member.full_name} was promoted. The change was recorded in the audit history.`);
      await load();
    } catch (promoteError) {
      setError(promoteError instanceof Error ? promoteError.message : "Unable to promote this member.");
    }
  }
  return <section className="mx-auto max-w-6xl space-y-5">
    <header><h1 className="text-2xl font-bold">Role management</h1><p className="mt-1 text-sm text-muted-foreground">Promote active General Members and review the audited role-change log.</p></header>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    <Card><CardHeader><CardTitle>Active members</CardTitle></CardHeader><CardContent className="space-y-3"><Input aria-label="Search active members" placeholder="Search active members" value={search} onChange={(event) => { setLoading(true); setSearch(event.target.value); }} />
      {loading ? <p role="status">Loading members...</p> : members.filter((member) => member.role === "GENERAL_MEMBER").length === 0 ? <p className="text-sm text-muted-foreground">No active General Members found.</p> : members.filter((member) => member.role === "GENERAL_MEMBER").map((member) => <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3 last:border-0"><div><p className="font-medium">{member.full_name}</p><p className="text-sm text-muted-foreground">{member.email} · {member.registration_category} · {member.current_city ?? "Location not provided"}</p></div><Button size="sm" variant="outline" onClick={() => void promote(member)}>Promote to System Admin</Button></div>)}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Role-change audit log</CardTitle></CardHeader><CardContent className="divide-y">{changes.length === 0 ? <p className="text-sm text-muted-foreground">No role changes recorded.</p> : changes.map((item) => <p key={item.id} className="py-3 text-sm"><strong>{item.target_name}</strong>: {item.previous_role} → {item.new_role} · by {item.changed_by_name} · {new Date(item.changed_at).toLocaleString()}</p>)}</CardContent></Card>
  </section>;
}
