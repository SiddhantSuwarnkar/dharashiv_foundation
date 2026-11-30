"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, MapPin } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { apiRequest } from "@/lib/api";
import type { ApiData, ApiEvent, ApiPage } from "@/types/api";

interface ApiRegistration {
  id: string;
  event_id: string;
  user_id: string;
  status: "REGISTERED" | "ATTENDED" | "CANCELLED";
  event_title: string;
  start_at: string;
  location: string | null;
  full_name: string;
  payment_status: string;
  transaction_reference: string | null;
  payment_amount: number | null;
}

function localDateTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function formatDate(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function EventsPanel({ admin = false }: { admin?: boolean }) {
  const { currentUser } = useAppContext();
  const [events, setEvents] = useState<ApiEvent[]>([]);
  const [registrations, setRegistrations] = useState<ApiRegistration[]>([]);
  const [registrationPage, setRegistrationPage] = useState(1);
  const [registrationTotalPages, setRegistrationTotalPages] = useState(1);
  const [registrationEventId, setRegistrationEventId] = useState<string | null>(null);
  const [registrationsLoading, setRegistrationsLoading] = useState(false);
  const [showRegistrations, setShowRegistrations] = useState(false);
  const [editing, setEditing] = useState<ApiEvent | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [eventStatus, setEventStatus] = useState("");
  const [eventSort, setEventSort] = useState("start_at");
  const [eventOrder, setEventOrder] = useState("ASC");
  const [registrationSearch, setRegistrationSearch] = useState("");
  const [registrationStatus, setRegistrationStatus] = useState("");
  const [registrationSort, setRegistrationSort] = useState("created_at");
  const [registrationOrder, setRegistrationOrder] = useState("DESC");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    organizer: "",
    startAt: "",
    endAt: "",
    location: "",
    registrationInfo: "",
    status: "UPCOMING" as ApiEvent["status"],
    registrationDeadline: "",
    capacity: "",
    isPaid: false,
    registrationFee: "0",
  });
  const registrationsRequest = useRef(0);
  const isAdmin = admin && currentUser?.applicationRole === "SYSTEM_ADMIN";

  const loadEvents = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: String(page), limit: "10", search, sort: eventSort, order: eventOrder });
      if (isAdmin && eventStatus) query.set("status", eventStatus);
      const result = await apiRequest<ApiPage<ApiEvent>>(`/api/events?${query}`);
      setEvents(result.data);
      setTotalPages(result.pagination.totalPages);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load events.");
    } finally {
      setLoading(false);
    }
  }, [eventOrder, eventSort, eventStatus, isAdmin, page, search]);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), limit: "10", search, sort: eventSort, order: eventOrder });
    if (isAdmin && eventStatus) query.set("status", eventStatus);
    apiRequest<ApiPage<ApiEvent>>(`/api/events?${query}`)
      .then((result) => {
        if (active) {
          setEvents(result.data);
          setTotalPages(result.pagination.totalPages);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load events.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [eventOrder, eventSort, eventStatus, isAdmin, page, search]);

  function startEdit(event?: ApiEvent) {
    setEditing(event ?? null);
    setForm({
      title: event?.title ?? "",
      description: event?.description ?? "",
      organizer: event?.organizer ?? "",
      startAt: localDateTime(event?.start_at),
      endAt: localDateTime(event?.end_at),
      location: event?.location ?? "",
      registrationInfo: event?.registration_info ?? "",
      status: event?.status ?? "UPCOMING",
      registrationDeadline: localDateTime(event?.registration_deadline),
      capacity: event?.capacity == null ? "" : String(event.capacity),
      isPaid: event?.is_paid ?? false,
      registrationFee: String(event?.registration_fee ?? 0),
    });
  }

  async function saveEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<ApiData<ApiEvent>>(editing ? `/api/events/${editing.id}` : "/api/events", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          ...form,
          startAt: new Date(form.startAt).toISOString(),
          endAt: form.endAt ? new Date(form.endAt).toISOString() : null,
          registrationDeadline: form.registrationDeadline ? new Date(form.registrationDeadline).toISOString() : null,
          capacity: form.capacity === "" ? null : Number(form.capacity),
          registrationFee: form.isPaid ? Number(form.registrationFee) : 0,
        }),
      });
      setEditing(null);
      setCreating(false);
      setLoading(true);
      setNotice(editing ? "Event updated." : "Event created.");
      await loadEvents();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save the event.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteEvent(eventId: string) {
    if (!window.confirm("Delete this event? Events with registrations must be cancelled instead.")) return;
    try {
      await apiRequest(`/api/events/${eventId}`, { method: "DELETE" });
      setNotice("Event deleted.");
      await loadEvents();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete the event.");
    }
  }

  async function register(event: ApiEvent) {
    const body = event.is_paid
      ? (() => {
          if (!window.confirm(`This is a simulated payment of ₹${Number(event.registration_fee ?? 0).toFixed(2)}. No real money will be charged. Continue?`)) return null;
          return { confirmMockPayment: true };
        })()
      : {};
    if (body === null) return;
    try {
      const result = await apiRequest<ApiData<{ payment_simulated?: boolean; payment?: { transaction_reference?: string } }>>(`/api/events/${event.id}/registrations`, { method: "POST", body: JSON.stringify(body) });
      setLoading(true);
      setNotice(result.data.payment_simulated
        ? `Registration confirmed. Simulated payment reference: ${result.data.payment?.transaction_reference ?? "recorded"}. No real payment was taken.`
        : "You are registered for this event.");
      await loadEvents();
    } catch (registrationError) {
      setError(registrationError instanceof Error ? registrationError.message : "Unable to register.");
    }
  }

  async function cancelRegistration(event: ApiEvent) {
    try {
      await apiRequest(`/api/events/${event.id}/registrations/mine`, { method: "DELETE" });
      setLoading(true);
      setNotice("Your registration was cancelled.");
      await loadEvents();
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "Unable to cancel registration.");
    }
  }

  async function loadRegistrations(
    eventId?: string,
    requestedPage = 1,
    filters: { search: string; status: string; sort: string; order: string } = {
      search: registrationSearch, status: registrationStatus,
      sort: registrationSort, order: registrationOrder,
    }
  ) {
    const requestId = ++registrationsRequest.current;
    setRegistrationsLoading(true);
    try {
      const query = new URLSearchParams({
        page: String(requestedPage), limit: "10", search: filters.search,
        sort: filters.sort, order: filters.order,
      });
      if (filters.status) query.set("status", filters.status);
      const route = eventId
        ? `/api/events/${eventId}/registrations`
        : "/api/events/registrations/mine";
      const result = await apiRequest<ApiPage<ApiRegistration>>(`${route}?${query}`);
      if (requestId !== registrationsRequest.current) return;
      setRegistrations(result.data);
      setRegistrationPage(result.pagination.page);
      setRegistrationTotalPages(result.pagination.totalPages);
      setRegistrationEventId(eventId ?? null);
      setShowRegistrations(true);
      setError(null);
      if (eventId) setNotice(`Loaded ${result.data.length} registration(s).`);
    } catch (loadError) {
      if (requestId === registrationsRequest.current) {
        setError(loadError instanceof Error ? loadError.message : "Unable to load registrations.");
      }
    } finally {
      if (requestId === registrationsRequest.current) setRegistrationsLoading(false);
    }
  }

  function changeRegistrationFilters(
    eventId: string | undefined,
    updates: Partial<{ search: string; status: string; sort: string; order: string }>
  ) {
    const filters = {
      search: updates.search ?? registrationSearch,
      status: updates.status ?? registrationStatus,
      sort: updates.sort ?? registrationSort,
      order: updates.order ?? registrationOrder,
    };
    if (updates.search !== undefined) setRegistrationSearch(updates.search);
    if (updates.status !== undefined) setRegistrationStatus(updates.status);
    if (updates.sort !== undefined) setRegistrationSort(updates.sort);
    if (updates.order !== undefined) setRegistrationOrder(updates.order);
    void loadRegistrations(eventId, 1, filters);
  }

  async function updateRegistration(registrationId: string, status: ApiRegistration["status"]) {
    try {
      await apiRequest(`/api/events/registrations/${registrationId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadRegistrations(registrationEventId ?? undefined, registrationPage);
      setNotice("Attendance status updated.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update registration.");
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-2xl font-bold tracking-tight">{isAdmin ? "Manage Events" : "Events"}</h1><p className="mt-1 text-sm text-muted-foreground">{isAdmin ? "Create and manage foundation events." : "Discover events and manage your registrations."}</p></div>
        <div className="flex gap-2">{!isAdmin && <Button variant="outline" onClick={() => void loadRegistrations()}>My registrations</Button>}{isAdmin && <Button onClick={() => { startEdit(); setCreating(true); }}>Create event</Button>}</div>
      </header>
      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search events" className="max-w-sm" placeholder="Search events" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} />
        {isAdmin && <select aria-label="Filter events by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={eventStatus} onChange={(event) => { setLoading(true); setPage(1); setEventStatus(event.target.value); }}><option value="">All statuses</option>{["DRAFT", "UPCOMING", "ONGOING", "COMPLETED", "CANCELLED"].map((item) => <option key={item} value={item}>{item}</option>)}</select>}
        <select aria-label="Sort events" className="h-10 rounded-md border bg-background px-3 text-sm" value={`${eventSort}:${eventOrder}`} onChange={(event) => { const [sort, order] = event.target.value.split(":"); setLoading(true); setPage(1); setEventSort(sort); setEventOrder(order); }}><option value="start_at:ASC">Soonest first</option><option value="start_at:DESC">Latest first</option><option value="title:ASC">Title A–Z</option><option value="created_at:DESC">Recently added</option><option value="status:ASC">Status</option></select>
      </div>

      {showRegistrations && <Card><CardHeader><CardTitle>{isAdmin ? "Event registrations" : "My registrations"}</CardTitle></CardHeader><CardContent className="space-y-3">
        <RegistrationFilters search={registrationSearch} setSearch={(value) => changeRegistrationFilters(registrationEventId ?? undefined, { search: value })} status={registrationStatus} setStatus={(value) => changeRegistrationFilters(registrationEventId ?? undefined, { status: value })} sort={`${registrationSort}:${registrationOrder}`} setSort={(value) => { const [sort, order] = value.split(":"); changeRegistrationFilters(registrationEventId ?? undefined, { sort, order }); }} />
        {registrationsLoading ? <p role="status">Loading registrations...</p> : registrations.length === 0 ? <p className="text-sm text-muted-foreground">No registrations found.</p> : registrations.map((registration) => <div key={registration.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-2 last:border-0"><div><p className="font-medium">{registration.event_title}</p><p className="text-sm text-muted-foreground">{formatDate(registration.start_at)} · {registration.location ?? "Location not specified"} {isAdmin && `· ${registration.full_name}`}</p><p className="text-xs text-muted-foreground">Payment: {registration.payment_status}{registration.payment_amount != null ? ` · ₹${Number(registration.payment_amount).toFixed(2)}` : ""}{registration.transaction_reference ? ` · ${registration.transaction_reference}` : ""}</p></div>{isAdmin ? <select aria-label={`Attendance status for ${registration.full_name}`} className="h-9 rounded-md border bg-background px-2 text-sm" value={registration.status} onChange={(event) => void updateRegistration(registration.id, event.target.value as ApiRegistration["status"])}><option value="REGISTERED">Registered</option><option value="ATTENDED">Attended</option><option value="CANCELLED">Cancelled</option></select> : <Badge variant="outline">{registration.status}</Badge>}</div>)}
        {registrationTotalPages > 1 && <div className="flex items-center justify-center gap-3"><Button size="sm" variant="outline" disabled={registrationsLoading || registrationPage <= 1} onClick={() => void loadRegistrations(registrationEventId ?? undefined, registrationPage - 1)}>Previous</Button><span className="text-sm">Page {registrationPage} of {registrationTotalPages}</span><Button size="sm" variant="outline" disabled={registrationsLoading || registrationPage >= registrationTotalPages} onClick={() => void loadRegistrations(registrationEventId ?? undefined, registrationPage + 1)}>Next</Button></div>}
      </CardContent></Card>}

      {loading ? <p role="status">Loading events...</p> : events.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center"><CalendarDays className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">No events scheduled</p><p className="mt-1 text-sm text-muted-foreground">Check back later for updates.</p></div> : <div className="space-y-4">{events.map((event) => <Card key={event.id}><CardContent className="flex flex-wrap items-start justify-between gap-4 p-5"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{event.title}</h2><Badge variant="outline">{event.status}</Badge></div><p className="mt-1 text-sm text-muted-foreground">{formatDate(event.start_at)}{event.end_at ? ` – ${formatDate(event.end_at)}` : ""}</p><p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-4 w-4" />{event.location || "Location not specified"}</p>{event.capacity != null && <p className="mt-2 text-sm text-muted-foreground">{event.registered_count ?? 0} / {event.capacity} registered{event.available_seats != null ? ` · ${event.available_seats} seats left` : ""}</p>}{event.is_paid && <p className="mt-1 text-sm font-medium">Simulated payment: ₹{Number(event.registration_fee ?? 0).toFixed(2)} (no real payment processing)</p>}{event.registration_deadline && <p className="mt-1 text-sm text-muted-foreground">Registration closes {formatDate(event.registration_deadline)}</p>}<p className="mt-3 whitespace-pre-wrap text-sm">{event.description}</p>{event.registration_info && <p className="mt-2 whitespace-pre-wrap text-sm"><strong>Registration:</strong> {event.registration_info}</p>}</div>
          {isAdmin ? <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => startEdit(event)}>Edit</Button><Button size="sm" variant="outline" onClick={() => void loadRegistrations(event.id)}>View registrations</Button><Button size="sm" variant="outline" onClick={() => void deleteEvent(event.id)}>Delete</Button></div> : event.my_registration_status === "REGISTERED" ? <Button variant="outline" onClick={() => void cancelRegistration(event)}>Cancel registration</Button> : <Button disabled={event.available_seats === 0 || event.status !== "UPCOMING" || event.my_registration_status === "ATTENDED"} onClick={() => void register(event)}>Register</Button>}</CardContent></Card>)}</div>}
      {!loading && totalPages > 1 && <div className="flex justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</Button><span className="self-center text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button></div>}

      {(editing || creating) && isAdmin && <Card className="border-orange-100 shadow-sm"><CardHeader><CardTitle>{editing ? "Edit event" : "Create event"}</CardTitle><p className="text-sm text-muted-foreground">Add the event details and set its status for members.</p></CardHeader><CardContent><EventForm form={form} setForm={setForm} submit={saveEvent} saving={saving} cancel={() => { setEditing(null); setCreating(false); }} /></CardContent></Card>}
    </div>
  );
}

type EventFormValues = {
  title: string;
  description: string;
  organizer: string;
  startAt: string;
  endAt: string;
  location: string;
  registrationInfo: string;
  status: ApiEvent["status"];
  registrationDeadline: string;
  capacity: string;
  isPaid: boolean;
  registrationFee: string;
};

function EventForm({
  form,
  setForm,
  submit,
  saving,
  cancel,
}: {
  form: EventFormValues;
  setForm: (form: EventFormValues) => void;
  submit: (event: React.FormEvent<HTMLFormElement>) => void;
  saving: boolean;
  cancel: () => void;
}) {
  return <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
    <label htmlFor="event-title" className="space-y-1.5 text-sm font-medium">Event title<Input id="event-title" required maxLength={255} placeholder="Event title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
    <label htmlFor="event-organizer" className="space-y-1.5 text-sm font-medium">Organizer<Input id="event-organizer" maxLength={255} placeholder="Organizer" value={form.organizer} onChange={(event) => setForm({ ...form, organizer: event.target.value })} /></label>
    <label htmlFor="event-start" className="space-y-1.5 text-sm font-medium">Start date and time<input id="event-start" required type="datetime-local" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.startAt} onChange={(event) => setForm({ ...form, startAt: event.target.value })} /></label>
    <label htmlFor="event-end" className="space-y-1.5 text-sm font-medium">End date and time <span className="font-normal text-muted-foreground">(optional)</span><input id="event-end" type="datetime-local" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.endAt} onChange={(event) => setForm({ ...form, endAt: event.target.value })} /></label>
    <label htmlFor="event-location" className="space-y-1.5 text-sm font-medium">Location<Input id="event-location" maxLength={255} placeholder="Location" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></label>
    <label htmlFor="event-status" className="space-y-1.5 text-sm font-medium">Status<select id="event-status" className="h-10 w-full rounded-md border bg-background px-3 text-sm font-normal" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as ApiEvent["status"] })}>{["DRAFT", "UPCOMING", "ONGOING", "COMPLETED", "CANCELLED"].map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
    <label htmlFor="event-deadline" className="space-y-1.5 text-sm font-medium">Registration deadline<input id="event-deadline" type="datetime-local" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.registrationDeadline} onChange={(event) => setForm({ ...form, registrationDeadline: event.target.value })} /></label>
    <label htmlFor="event-capacity" className="space-y-1.5 text-sm font-medium">Capacity (blank for unlimited)<Input id="event-capacity" type="number" min="0" step="1" value={form.capacity} onChange={(event) => setForm({ ...form, capacity: event.target.value })} /></label>
    <label className="flex items-center gap-2 rounded-md border p-3 text-sm"><input type="checkbox" checked={form.isPaid} onChange={(event) => setForm({ ...form, isPaid: event.target.checked })} />Paid registration (simulated only)</label>
    {form.isPaid && <label htmlFor="event-fee" className="space-y-1.5 text-sm font-medium">Registration fee (INR)<Input id="event-fee" required type="number" min="0" step="0.01" value={form.registrationFee} onChange={(event) => setForm({ ...form, registrationFee: event.target.value })} /></label>}
    <label htmlFor="event-registration-info" className="space-y-1.5 text-sm font-medium sm:col-span-2">Registration information <span className="font-normal text-muted-foreground">(optional)</span><textarea id="event-registration-info" maxLength={10000} placeholder="How members can register or participate" className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" value={form.registrationInfo} onChange={(event) => setForm({ ...form, registrationInfo: event.target.value })} /></label>
    <label htmlFor="event-description" className="space-y-1.5 text-sm font-medium sm:col-span-2">Description<textarea id="event-description" required maxLength={10000} placeholder="Describe the event" className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
    <div className="flex gap-2 border-t pt-4 sm:col-span-2"><Button disabled={saving}>{saving ? "Saving..." : "Save event"}</Button><Button type="button" variant="outline" onClick={cancel}>Cancel</Button></div>
  </form>;
}

function RegistrationFilters({
  search,
  setSearch,
  status,
  setStatus,
  sort,
  setSort,
}: {
  search: string;
  setSearch: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
  sort: string;
  setSort: (value: string) => void;
}) {
  return <div className="flex flex-wrap gap-2">
    <Input aria-label="Search registrations" placeholder="Search events or members" value={search} onChange={(event) => setSearch(event.target.value)} />
    <select aria-label="Filter registrations by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{["REGISTERED", "ATTENDED", "CANCELLED"].map((item) => <option key={item} value={item}>{item}</option>)}</select>
    <select aria-label="Sort registrations" className="h-10 rounded-md border bg-background px-3 text-sm" value={sort} onChange={(event) => setSort(event.target.value)}><option value="created_at:DESC">Newest first</option><option value="created_at:ASC">Oldest first</option><option value="event_start:ASC">Event date</option><option value="event_title:ASC">Event A–Z</option><option value="full_name:ASC">Member A–Z</option></select>
  </div>;
}
