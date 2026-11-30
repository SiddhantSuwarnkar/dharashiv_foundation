"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { apiRequest } from "@/lib/api";
import { useAppContext } from "@/context/AppContext";
import type { ApiData, ApiNotification, ApiPage } from "@/types/api";

export function NotificationsPanel() {
  const router = useRouter();
  const { currentUser } = useAppContext();
  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("created_at");
  const [order, setOrder] = useState("DESC");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: String(page), limit: "20", search, sort, order });
      if (status) query.set("status", status);
      const result = await apiRequest<ApiPage<ApiNotification> & { unreadCount: number }>(`/api/notifications?${query}`);
      setNotifications(result.data);
      setUnreadCount(result.unreadCount);
      setTotalPages(result.pagination.totalPages);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [order, page, search, sort, status]);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), limit: "20", search, sort, order });
    if (status) query.set("status", status);
    apiRequest<ApiPage<ApiNotification> & { unreadCount: number }>(`/api/notifications?${query}`)
      .then((result) => {
        if (active) {
          setNotifications(result.data);
          setUnreadCount(result.unreadCount);
          setTotalPages(result.pagination.totalPages);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load notifications.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [order, page, search, sort, status]);

  async function markRead(id: string) {
    try {
      const result = await apiRequest<ApiData<ApiNotification>>(`/api/notifications/${id}/read`, { method: "PATCH" });
      if (notifications.some((item) => item.id === id && !item.read_at)) {
        setUnreadCount((count) => Math.max(0, count - 1));
      }
      setNotifications((current) => current.map((item) => item.id === id ? result.data : item));
      window.dispatchEvent(new Event("notificationsChanged"));
      await loadNotifications();
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "Unable to update notification.");
    }
  }

  async function markAllRead() {
    try {
      await apiRequest("/api/notifications/read-all", { method: "PATCH" });
      setUnreadCount(0);
      window.dispatchEvent(new Event("notificationsChanged"));
      await loadNotifications();
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "Unable to update notifications.");
    }
  }

  function relatedHref(notification: ApiNotification) {
    const admin = currentUser?.applicationRole === "SYSTEM_ADMIN";
    if (notification.entity_type === "JOB_APPLICATION") return admin ? "/admin/applications" : "/member/jobs";
    if (notification.entity_type === "EVENT") return admin ? "/admin/registrations" : "/member/events";
    if (notification.entity_type === "ANNOUNCEMENT") return admin ? "/admin/announcements" : "/member/announcements";
    return null;
  }

  async function openRelated(notification: ApiNotification) {
    const href = relatedHref(notification);
    if (!href) return;
    if (!notification.read_at) await markRead(notification.id);
    router.push(href);
  }

  const hasUnread = unreadCount > 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="flex items-center justify-between gap-4"><div><h1 className="text-2xl font-bold tracking-tight">Notifications</h1><p className="mt-1 text-sm text-muted-foreground">Updates on your applications, registrations, and foundation announcements.</p></div>{hasUnread && <Button variant="outline" size="sm" onClick={() => void markAllRead()}><Check className="mr-2 h-4 w-4" />Mark all as read</Button>}</header>
      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      <div className="flex flex-wrap gap-2"><Input aria-label="Search notifications" placeholder="Search notifications" value={search} onChange={(event) => { setLoading(true); setPage(1); setSearch(event.target.value); }} /><select aria-label="Filter notifications by read state" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { setLoading(true); setPage(1); setStatus(event.target.value); }}><option value="">All notifications</option><option value="UNREAD">Unread</option><option value="READ">Read</option></select><select aria-label="Sort notifications" className="h-10 rounded-md border bg-background px-3 text-sm" value={`${sort}:${order}`} onChange={(event) => { const [nextSort, nextOrder] = event.target.value.split(":"); setLoading(true); setPage(1); setSort(nextSort); setOrder(nextOrder); }}><option value="created_at:DESC">Newest first</option><option value="created_at:ASC">Oldest first</option><option value="title:ASC">Title A–Z</option><option value="read_at:ASC">Read state</option></select></div>
      {loading ? <p role="status">Loading notifications...</p> : notifications.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center"><Bell className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">You are all caught up</p><p className="mt-1 text-sm text-muted-foreground">New updates will appear here.</p></div> : <div className="space-y-3">{notifications.map((notification) => <Card key={notification.id} className={!notification.read_at ? "border-primary/30 bg-primary/5" : ""}><CardContent className="flex items-start justify-between gap-4 p-4"><div><p className="font-medium">{notification.title}</p><p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{notification.body}</p><p className="mt-2 text-xs text-muted-foreground">{new Date(notification.created_at).toLocaleString()}</p><div className="mt-2 flex gap-2">{relatedHref(notification) && <Button size="sm" variant="link" className="h-auto p-0" onClick={() => void openRelated(notification)}>Open related page</Button>}{!notification.read_at && <Button size="sm" variant="ghost" className="h-auto p-0" onClick={() => void markRead(notification.id)}>Mark read</Button>}</div></div></CardContent></Card>)}</div>}
      {!loading && totalPages > 1 && <div className="flex justify-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</Button><span className="self-center text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button></div>}
    </div>
  );
}
