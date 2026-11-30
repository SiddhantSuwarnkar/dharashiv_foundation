"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Download, FileText, Image as ImageIcon, Megaphone, Pin, X, ZoomIn } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { apiFetch, apiRequest } from "@/lib/api";
import type { ApiAnnouncement, ApiData, ApiPage } from "@/types/api";

function isImageAttachment(mimeType: string | null, name: string): boolean {
  if (mimeType?.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|gif|svg)$/i.test(name);
}

function SecureAnnouncementImage({
  url,
  alt,
  className,
  onClick,
}: {
  url: string;
  alt: string;
  className?: string;
  onClick?: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setLoading(true);
    setError(false);

    apiFetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to fetch image");
        const blob = await response.blob();
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setError(true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);

  if (loading) {
    return (
      <div className={`animate-pulse bg-muted/60 flex items-center justify-center ${className ?? ""}`}>
        <ImageIcon className="h-8 w-8 text-muted-foreground/30" />
      </div>
    );
  }

  if (error || !src) {
    return (
      <div className={`bg-muted/40 flex items-center justify-center text-muted-foreground text-xs p-4 ${className ?? ""}`}>
        <ImageIcon className="h-5 w-5 mr-1 opacity-50" /> Image unavailable
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onClick={onClick}
      loading="lazy"
    />
  );
}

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

  // Modal states:
  // 1. Full magnified announcement reader window
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<ApiAnnouncement | null>(null);
  // 2. Fullscreen raw image viewer
  const [viewingImage, setViewingImage] = useState<{ url: string; name: string } | null>(null);

  const [form, setForm] = useState({
    title: "",
    content: "",
    status: "DRAFT" as ApiAnnouncement["status"],
    expiresAt: "",
    isPinned: false,
  });
  const isAdmin = admin && currentUser?.applicationRole === "SYSTEM_ADMIN";

  // Handle Escape key to close modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (viewingImage) {
          setViewingImage(null);
        } else if (selectedAnnouncement) {
          setSelectedAnnouncement(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [viewingImage, selectedAnnouncement]);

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
      if (selectedAnnouncement?.id === id) {
        setSelectedAnnouncement(null);
      }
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
      if (selectedAnnouncement?.id === item.id) {
        setSelectedAnnouncement({ ...selectedAnnouncement, is_pinned: !item.is_pinned });
      }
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
      if (updated) {
        setEditing({ ...updated, attachments: updated.attachments?.filter((file) => file.id !== fileId) });
        if (selectedAnnouncement?.id === item.id) {
          setSelectedAnnouncement({ ...selectedAnnouncement, attachments: updated.attachments?.filter((file) => file.id !== fileId) });
        }
      }
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Unable to remove the attachment.");
    }
  }

  const selectedImageFiles = selectedFiles.filter((f) => f.type.startsWith("image/"));
  const selectedDocFiles = selectedFiles.filter((f) => !f.type.startsWith("image/"));

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Announcements</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isAdmin ? "Publish and manage community announcements." : "Latest news, updates, and community notices."}
          </p>
        </div>
        {isAdmin && <Button onClick={startCreate}>New announcement</Button>}
      </header>

      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}

      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Search announcements"
          className="max-w-sm"
          placeholder="Search announcements..."
          value={search}
          onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }}
        />
        {isAdmin && (
          <select
            aria-label="Filter announcements by status"
            className="h-10 rounded-md border bg-background px-3 text-sm"
            value={status}
            onChange={(event) => { setLoading(true); setPage(1); setStatus(event.target.value); }}
          >
            <option value="">All statuses</option>
            {["DRAFT", "PUBLISHED", "UNPUBLISHED", "EXPIRED"].map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        )}
        <select
          aria-label="Sort announcements"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={`${sort}:${order}`}
          onChange={(event) => {
            const [nextSort, nextOrder] = event.target.value.split(":");
            setLoading(true);
            setPage(1);
            setSort(nextSort);
            setOrder(nextOrder);
          }}
        >
          <option value="published_at:DESC">Newest published</option>
          <option value="published_at:ASC">Oldest published</option>
          <option value="title:ASC">Title A–Z</option>
          <option value="created_at:DESC">Recently created</option>
        </select>
      </div>

      {/* Create / Edit Form */}
      {(creating || editing) && isAdmin && (
        <Card className="border-primary/20 shadow-sm">
          <CardHeader>
            <CardTitle>{editing ? "Edit announcement" : "Create announcement"}</CardTitle>
            <p className="text-sm text-muted-foreground">
              Add news, posters, or flyers. Choose &quot;PUBLISHED&quot; to make it visible to all members.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveAnnouncement} className="space-y-4">
              <label htmlFor="announcement-title" className="block space-y-1.5 text-sm font-medium">
                Title
                <Input
                  id="announcement-title"
                  required
                  maxLength={255}
                  placeholder="e.g. Annual Community Gathering 2026"
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                />
              </label>

              <label htmlFor="announcement-content" className="block space-y-1.5 text-sm font-medium">
                Description / Details
                <textarea
                  id="announcement-content"
                  required
                  maxLength={30000}
                  placeholder="Write the full announcement details here..."
                  className="min-h-36 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={form.content}
                  onChange={(event) => setForm({ ...form, content: event.target.value })}
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label htmlFor="announcement-status" className="block space-y-1.5 text-sm font-medium">
                  Publication status
                  <select
                    id="announcement-status"
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={form.status}
                    onChange={(event) => setForm({ ...form, status: event.target.value as ApiAnnouncement["status"] })}
                  >
                    <option value="PUBLISHED">PUBLISHED (Visible to all members)</option>
                    <option value="DRAFT">DRAFT (Admin only)</option>
                    <option value="UNPUBLISHED">UNPUBLISHED (Hidden)</option>
                    <option value="EXPIRED">EXPIRED</option>
                  </select>
                </label>

                <label htmlFor="announcement-expires" className="block space-y-1.5 text-sm font-medium">
                  Expires at <span className="font-normal text-muted-foreground">(optional)</span>
                  <input
                    id="announcement-expires"
                    type="datetime-local"
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal"
                    value={form.expiresAt}
                    onChange={(event) => setForm({ ...form, expiresAt: event.target.value })}
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 rounded-md border p-3 text-sm cursor-pointer hover:bg-muted/30">
                <input
                  type="checkbox"
                  checked={form.isPinned}
                  onChange={(event) => setForm({ ...form, isPinned: event.target.checked })}
                  className="rounded border-input text-primary focus:ring-primary"
                />
                <Pin className="h-4 w-4 text-primary" />
                <span>Pin this announcement to top of the feed</span>
              </label>

              <label htmlFor="announcement-files" className="block space-y-1.5 text-sm font-medium">
                Photo Poster / Attachments <span className="font-normal text-muted-foreground">(Images appear prominently at the bottom; PDFs appear as downloadable files)</span>
                <input
                  id="announcement-files"
                  className="block w-full rounded-lg border border-dashed border-primary/40 bg-muted/20 p-3 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-primary file:text-primary-foreground file:px-3 file:py-1.5 file:font-medium hover:bg-muted/40 cursor-pointer"
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(event) => setSelectedFiles(Array.from(event.target.files ?? []))}
                />
              </label>

              {/* Local File selection previews */}
              {selectedFiles.length > 0 && (
                <div className="space-y-2 rounded-lg border p-3 bg-muted/10">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Files queued for upload:</p>
                  {selectedImageFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {selectedImageFiles.map((file) => {
                        const localUrl = URL.createObjectURL(file);
                        return (
                          <div key={file.name} className="relative group w-20 h-20 rounded-md overflow-hidden border">
                            <img src={localUrl} alt={file.name} className="w-full h-full object-cover" />
                            <div className="absolute inset-0 bg-black/50 text-[10px] text-white p-1 truncate flex items-end">
                              {file.name}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {selectedDocFiles.length > 0 && (
                    <ul className="text-xs text-muted-foreground space-y-1 pt-1">
                      {selectedDocFiles.map((file) => (
                        <li key={file.name} className="flex items-center gap-1.5">
                          <FileText className="h-3.5 w-3.5 text-primary" /> {file.name} ({(file.size / 1024).toFixed(0)} KB)
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Existing attachments on edit */}
              {editing?.attachments && editing.attachments.length > 0 && (
                <div className="space-y-2 border-t pt-3">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Existing Attachments:</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {editing.attachments.map((file) => {
                      const isImg = isImageAttachment(file.mime_type, file.original_name);
                      return (
                        <div key={file.id} className="flex items-center justify-between rounded-lg border p-2 text-sm bg-background">
                          <div className="flex items-center gap-2 truncate">
                            {isImg ? (
                              <div className="w-8 h-8 rounded shrink-0 overflow-hidden bg-muted">
                                <SecureAnnouncementImage url={file.url} alt={file.original_name} className="w-full h-full object-cover" />
                              </div>
                            ) : (
                              <FileText className="h-4 w-4 text-primary shrink-0" />
                            )}
                            <span className="truncate text-xs">{file.original_name}</span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-destructive h-7 px-2 text-xs"
                            onClick={() => void removeAttachment(editing, file.id)}
                          >
                            Remove
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2 border-t pt-4">
                <Button type="button" variant="outline" onClick={() => setPreview((value) => !value)}>
                  {preview ? "Hide live preview" : "Show live preview"}
                </Button>
                <Button disabled={saving}>
                  {saving ? "Saving..." : editing ? "Save changes" : form.status === "PUBLISHED" ? "Publish announcement" : "Save as draft"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => { setCreating(false); setEditing(null); setPreview(false); }}>
                  Cancel
                </Button>
              </div>
            </form>

            {/* Live Card Preview */}
            {preview && (
              <article aria-label="Announcement preview" className="mt-6 rounded-2xl border border-primary/30 bg-primary/5 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-primary">Live Card Preview</p>
                  <div className="flex gap-2">
                    {form.isPinned && <Badge variant="default" className="gap-1"><Pin className="w-3 h-3" /> Pinned</Badge>}
                    <Badge variant="outline">{form.status}</Badge>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  <h3 className="text-xl font-bold tracking-tight">{form.title || "Announcement title"}</h3>
                  <p className="text-xs text-muted-foreground">Preview · Just now</p>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90 line-clamp-3">
                    {form.content || "Your announcement description will appear here..."}
                  </p>
                  <p className="text-xs font-medium text-primary flex items-center gap-1">
                    Click card to view full announcement and photos <ArrowRight className="w-3.5 h-3.5" />
                  </p>
                </div>
              </article>
            )}
          </CardContent>
        </Card>
      )}

      {/* Announcements List */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="rounded-xl border p-5 bg-card animate-pulse space-y-3">
              <div className="h-6 w-1/3 bg-muted rounded" />
              <div className="h-4 w-1/4 bg-muted rounded" />
              <div className="h-14 w-full bg-muted rounded" />
            </div>
          ))}
        </div>
      ) : announcements.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <Megaphone className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="font-medium">No announcements published yet</p>
          <p className="text-sm text-muted-foreground mt-1">Check back later for updates and community notices.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {announcements.map((item) => {
            const images = item.attachments?.filter((f) => isImageAttachment(f.mime_type, f.original_name)) ?? [];
            const documents = item.attachments?.filter((f) => !isImageAttachment(f.mime_type, f.original_name)) ?? [];
            const hasImages = images.length > 0;

            return (
              <Card
                key={item.id}
                onClick={() => setSelectedAnnouncement(item)}
                className={`group cursor-pointer overflow-hidden border transition-all duration-200 hover:shadow-md hover:border-primary/40 ${
                  item.is_pinned
                    ? "border-primary/40 bg-gradient-to-br from-primary/5 via-card to-card ring-1 ring-primary/20"
                    : "bg-card shadow-sm"
                }`}
              >
                <CardContent className="p-0">
                  <div className="flex flex-col sm:flex-row items-stretch">
                    {/* Compact Side Thumbnail for quick visual cue */}
                    {hasImages && (
                      <div className="relative w-full sm:w-48 md:w-56 h-40 sm:h-auto shrink-0 bg-muted/40 overflow-hidden border-b sm:border-b-0 sm:border-r">
                        <SecureAnnouncementImage
                          url={images[0].url}
                          alt={images[0].original_name}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                          <span className="bg-black/75 text-white text-[11px] font-medium px-2 py-1 rounded-md flex items-center gap-1 backdrop-blur-sm shadow">
                            <ZoomIn className="w-3 h-3" /> View Full
                          </span>
                        </div>
                        {images.length > 1 && (
                          <div className="absolute bottom-2 right-2 bg-black/75 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded backdrop-blur-sm shadow">
                            +{images.length} photos
                          </div>
                        )}
                      </div>
                    )}

                    {/* Announcement Summary Content (Truncated) */}
                    <div className="flex-1 p-5 flex flex-col justify-between">
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-lg font-bold tracking-tight text-foreground group-hover:text-primary transition-colors">
                                {item.title}
                              </h2>
                              {item.is_pinned && (
                                <Badge variant="default" className="gap-1 bg-primary text-primary-foreground text-xs py-0">
                                  <Pin className="w-3 h-3" /> Pinned
                                </Badge>
                              )}
                              {isAdmin && (
                                <Badge
                                  variant="outline"
                                  className={`text-xs py-0 ${
                                    item.status === "PUBLISHED"
                                      ? "border-green-500 text-green-700 bg-green-50 dark:bg-green-950/40 dark:text-green-300"
                                      : ""
                                  }`}
                                >
                                  {item.status}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                              <span className="font-medium text-foreground/80">{item.author_name ?? "Dharashiv Foundation"}</span>
                              <span>·</span>
                              <span>
                                {item.published_at
                                  ? new Date(item.published_at).toLocaleDateString(undefined, { dateStyle: "medium" })
                                  : new Date(item.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })}
                              </span>
                            </p>
                          </div>

                          {/* Admin Controls (Stop Propagation to prevent opening modal) */}
                          {isAdmin && (
                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                                onClick={() => void togglePinned(item)}
                              >
                                {item.is_pinned ? "Unpin" : "Pin"}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                onClick={() => startEdit(item)}
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10"
                                onClick={() => void deleteAnnouncement(item.id)}
                              >
                                Delete
                              </Button>
                            </div>
                          )}
                        </div>

                        {/* Truncated Description Preview (2-3 lines max) */}
                        <p className="mt-3 text-sm text-muted-foreground line-clamp-2 md:line-clamp-3 leading-relaxed">
                          {item.content}
                        </p>
                      </div>

                      {/* Footer teaser row */}
                      <div className="mt-4 pt-3 border-t flex items-center justify-between text-xs text-muted-foreground">
                        <div className="flex items-center gap-3">
                          {hasImages && (
                            <span className="flex items-center gap-1 text-primary font-medium">
                              <ImageIcon className="w-3.5 h-3.5" />
                              {images.length} {images.length === 1 ? "Photo attached" : "Photos attached"}
                            </span>
                          )}
                          {documents.length > 0 && (
                            <span className="flex items-center gap-1 text-muted-foreground">
                              <FileText className="w-3.5 h-3.5" />
                              {documents.length} {documents.length === 1 ? "File" : "Files"}
                            </span>
                          )}
                        </div>

                        <span className="inline-flex items-center gap-1 font-semibold text-primary group-hover:translate-x-0.5 transition-transform">
                          Read full announcement <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!loading && totalPages > 1 && (
        <div className="flex justify-center gap-3 pt-4">
          <Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>
            Previous
          </Button>
          <span className="self-center text-sm text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>
            Next
          </Button>
        </div>
      )}

      {/* MAGNIFIED ANNOUNCEMENT READER WINDOW (MODAL) */}
      {selectedAnnouncement && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-200"
          onClick={() => setSelectedAnnouncement(null)}
        >
          <div
            className="relative max-w-4xl sm:max-w-5xl w-full bg-card rounded-2xl overflow-hidden shadow-2xl flex flex-col border max-h-[90vh] my-auto animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b bg-muted/30 shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-primary">
                  Announcement Details
                </span>
                {selectedAnnouncement.is_pinned && (
                  <Badge variant="default" className="gap-1 bg-primary text-primary-foreground text-xs py-0">
                    <Pin className="w-3 h-3" /> Pinned
                  </Badge>
                )}
                {isAdmin && (
                  <Badge variant="outline" className="text-xs py-0">
                    {selectedAnnouncement.status}
                  </Badge>
                )}
              </div>

              <button
                type="button"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                onClick={() => setSelectedAnnouncement(null)}
                aria-label="Close announcement"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Content Body */}
            <div className="overflow-y-auto p-6 sm:p-8 space-y-6 flex-1">
              {/* Title & Metadata */}
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground leading-tight">
                  {selectedAnnouncement.title}
                </h1>
                <p className="mt-2 text-xs sm:text-sm text-muted-foreground flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground/90">
                    {selectedAnnouncement.author_name ?? "Dharashiv Foundation"}
                  </span>
                  <span>•</span>
                  <span>
                    Published on{" "}
                    {selectedAnnouncement.published_at
                      ? new Date(selectedAnnouncement.published_at).toLocaleDateString(undefined, { dateStyle: "full" })
                      : new Date(selectedAnnouncement.created_at).toLocaleDateString(undefined, { dateStyle: "full" })}
                  </span>
                  {selectedAnnouncement.expires_at && (
                    <>
                      <span>•</span>
                      <span className="text-amber-600 font-medium">
                        Expires {new Date(selectedAnnouncement.expires_at).toLocaleDateString()}
                      </span>
                    </>
                  )}
                </p>
              </div>

              {/* Full Unclipped Description */}
              <div className="prose prose-neutral dark:prose-invert max-w-none">
                <p className="whitespace-pre-wrap text-base sm:text-lg leading-relaxed text-foreground/90">
                  {selectedAnnouncement.content}
                </p>
              </div>

              {/* Downloadable Documents / PDFs */}
              {selectedAnnouncement.attachments?.filter((f) => !isImageAttachment(f.mime_type, f.original_name)).length ? (
                <div className="space-y-2 pt-4 border-t">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Attached Documents:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedAnnouncement.attachments
                      ?.filter((f) => !isImageAttachment(f.mime_type, f.original_name))
                      .map((file) => (
                        <Button
                          key={file.id}
                          variant="outline"
                          size="sm"
                          className="gap-2 h-9 text-xs"
                          onClick={() => void downloadAttachment(file.url, file.original_name)}
                        >
                          <FileText className="w-4 h-4 text-primary" />
                          <span className="max-w-[240px] truncate">{file.original_name}</span>
                          <Download className="w-3.5 h-3.5 ml-1 text-muted-foreground" />
                        </Button>
                      ))}
                  </div>
                </div>
              ) : null}

              {/* BIG FULL-WIDTH IMAGE AT THE BOTTOM (GOOGLE FORMS STYLE) */}
              {selectedAnnouncement.attachments?.filter((f) => isImageAttachment(f.mime_type, f.original_name)).length ? (
                <div className="space-y-4 pt-6 border-t">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Attached Poster / Images:
                    </p>
                    <span className="text-xs text-muted-foreground">
                      Click image to view in full screen
                    </span>
                  </div>

                  <div className="space-y-6">
                    {selectedAnnouncement.attachments
                      ?.filter((f) => isImageAttachment(f.mime_type, f.original_name))
                      .map((img) => (
                        <div
                          key={img.id}
                          className="group relative w-full overflow-hidden rounded-2xl border bg-muted/20 shadow-md cursor-pointer"
                          onClick={() => setViewingImage({ url: img.url, name: img.original_name })}
                        >
                          <SecureAnnouncementImage
                            url={img.url}
                            alt={img.original_name}
                            className="w-full h-auto max-h-[650px] object-contain mx-auto bg-black/5 transition-transform duration-300 group-hover:scale-[1.01]"
                          />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                            <span className="bg-black/80 text-white text-xs font-semibold px-3 py-1.5 rounded-full flex items-center gap-1.5 backdrop-blur-sm shadow-xl">
                              <ZoomIn className="w-4 h-4" /> Expand Full Image
                            </span>
                          </div>

                          <div className="px-4 py-2.5 bg-background/90 border-t backdrop-blur-sm flex items-center justify-between text-xs text-muted-foreground">
                            <span className="font-medium truncate max-w-sm">{img.original_name}</span>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs gap-1"
                              onClick={(e) => {
                                e.stopPropagation();
                                void downloadAttachment(img.url, img.original_name);
                              }}
                            >
                              <Download className="w-3.5 h-3.5" /> Download
                            </Button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t bg-muted/20 flex justify-end shrink-0">
              <Button variant="outline" size="sm" onClick={() => setSelectedAnnouncement(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* FULLSCREEN RAW LIGHTBOX VIEWER */}
      {viewingImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setViewingImage(null)}
        >
          <div
            className="relative max-w-5xl w-full bg-background rounded-2xl overflow-hidden shadow-2xl flex flex-col border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/40">
              <p className="text-sm font-medium truncate max-w-md">{viewingImage.name}</p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => void downloadAttachment(viewingImage.url, viewingImage.name)}
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </Button>
                <button
                  type="button"
                  className="p-1.5 rounded-md text-muted-foreground hover:bg-muted"
                  onClick={() => setViewingImage(null)}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="p-4 flex items-center justify-center bg-black/5 overflow-auto max-h-[80vh]">
              <SecureAnnouncementImage
                url={viewingImage.url}
                alt={viewingImage.name}
                className="max-h-[75vh] w-auto max-w-full object-contain rounded-lg shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
