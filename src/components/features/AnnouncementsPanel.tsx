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
  const [preview, setPreview] = useState(false);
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
    isPinned: false,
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
    setPreview(false);
    setForm({ title: "", content: "", status: "DRAFT", expiresAt: "", isPinned: false });
    setSelectedFiles([]);
    setCreating(true);
  }

  function startEdit(item: ApiAnnouncement) {
    setEditing(item);
    setPreview(false);
    setForm({
      title: item.title,
      content: item.content,
      status: item.status,
      expiresAt: item.expires_at ? new Date(new Date(item.expires_at).getTime() - new Date(item.expires_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "",
      isPinned: item.is_pinned ?? false,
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
        isPinned: form.isPinned,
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
      setPreview(false);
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

  async function togglePinned(item: ApiAnnouncement) {
    try {
      await apiRequest(`/api/announcements/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isPinned: !item.is_pinned }),
      });
      setNotice(item.is_pinned ? "Announcement unpinned." : "Announcement pinned.");
      await loadAnnouncements();
    } catch (pinError) {
      setError(pinError instanceof Error ? pinError.message : "Unable to update announcement pin.");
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

      {(creating || editing) && isAdmin && <Card className="border-orange-100 shadow-sm">
        <CardHeader><CardTitle>{editing ? "Edit announcement" : "Create announcement"}</CardTitle><p className="text-sm text-muted-foreground">Prepare the message, choose its publication status, and preview it before saving.</p></CardHeader>
        <CardContent>
          <form onSubmit={saveAnnouncement} className="space-y-4">
            <label htmlFor="announcement-title" className="block space-y-1.5 text-sm font-medium">Title
              <Input id="announcement-title" required maxLength={255} placeholder="A clear, descriptive title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
            </label>
            <label htmlFor="announcement-content" className="block space-y-1.5 text-sm font-medium">Description
              <textarea id="announcement-content" required maxLength={30000} placeholder="Write the announcement for members" className="min-h-36 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label htmlFor="announcement-status" className="block space-y-1.5 text-sm font-medium">Publication status
                <select id="announcement-status" className="h-10 w-full rounded-md border bg-background px-3 text-sm font-normal" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as ApiAnnouncement["status"] })}>{["DRAFT", "PUBLISHED", "UNPUBLISHED", "EXPIRED"].map((item) => <option key={item} value={item}>{item}</option>)}</select>
              </label>
              <label htmlFor="announcement-expires" className="block space-y-1.5 text-sm font-medium">Expires at <span className="font-normal text-muted-foreground">(optional)</span>
                <input id="announcement-expires" type="datetime-local" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.expiresAt} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} />
              </label>
            </div>
            <label className="flex items-center gap-2 rounded-md border p-3 text-sm"><input type="checkbox" checked={form.isPinned} onChange={(event) => setForm({ ...form, isPinned: event.target.checked })} />Pin this announcement above other announcements</label>
            <label htmlFor="announcement-files" className="block space-y-1.5 text-sm font-medium">Attachments <span className="font-normal text-muted-foreground">(JPEG, PNG, WebP, or PDF; up to 5 MB each)</span>
              <input id="announcement-files" className="block w-full rounded-lg border border-dashed border-orange-200 bg-orange-50/40 p-3 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-white file:px-3 file:py-1.5 file:font-medium" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setSelectedFiles(Array.from(event.target.files ?? []))} />
            </label>
            {selectedFiles.length > 0 && <ul aria-label="Selected attachments" className="space-y-1 text-sm text-muted-foreground">{selectedFiles.map((file) => <li key={`${file.name}-${file.lastModified}`}>{file.name}</li>)}</ul>}
            <div className="flex flex-wrap gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => setPreview((value) => !value)}>{preview ? "Hide preview" : "Preview announcement"}</Button>
              <Button disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : form.status === "PUBLISHED" ? "Publish announcement" : "Save announcement"}</Button>
              <Button type="button" variant="ghost" onClick={() => { setCreating(false); setEditing(null); setPreview(false); }}>Cancel</Button>
            </div>
          </form>
          {preview && <article aria-label="Announcement preview" className="mt-5 rounded-2xl border border-orange-200 bg-orange-50/40 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold uppercase tracking-widest text-primary">Announcement preview</p><div className="flex gap-2">{form.isPinned && <Badge variant="default">Pinned</Badge>}<Badge variant="outline">{form.status}</Badge></div></div>
            <h3 className="mt-3 text-xl font-bold">{form.title || "Announcement title"}</h3>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{form.content || "Your announcement description will appear here."}</p>
            {form.expiresAt && <p className="mt-4 text-xs text-muted-foreground">Expires {new Date(form.expiresAt).toLocaleString()}</p>}
            {(selectedFiles.length > 0 || editing?.attachments?.length) && <div className="mt-4 border-t border-orange-200 pt-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Attachments</p><ul className="mt-2 space-y-1 text-sm">{selectedFiles.map((file) => <li key={`${file.name}-${file.lastModified}`}>{file.name}</li>)}{editing?.attachments?.map((file) => <li key={file.id}>{file.original_name}</li>)}</ul></div>}
          </article>}
          {editing?.attachments?.map((file) => <div key={file.id} className="mt-2 flex items-center justify-between text-sm"><span>{file.original_name}</span><Button type="button" size="sm" variant="outline" onClick={() => void removeAttachment(editing, file.id)}>Remove</Button></div>)}
        </CardContent>
      </Card>}

      {loading ? <p role="status">Loading announcements...</p> : announcements.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center"><Megaphone className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">No announcements found</p></div> : <div className="space-y-4">{announcements.map((item) => <Card key={item.id}><CardContent className="p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{item.title}</h2>{item.is_pinned && <Badge variant="default">Pinned</Badge>}{isAdmin && <Badge variant="outline">{item.status}</Badge>}</div><p className="mt-1 text-xs text-muted-foreground">{item.author_name ?? "Dharashiv Foundation"} · {item.published_at ? new Date(item.published_at).toLocaleDateString() : new Date(item.created_at).toLocaleDateString()}</p></div>{isAdmin && <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => void togglePinned(item)}>{item.is_pinned ? "Unpin" : "Pin"}</Button><Button size="sm" variant="outline" onClick={() => startEdit(item)}>Edit</Button><Button size="sm" variant="outline" onClick={() => void deleteAnnouncement(item.id)}>Delete</Button></div>}</div><p className="mt-4 whitespace-pre-wrap text-sm">{item.content}</p>{item.attachments?.map((file) => <div key={file.id} className="mt-3"><Button size="sm" variant="link" onClick={() => void downloadAttachment(file.url, file.original_name)}><Download className="mr-1 h-4 w-4" />{file.original_name}</Button></div>)}</CardContent></Card>)}</div>}
      {!loading && totalPages > 1 && <div className="flex justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}><span>Previous</span></Button><span className="self-center text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button></div>}
    </div>
  );
}
