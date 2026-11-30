"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, Clock, Info, MapPin, X } from "lucide-react";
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
  email?: string;
  phone?: string;
  notes?: string | null;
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
  const { currentUser, applicationProfile } = useAppContext();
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

  // Event Registration Confirmation Modal State
  const [registeringEvent, setRegisteringEvent] = useState<ApiEvent | null>(null);
  const [registrationSubmitting, setRegistrationSubmitting] = useState(false);
  const [registerForm, setRegisterForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    notes: "",
    confirmMockPayment: false,
  });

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
  const isAdmin = admin && currentUser?.applicationRole === "SYSTEM_ADMIN";
  const registrationsRequest = useRef(0);

  const loadEvents = useCallback(async () => {
    try {
      const query = new URLSearchParams({
        page: String(page),
        limit: "10",
        search,
        sort: eventSort,
        order: eventOrder,
      });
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
    const query = new URLSearchParams({
      page: String(page),
      limit: "10",
      search,
      sort: eventSort,
      order: eventOrder,
    });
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
    setError(null);
    setNotice(null);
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
    setError(null);
    setNotice(null);

    // Client-side validation checks
    if (!form.title.trim()) {
      setError("Please enter an event title.");
      return;
    }
    if (!form.startAt) {
      setError("Please select the event start date and time.");
      return;
    }

    const startDate = new Date(form.startAt);
    if (isNaN(startDate.getTime())) {
      setError("Please provide a valid start date and time.");
      return;
    }

    if (form.endAt) {
      const endDate = new Date(form.endAt);
      if (isNaN(endDate.getTime())) {
        setError("Please provide a valid end date and time.");
        return;
      }
      if (endDate <= startDate) {
        setError("Event end time must be later than the start time.");
        return;
      }
    }

    if (form.registrationDeadline) {
      const deadlineDate = new Date(form.registrationDeadline);
      if (isNaN(deadlineDate.getTime())) {
        setError("Please provide a valid registration deadline.");
        return;
      }
      if (deadlineDate >= startDate) {
        setError("Registration deadline must close before the event starts (cannot be equal to or later than the start time).");
        return;
      }
    }

    if (form.isPaid) {
      const fee = Number(form.registrationFee);
      if (!Number.isFinite(fee) || fee <= 0) {
        setError("Please enter a valid registration fee greater than 0 for a paid event.");
        return;
      }
    }

    if (form.capacity !== "") {
      const cap = Number(form.capacity);
      if (!Number.isInteger(cap) || cap < 0) {
        setError("Capacity must be a non-negative whole number (or left empty for unlimited).");
        return;
      }
    }

    setSaving(true);
    try {
      await apiRequest<ApiData<ApiEvent>>(editing ? `/api/events/${editing.id}` : "/api/events", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          ...form,
          title: form.title.trim(),
          description: form.description.trim(),
          organizer: form.organizer.trim() || null,
          location: form.location.trim() || null,
          registrationInfo: form.registrationInfo.trim() || null,
          startAt: startDate.toISOString(),
          endAt: form.endAt ? new Date(form.endAt).toISOString() : null,
          registrationDeadline: form.registrationDeadline ? new Date(form.registrationDeadline).toISOString() : null,
          capacity: form.capacity === "" ? null : Number(form.capacity),
          registrationFee: form.isPaid ? Number(form.registrationFee) : 0,
        }),
      });
      setEditing(null);
      setCreating(false);
      setLoading(true);
      setNotice(editing ? "Event updated successfully." : "Event created successfully.");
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

  function startRegistration(event: ApiEvent) {
    setRegisterForm({
      fullName: applicationProfile?.full_name || currentUser?.name || "",
      email: applicationProfile?.email || currentUser?.email || "",
      phone: applicationProfile?.whatsapp_mobile || applicationProfile?.calling_mobile || "",
      notes: "",
      confirmMockPayment: false,
    });
    setRegisteringEvent(event);
  }

  async function submitRegistration(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!registeringEvent) return;
    if (registeringEvent.is_paid && !registerForm.confirmMockPayment) {
      setError("Please check the confirmation box for the simulated registration payment.");
      return;
    }
    setRegistrationSubmitting(true);
    setError(null);
    try {
      const body = {
        fullName: registerForm.fullName.trim(),
        email: registerForm.email.trim(),
        phone: registerForm.phone.trim(),
        notes: registerForm.notes.trim() || undefined,
        confirmMockPayment: registeringEvent.is_paid ? true : undefined,
      };
      const result = await apiRequest<ApiData<{ payment_simulated?: boolean; payment?: { transaction_reference?: string } }>>(
        `/api/events/${registeringEvent.id}/registrations`,
        { method: "POST", body: JSON.stringify(body) }
      );
      setRegisteringEvent(null);
      setLoading(true);
      setNotice(
        result.data.payment_simulated
          ? `Registration confirmed! Simulated payment reference: ${result.data.payment?.transaction_reference ?? "recorded"}. No real payment was charged.`
          : `Your registration for "${registeringEvent.title}" is confirmed!`
      );
      await loadEvents();
    } catch (registrationError) {
      setError(registrationError instanceof Error ? registrationError.message : "Unable to register.");
    } finally {
      setRegistrationSubmitting(false);
    }
  }

  async function cancelRegistration(event: ApiEvent) {
    if (!window.confirm(`Cancel your registration for "${event.title}"?`)) return;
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
      if (requestId !== registrationsRequest.current) return;
      setError(loadError instanceof Error ? loadError.message : "Unable to load registrations.");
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
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{isAdmin ? "Manage Events" : "Events"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isAdmin ? "Create and manage foundation events and attendees." : "Discover events and manage your event registrations."}
          </p>
        </div>
        <div className="flex gap-2">
          {!isAdmin && <Button variant="outline" onClick={() => void loadRegistrations()}>My registrations</Button>}
          {isAdmin && <Button onClick={() => { startEdit(); setCreating(true); }}>Create event</Button>}
        </div>
      </header>

      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}

      {/* Admin Event Create/Edit Form */}
      {(editing || creating) && isAdmin && (
        <Card className="border-orange-200 shadow-md">
          <CardHeader>
            <div className="flex items-center justify-between gap-4">
              <div>
                <CardTitle>{editing ? "Edit event" : "Create new event"}</CardTitle>
                <p className="text-sm text-muted-foreground">Add the event details, venue, dates, and attendee settings.</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => { setEditing(null); setCreating(false); setError(null); }}>
                Cancel
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <EventForm
              form={form}
              setForm={setForm}
              submit={saveEvent}
              saving={saving}
              error={error}
              isEditing={Boolean(editing)}
              cancel={() => { setEditing(null); setCreating(false); setError(null); }}
            />
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search events" className="max-w-sm" placeholder="Search events..." value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} />
        {isAdmin && (
          <select aria-label="Filter events by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={eventStatus} onChange={(event) => { setLoading(true); setPage(1); setEventStatus(event.target.value); }}>
            <option value="">All statuses</option>
            {["DRAFT", "UPCOMING", "ONGOING", "COMPLETED", "CANCELLED"].map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        )}
        <select aria-label="Sort events" className="h-10 rounded-md border bg-background px-3 text-sm" value={`${eventSort}:${eventOrder}`} onChange={(event) => { const [sort, order] = event.target.value.split(":"); setLoading(true); setPage(1); setEventSort(sort); setEventOrder(order); }}>
          <option value="start_at:ASC">Soonest first</option>
          <option value="start_at:DESC">Latest first</option>
          <option value="title:ASC">Title A–Z</option>
          <option value="created_at:DESC">Recently added</option>
          <option value="status:ASC">Status</option>
        </select>
      </div>

      {/* Registrations List Section */}
      {showRegistrations && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{isAdmin ? "Event Registrations & Attendees" : "My Registrations"}</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setShowRegistrations(false)}>Close</Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <RegistrationFilters
              search={registrationSearch}
              setSearch={(value) => changeRegistrationFilters(registrationEventId ?? undefined, { search: value })}
              status={registrationStatus}
              setStatus={(value) => changeRegistrationFilters(registrationEventId ?? undefined, { status: value })}
              sort={`${registrationSort}:${registrationOrder}`}
              setSort={(value) => { const [sort, order] = value.split(":"); changeRegistrationFilters(registrationEventId ?? undefined, { sort, order }); }}
            />
            {registrationsLoading ? (
              <p role="status" className="text-sm text-muted-foreground py-4">Loading registrations...</p>
            ) : registrations.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">No registrations found.</p>
            ) : (
              <div className="space-y-3">
                {registrations.map((registration) => (
                  <div key={registration.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3 last:border-0">
                    <div className="space-y-1">
                      <p className="font-semibold text-base">{registration.event_title}</p>
                      <p className="text-sm text-muted-foreground flex flex-wrap items-center gap-1.5">
                        <span>{formatDate(registration.start_at)}</span>
                        <span>·</span>
                        <span>{registration.location ?? "Location not specified"}</span>
                        {isAdmin && <span className="font-medium text-foreground">· Attendee: {registration.full_name}</span>}
                      </p>
                      {isAdmin && (
                        <div className="text-xs text-muted-foreground space-y-0.5 pt-1 bg-muted/20 p-2 rounded-md">
                          {registration.email && <p>Email: <span className="text-foreground font-medium">{registration.email}</span></p>}
                          {registration.phone && <p>Phone: <span className="text-foreground font-medium">{registration.phone}</span></p>}
                          {registration.notes && <p className="italic text-foreground/80 mt-1">Note: &ldquo;{registration.notes}&rdquo;</p>}
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground pt-1">
                        Payment: <Badge variant="outline" className="text-[10px] py-0">{registration.payment_status}</Badge>
                        {registration.payment_amount != null && ` · ₹${Number(registration.payment_amount).toFixed(2)}`}
                        {registration.transaction_reference && ` (Ref: ${registration.transaction_reference})`}
                      </p>
                    </div>

                    {isAdmin ? (
                      <select
                        aria-label={`Attendance status for ${registration.full_name}`}
                        className="h-9 rounded-md border bg-background px-2 text-sm self-start sm:self-center"
                        value={registration.status}
                        onChange={(event) => void updateRegistration(registration.id, event.target.value as ApiRegistration["status"])}
                      >
                        <option value="REGISTERED">Registered</option>
                        <option value="ATTENDED">Attended</option>
                        <option value="CANCELLED">Cancelled</option>
                      </select>
                    ) : (
                      <Badge variant="outline">{registration.status}</Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
            {registrationTotalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <Button size="sm" variant="outline" disabled={registrationsLoading || registrationPage <= 1} onClick={() => void loadRegistrations(registrationEventId ?? undefined, registrationPage - 1)}>
                  Previous
                </Button>
                <span className="text-sm">Page {registrationPage} of {registrationTotalPages}</span>
                <Button size="sm" variant="outline" disabled={registrationsLoading || registrationPage >= registrationTotalPages} onClick={() => void loadRegistrations(registrationEventId ?? undefined, registrationPage + 1)}>
                  Next
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Events Feed */}
      {loading ? (
        <p role="status">Loading events...</p>
      ) : events.length === 0 ? (
        <div className="text-center py-12 border border-dashed border-orange-200/60 rounded-2xl bg-card shadow-sm">
          <div className="mx-auto h-12 w-12 bg-orange-100 rounded-full flex items-center justify-center mb-4">
            <CalendarDays className="h-6 w-6 text-primary" />
          </div>
          <h3 className="text-lg font-medium mb-1">No events scheduled</h3>
          <p className="text-sm text-muted-foreground">Check back later for upcoming events.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {events.map((event) => {
            const d = new Date(event.start_at);
            const isValid = !isNaN(d.getTime());
            const day = isValid ? d.getDate().toString() : "1";
            const month = isValid
              ? d.toLocaleDateString(undefined, { month: "short" }).toUpperCase()
              : "EVENT";
            const timeStr = isValid
              ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) +
                (event.end_at ? ` - ${new Date(event.end_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}` : "")
              : "TBA";

            return (
              <Card key={event.id} variant="beige" className="overflow-hidden">
                <CardContent className="p-0">
                  <div className="flex flex-col md:flex-row">
                    <div className="bg-transparent p-6 md:w-32 flex flex-col justify-center items-center md:border-r border-[#E8E3DD] border-b md:border-b-0 text-center shrink-0">
                      <span className="font-bold text-3xl text-primary">{day}</span>
                      <span className="font-semibold text-sm uppercase tracking-widest text-muted-foreground mt-1">
                        {month}
                      </span>
                    </div>
                    <div className="p-6 flex-1">
                      <div className="flex justify-between items-start mb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="secondary"
                            className="bg-orange-100 text-primary uppercase text-[10px] border-orange-200/50 font-bold"
                          >
                            {event.status === "UPCOMING" ? "EVENT" : event.status}
                          </Badge>
                          {event.is_paid && (
                            <Badge variant="secondary" className="text-xs bg-amber-100 text-amber-800">
                              ₹{Number(event.registration_fee ?? 0).toFixed(0)} Fee
                            </Badge>
                          )}
                        </div>
                        <span className="text-xs font-medium text-green-600">
                          {event.status === "UPCOMING" ? "Upcoming" : event.status}
                        </span>
                      </div>

                      <h3 className="text-xl font-bold mb-2 text-foreground">{event.title}</h3>
                      {event.description && (
                        <p className="text-foreground/80 text-sm leading-relaxed whitespace-pre-wrap mb-4">
                          {event.description}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground mb-4 font-medium">
                        <div className="flex items-center">
                          <Clock className="w-4 h-4 mr-1.5 text-[#7C7670]" />
                          {timeStr}
                        </div>
                        <div className="flex items-center">
                          <MapPin className="w-4 h-4 mr-1.5 text-[#7C7670]" />
                          {event.location || "Location not specified"}
                        </div>
                        {event.capacity != null && (
                          <div className="flex items-center text-xs text-muted-foreground">
                            {event.registered_count ?? 0} / {event.capacity} registered
                            {event.available_seats != null ? ` · ${event.available_seats} seats left` : ""}
                          </div>
                        )}
                      </div>

                      {event.registration_info && (
                        <p className="mb-4 whitespace-pre-wrap text-xs text-muted-foreground bg-muted/20 p-2.5 rounded-lg border">
                          <strong>Registration notes:</strong> {event.registration_info}
                        </p>
                      )}

                      <div className="flex justify-end items-center gap-3 border-t border-[#E8E3DD] pt-4">
                        {isAdmin ? (
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="outline" onClick={() => startEdit(event)}>Edit</Button>
                            <Button size="sm" variant="outline" onClick={() => void loadRegistrations(event.id)}>View attendees</Button>
                            <Button size="sm" variant="outline" className="text-destructive hover:bg-destructive/10" onClick={() => void deleteEvent(event.id)}>Delete</Button>
                          </div>
                        ) : event.my_registration_status === "REGISTERED" ? (
                          <div className="flex items-center gap-3">
                            <Badge variant="default" className="bg-green-600 gap-1 text-xs py-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Registered
                            </Badge>
                            <Button size="sm" variant="outline" onClick={() => void cancelRegistration(event)}>Cancel registration</Button>
                          </div>
                        ) : (
                          <Button
                            variant="default"
                            disabled={event.available_seats === 0 || event.status !== "UPCOMING" || event.my_registration_status === "ATTENDED"}
                            onClick={() => startRegistration(event)}
                          >
                            Register
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {!loading && totalPages > 1 && (
        <div className="flex justify-center gap-3">
          <Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</Button>
          <span className="self-center text-sm">Page {page} of {totalPages}</span>
          <Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button>
        </div>
      )}

      {/* EVENT REGISTRATION & CONFIRMATION MODAL */}
      {registeringEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-200"
          onClick={() => !registrationSubmitting && setRegisteringEvent(null)}
        >
          <div
            className="relative max-w-xl w-full bg-card rounded-2xl overflow-hidden shadow-2xl flex flex-col border my-auto animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b bg-muted/30">
              <div>
                <h2 className="text-lg font-bold text-foreground">Confirm Event Registration</h2>
                <p className="text-xs text-muted-foreground">{registeringEvent.title}</p>
              </div>
              <button
                type="button"
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                onClick={() => !registrationSubmitting && setRegisteringEvent(null)}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={submitRegistration} className="p-6 space-y-4">
              {/* Event Quick Info Card */}
              <div className="rounded-xl border bg-muted/20 p-4 space-y-2 text-xs">
                <div className="flex items-center gap-2 text-foreground font-semibold">
                  <CalendarDays className="h-4 w-4 text-primary" />
                  <span>{formatDate(registeringEvent.start_at)}</span>
                </div>
                {registeringEvent.location && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <MapPin className="h-4 w-4 text-primary" />
                    <span>{registeringEvent.location}</span>
                  </div>
                )}
                {registeringEvent.is_paid ? (
                  <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-medium pt-1">
                    <Info className="h-4 w-4" />
                    <span>Registration Fee: ₹{Number(registeringEvent.registration_fee ?? 0).toFixed(2)} (Simulated Test Mode)</span>
                  </div>
                ) : (
                  <div className="text-green-600 font-medium">Free Registration</div>
                )}
              </div>

              {/* Attendee Details Form */}
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Your Attendee Information</p>

                <label htmlFor="reg-fullname" className="block space-y-1 text-sm font-medium">
                  Full Name <span className="text-destructive">*</span>
                  <Input
                    id="reg-fullname"
                    required
                    maxLength={150}
                    placeholder="Your complete name"
                    value={registerForm.fullName}
                    onChange={(e) => setRegisterForm({ ...registerForm, fullName: e.target.value })}
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label htmlFor="reg-email" className="block space-y-1 text-sm font-medium">
                    Email Address <span className="text-destructive">*</span>
                    <Input
                      id="reg-email"
                      required
                      type="email"
                      maxLength={255}
                      placeholder="your.email@example.com"
                      value={registerForm.email}
                      onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })}
                    />
                  </label>

                  <label htmlFor="reg-phone" className="block space-y-1 text-sm font-medium">
                    WhatsApp / Phone <span className="text-destructive">*</span>
                    <Input
                      id="reg-phone"
                      required
                      type="tel"
                      maxLength={20}
                      placeholder="e.g. 9876543210"
                      value={registerForm.phone}
                      onChange={(e) => setRegisterForm({ ...registerForm, phone: e.target.value })}
                    />
                  </label>
                </div>

                <label htmlFor="reg-notes" className="block space-y-1 text-sm font-medium">
                  Special Requirements / Queries <span className="font-normal text-muted-foreground">(optional)</span>
                  <textarea
                    id="reg-notes"
                    maxLength={2000}
                    placeholder="Any specific questions, topics of interest, or dietary requirements..."
                    className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={registerForm.notes}
                    onChange={(e) => setRegisterForm({ ...registerForm, notes: e.target.value })}
                  />
                </label>
              </div>

              {/* Payment Confirmation Checkbox (if paid) */}
              {registeringEvent.is_paid && (
                <label className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={registerForm.confirmMockPayment}
                    onChange={(e) => setRegisterForm({ ...registerForm, confirmMockPayment: e.target.checked })}
                    className="mt-0.5 rounded border-amber-400 text-primary"
                  />
                  <span>
                    I confirm my registration and understand this is a <strong>simulated test fee of ₹{Number(registeringEvent.registration_fee ?? 0).toFixed(2)}</strong>. No real money will be charged to my account.
                  </span>
                </label>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  disabled={registrationSubmitting}
                  onClick={() => setRegisteringEvent(null)}
                >
                  Cancel
                </Button>
                <Button disabled={registrationSubmitting}>
                  {registrationSubmitting ? "Confirming..." : "Confirm & Register"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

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
  error,
  isEditing = false,
  cancel,
}: {
  form: EventFormValues;
  setForm: (form: EventFormValues) => void;
  submit: (event: React.FormEvent<HTMLFormElement>) => void;
  saving: boolean;
  error?: string | null;
  isEditing?: boolean;
  cancel: () => void;
}) {
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      {error && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive sm:col-span-2 flex items-center gap-2">
          <span>⚠️ {error}</span>
        </div>
      )}
      <label htmlFor="event-title" className="space-y-1.5 text-sm font-medium">
        Event title <span className="text-destructive">*</span>
        <Input
          id="event-title"
          required
          maxLength={255}
          placeholder="e.g. Annual Dharashiv Entrepreneurs Summit"
          value={form.title}
          onChange={(event) => setForm({ ...form, title: event.target.value })}
        />
      </label>
      <label htmlFor="event-organizer" className="space-y-1.5 text-sm font-medium">
        Organizer <span className="font-normal text-muted-foreground">(optional)</span>
        <Input
          id="event-organizer"
          maxLength={255}
          placeholder="e.g. Dharashiv Foundation"
          value={form.organizer}
          onChange={(event) => setForm({ ...form, organizer: event.target.value })}
        />
      </label>
      <label htmlFor="event-location" className="space-y-1.5 text-sm font-medium">
        Location / Venue <span className="font-normal text-muted-foreground">(optional)</span>
        <Input
          id="event-location"
          maxLength={255}
          placeholder="e.g. Town Hall, Dharashiv or Zoom link"
          value={form.location}
          onChange={(event) => setForm({ ...form, location: event.target.value })}
        />
      </label>
      <label htmlFor="event-status" className="space-y-1.5 text-sm font-medium">
        Event status
        <select
          id="event-status"
          className="h-10 w-full rounded-md border bg-background px-3 text-sm font-normal"
          value={form.status}
          onChange={(event) => setForm({ ...form, status: event.target.value as ApiEvent["status"] })}
        >
          {["DRAFT", "UPCOMING", "ONGOING", "COMPLETED", "CANCELLED"].map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
      </label>
      <label htmlFor="event-start-at" className="space-y-1.5 text-sm font-medium">
        Start date and time <span className="text-destructive">*</span>
        <input
          id="event-start-at"
          required
          type="datetime-local"
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal"
          value={form.startAt}
          onChange={(event) => setForm({ ...form, startAt: event.target.value })}
        />
      </label>
      <label htmlFor="event-end-at" className="space-y-1.5 text-sm font-medium">
        End date and time <span className="font-normal text-muted-foreground">(optional)</span>
        <input
          id="event-end-at"
          type="datetime-local"
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal"
          value={form.endAt}
          onChange={(event) => setForm({ ...form, endAt: event.target.value })}
        />
        <p className="text-xs text-muted-foreground">Optional. Must be later than start date & time.</p>
      </label>
      <label htmlFor="event-deadline" className="space-y-1.5 text-sm font-medium">
        Registration deadline <span className="font-normal text-muted-foreground">(optional)</span>
        <input
          id="event-deadline"
          type="datetime-local"
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal"
          value={form.registrationDeadline}
          onChange={(event) => setForm({ ...form, registrationDeadline: event.target.value })}
        />
        <p className="text-xs text-muted-foreground">Optional. Registration must close strictly before the event starts.</p>
      </label>
      <label htmlFor="event-capacity" className="space-y-1.5 text-sm font-medium">
        Maximum capacity <span className="font-normal text-muted-foreground">(optional)</span>
        <Input
          id="event-capacity"
          type="number"
          min="0"
          step="1"
          value={form.capacity}
          onChange={(event) => setForm({ ...form, capacity: event.target.value })}
          placeholder="Unlimited"
        />
        <p className="text-xs text-muted-foreground">Leave empty if there is no attendee limit.</p>
      </label>
      <label className="flex items-center gap-2 rounded-md border p-3 text-sm sm:col-span-2 cursor-pointer bg-muted/20">
        <input
          type="checkbox"
          checked={form.isPaid}
          onChange={(event) => setForm({ ...form, isPaid: event.target.checked })}
          className="rounded border-input text-primary"
        />
        <span>Require simulated registration payment</span>
      </label>
      {form.isPaid && (
        <label htmlFor="event-fee" className="space-y-1.5 text-sm font-medium sm:col-span-2">
          Simulated registration fee (₹) <span className="text-destructive">*</span>
          <Input
            id="event-fee"
            type="number"
            min="1"
            step="0.01"
            value={form.registrationFee}
            onChange={(event) => setForm({ ...form, registrationFee: event.target.value })}
            placeholder="e.g. 250.00"
          />
        </label>
      )}
      <label htmlFor="event-registration-info" className="space-y-1.5 text-sm font-medium sm:col-span-2">
        Registration instructions <span className="font-normal text-muted-foreground">(optional)</span>
        <textarea
          id="event-registration-info"
          maxLength={10000}
          placeholder="Any special entry rules, dress code, documents to bring, or meeting links..."
          className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal"
          value={form.registrationInfo}
          onChange={(event) => setForm({ ...form, registrationInfo: event.target.value })}
        />
      </label>
      <label htmlFor="event-description" className="space-y-1.5 text-sm font-medium sm:col-span-2">
        Description <span className="text-destructive">*</span>
        <textarea
          id="event-description"
          required
          maxLength={10000}
          placeholder="Describe what the event is about, keynote speakers, schedule, etc..."
          className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal"
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
        />
      </label>
      <div className="flex gap-2 border-t pt-4 sm:col-span-2">
        <Button disabled={saving}>
          {saving ? "Saving..." : isEditing ? "Save changes" : "Create event"}
        </Button>
        <Button type="button" variant="outline" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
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
  return (
    <div className="flex flex-wrap gap-2">
      <Input aria-label="Search registrations" placeholder="Search attendee name or event title" value={search} onChange={(event) => setSearch(event.target.value)} />
      <select aria-label="Filter registrations by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{["REGISTERED", "ATTENDED", "CANCELLED"].map((item) => <option key={item} value={item}>{item}</option>)}</select>
      <select aria-label="Sort registrations" className="h-10 rounded-md border bg-background px-3 text-sm" value={sort} onChange={(event) => setSort(event.target.value)}><option value="created_at:DESC">Newest first</option><option value="created_at:ASC">Oldest first</option><option value="event_start:ASC">Event date</option><option value="event_title:ASC">Event A–Z</option><option value="full_name:ASC">Member A–Z</option></select>
    </div>
  );
}
