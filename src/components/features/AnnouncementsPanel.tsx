"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Megaphone } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { apiFetch, apiRequest } from "@/lib/api";
import type { ApiAnnouncement, ApiData, ApiPage } from "@/types/api";

export function AnnouncementsPanel({ admin = false }: { admin?: boolean }) {
  const { currentUser } = useAppContext();
  const [announcements, setAnnouncements] = useState<ApiAnnouncement[]>([]);
  const [editing, setEditing] = useState<ApiAnnouncement | null>(null);
  const [creating, setCreating] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("published_at");
  const [order, setOrder] = useState("DESC");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    content: "",
    status: "DRAFT" as ApiAnnouncement["status"],
    expiresAt: "",
  });
  const isAdmin = admin && currentUser?.applicationRole === "SYSTEM_ADMIN";

  const loadAnnouncements = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: String(page), limit: "10", search, sort, order });
      if (isAdmin && status) query.set("status", status);
      const result = await apiRequest<ApiPage<ApiAnnouncement>>(`/api/announcements?${query}`);
      setAnnouncements(result.data);
      setTotalPages(result.pagination.totalPages);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load announcements.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin, order, page, search, sort, status]);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), limit: "10", search, sort, order });
    if (isAdmin && status) query.set("status", status);
    apiRequest<ApiPage<ApiAnnouncement>>(`/api/announcements?${query}`)
      .then((result) => {
        if (active) {
          setAnnouncements(result.data);
          setTotalPages(result.pagination.totalPages);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load announcements.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isAdmin, order, page, search, sort, status]);

  function startCreate() {
    setEditing(null);
    setForm({ title: "", content: "", status: "DRAFT", expiresAt: "" });
    setSelectedFiles([]);
    setCreating(true);
  }

  function startEdit(item: ApiAnnouncement) {
    setEditing(item);
    setForm({
      title: item.title,
      content: item.content,
      status: item.status,
      expiresAt: item.expires_at ? new Date(new Date(item.expires_at).getTime() - new Date(item.expires_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "",
    });
    setSelectedFiles([]);
    setCreating(false);
  }

  async function saveAnnouncement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const body = {
        title: form.title,
        content: form.content,
        status: form.status,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
      };
      const response = await apiRequest<ApiData<ApiAnnouncement>>(
        editing ? `/api/announcements/${editing.id}` : "/api/announcements",
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(body) }
      );
      const announcement = response.data;
      for (const file of selectedFiles) {
        const upload = new FormData();
        upload.append("file", file);
        await apiRequest(`/api/announcements/${announcement.id}/files`, { method: "POST", body: upload });
      }
      setEditing(null);
      setCreating(false);
      setSelectedFiles([]);
      setLoading(true);
      setNotice(editing ? "Announcement updated." : "Announcement created.");
      await loadAnnouncements();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save the announcement.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteAnnouncement(id: string) {
    if (!window.confirm("Delete this announcement and its attachments?")) return;
    try {
      await apiRequest(`/api/announcements/${id}`, { method: "DELETE" });
      setNotice("Announcement deleted.");
      await loadAnnouncements();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete the announcement.");
    }
  }

  async function downloadAttachment(url: string, name: string) {
    try {
      const response = await apiFetch(url);
      if (!response.ok) throw new Error("Unable to download this attachment.");
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = name;
      link.click();
      URL.revokeObjectURL(objectUrl);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Unable to download this attachment.");
    }
  }

  async function removeAttachment(item: ApiAnnouncement, fileId: string) {
    try {
      await apiRequest(`/api/announcements/${item.id}/files/${fileId}`, { method: "DELETE" });
      setNotice("Attachment removed.");
      await loadAnnouncements();
      const updated = announcements.find((announcement) => announcement.id === item.id);
      if (updated) setEditing({ ...updated, attachments: updated.attachments?.filter((file) => file.id !== fileId) });
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Unable to remove the attachment.");
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-2xl font-bold tracking-tight">Announcements</h1><p className="mt-1 text-sm text-muted-foreground">{isAdmin ? "Publish and manage foundation announcements." : "Latest news and updates from Dharashiv Foundation."}</p></div>{isAdmin && <Button onClick={startCreate}>New announcement</Button>}</header>
      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
      {isAdmin && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">The current announcements table has no category or cover-image columns. Uploaded attachments are stored securely using the existing files table.</p>}
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search announcements" className="max-w-sm" placeholder="Search announcements" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} />
        {isAdmin && <select aria-label="Filter announcements by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { setLoading(true); setPage(1); setStatus(event.target.value); }}><option value="">All statuses</option>{["DRAFT", "PUBLISHED", "UNPUBLISHED", "EXPIRED"].map((item) => <option key={item} value={item}>{item}</option>)}</select>}
        <select aria-label="Sort announcements" className="h-10 rounded-md border bg-background px-3 text-sm" value={`${sort}:${order}`} onChange={(event) => { const [nextSort, nextOrder] = event.target.value.split(":"); setLoading(true); setPage(1); setSort(nextSort); setOrder(nextOrder); }}><option value="published_at:DESC">Newest published</option><option value="published_at:ASC">Oldest published</option><option value="title:ASC">Title A–Z</option><option value="created_at:DESC">Recently created</option></select>
      </div>

      {(creating || editing) && isAdmin && <Card><CardHeader><CardTitle>{editing ? "Edit announcement" : "Create announcement"}</CardTitle></CardHeader><CardContent><form onSubmit={saveAnnouncement} className="space-y-3">
        <Input required maxLength={255} aria-label="Title" placeholder="Title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        <textarea required maxLength={30000} aria-label="Content" placeholder="Announcement content" className="min-h-32 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} />
        <div className="grid gap-3 sm:grid-cols-2"><select aria-label="Status" className="h-10 rounded-md border bg-background px-3 text-sm" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as ApiAnnouncement["status"] })}>{["DRAFT", "PUBLISHED", "UNPUBLISHED", "EXPIRED"].map((status) => <option key={status} value={status}>{status}</option>)}</select><label className="space-y-1 text-sm">Expires at (optional)<input type="datetime-local" className="h-10 w-full rounded-md border bg-background px-3" value={form.expiresAt} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} /></label></div>
        <label className="block text-sm">Attachments (JPEG, PNG, WebP, or PDF; up to 5 MB each)<input className="mt-1 block w-full text-sm" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setSelectedFiles(Array.from(event.target.files ?? []))} /></label>
        <div className="flex gap-2"><Button disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : "Create announcement"}</Button><Button type="button" variant="outline" onClick={() => { setCreating(false); setEditing(null); }}>Cancel</Button></div>
      </form>{editing?.attachments?.map((file) => <div key={file.id} className="mt-2 flex items-center justify-between text-sm"><span>{file.original_name}</span><Button type="button" size="sm" variant="outline" onClick={() => void removeAttachment(editing, file.id)}>Remove</Button></div>)}</CardContent></Card>}

      {loading ? <p role="status">Loading announcements...</p> : announcements.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center"><Megaphone className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">No announcements found</p></div> : <div className="space-y-4">{announcements.map((item) => <Card key={item.id}><CardContent className="p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{item.title}</h2>{isAdmin && <Badge variant="outline">{item.status}</Badge>}</div><p className="mt-1 text-xs text-muted-foreground">{item.author_name ?? "Dharashiv Foundation"} · {item.published_at ? new Date(item.published_at).toLocaleDateString() : new Date(item.created_at).toLocaleDateString()}</p></div>{isAdmin && <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => startEdit(item)}>Edit</Button><Button size="sm" variant="outline" onClick={() => void deleteAnnouncement(item.id)}>Delete</Button></div>}</div><p className="mt-4 whitespace-pre-wrap text-sm">{item.content}</p>{item.attachments?.map((file) => <div key={file.id} className="mt-3"><Button size="sm" variant="link" onClick={() => void downloadAttachment(file.url, file.original_name)}><Download className="mr-1 h-4 w-4" />{file.original_name}</Button></div>)}</CardContent></Card>)}</div>}
      {!loading && totalPages > 1 && <div className="flex justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}><span>Previous</span></Button><span className="self-center text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button></div>}
    </div>
  );
}
