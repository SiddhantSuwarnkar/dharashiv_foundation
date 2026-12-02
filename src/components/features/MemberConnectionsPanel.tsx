"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Clock3, UserRoundX, Users, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { MemberIdentityLink } from "@/components/features/MemberIdentityLink";
import { apiRequest } from "@/lib/api";
import type { ApiConnection, ApiData, ApiPage } from "@/types/api";

const views = [
  { id: "connections", label: "My Connections", path: "/api/connections/accepted" },
  { id: "incoming", label: "Received Requests", path: "/api/connections/requests/incoming" },
  { id: "outgoing", label: "Sent Requests", path: "/api/connections/requests/outgoing" },
] as const;

type ViewId = (typeof views)[number]["id"];

export function MemberConnectionsPanel() {
  const [activeView, setActiveView] = useState<ViewId>("connections");
  const [records, setRecords] = useState<ApiConnection[]>([]);
  const [counts, setCounts] = useState<Record<ViewId, number>>({
    connections: 0,
    incoming: 0,
    outgoing: 0,
  });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const view = views.find((item) => item.id === activeView) ?? views[0];

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), limit: "20" });
    apiRequest<ApiPage<ApiConnection>>(`${view.path}?${query}`)
      .then((result) => {
        if (active) {
          setRecords(result.data);
          setTotalPages(result.pagination.totalPages);
          setCounts((prev) => ({ ...prev, [activeView]: result.pagination.total }));
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setRecords([]);
          setError(loadError instanceof Error ? loadError.message : "Unable to load your connections.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeView, page, refresh, view.path]);

  useEffect(() => {
    let active = true;
    Promise.all(
      views.map(async (item) => {
        const res = await apiRequest<ApiPage<ApiConnection>>(`${item.path}?page=1&limit=1`);
        return [item.id, res.pagination.total] as const;
      })
    )
      .then((entries) => {
        if (!active) return;
        const nextCounts = { connections: 0, incoming: 0, outgoing: 0 };
        for (const [id, total] of entries) {
          nextCounts[id] = total;
        }
        setCounts(nextCounts);
      })
      .catch(() => {
        // Ignore background count refresh failure; active list displays real errors
      });
    return () => { active = false; };
  }, [refresh]);

  async function performAction(connection: ApiConnection, action: "accept" | "reject" | "cancel" | "remove") {
    if (action === "remove" && !window.confirm(`Remove ${connection.member_name} from your connections?`)) return;
    setActionId(connection.id);
    setError(null);
    setNotice(null);
    const actionConfig = {
      accept: { path: `/api/connections/requests/${connection.id}/accept`, method: "PATCH", success: `${connection.member_name} is now connected with you.` },
      reject: { path: `/api/connections/requests/${connection.id}/reject`, method: "PATCH", success: "Connection request rejected." },
      cancel: { path: `/api/connections/requests/${connection.id}`, method: "DELETE", success: "Outgoing request cancelled." },
      remove: { path: `/api/connections/accepted/${connection.id}`, method: "DELETE", success: `${connection.member_name} was removed from your connections.` },
    }[action];
    try {
      await apiRequest<ApiData<{ id: string; status: string }>>(actionConfig.path, {
        method: actionConfig.method,
      });
      setNotice(actionConfig.success);
      setLoading(true);
      setRefresh((value) => value + 1);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Unable to update the connection.");
    } finally {
      setActionId(null);
    }
  }

  const emptyStates: Record<ViewId, { heading: string; body: string; showDiscover: boolean }> = {
    connections: {
      heading: "No connections yet",
      body: "Start discovering entrepreneurs to build your network.",
      showDiscover: true,
    },
    incoming: {
      heading: "No received requests",
      body: "Incoming connection requests from community members will appear here.",
      showDiscover: false,
    },
    outgoing: {
      heading: "No sent requests",
      body: "Connection requests you send to other members will appear here.",
      showDiscover: true,
    },
  };

  const emptyState = emptyStates[activeView];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">My Network</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage your connections and pending requests.</p>
      </header>

      <div className="flex flex-wrap gap-6 border-b border-border" role="tablist" aria-label="Network sections">
        {views.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveView(item.id);
                setPage(1);
                setLoading(true);
                setRecords([]);
                setError(null);
                setNotice(null);
              }}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label} ({counts[item.id]})
            </button>
          );
        })}
      </div>

      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-primary">{notice}</div>}

      {loading ? (
        <p role="status" className="py-8 text-center text-sm text-muted-foreground">Loading {view.label.toLowerCase()}...</p>
      ) : records.length === 0 ? (
        <Card className="border-border bg-card">
          <CardContent className="p-10 text-center sm:p-14">
            <Users className="mx-auto h-10 w-10 text-muted-foreground/70" />
            <h2 className="mt-4 text-lg font-semibold text-foreground">{emptyState.heading}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{emptyState.body}</p>
            {emptyState.showDiscover && (
              <div className="mt-6">
                <Button asChild className="rounded-lg px-6">
                  <Link href="/member/discover">Discover Entrepreneurs</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {records.map((connection) => (
            <Card key={connection.id} className="border-border bg-card shadow-sm">
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="min-w-0">
                  <MemberIdentityLink memberId={connection.member_id} name={connection.member_name} />
                  <p className="mt-2 text-sm capitalize text-muted-foreground">
                    {activeView === "connections"
                      ? `Connected ${new Date(connection.updated_at).toLocaleDateString()}`
                      : `Requested ${new Date(connection.created_at).toLocaleDateString()}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeView === "incoming" && <>
                    <Button size="sm" disabled={actionId === connection.id} onClick={() => void performAction(connection, "accept")}>
                      <Check className="mr-2 h-4 w-4" />Accept
                    </Button>
                    <Button size="sm" variant="outline" disabled={actionId === connection.id} onClick={() => void performAction(connection, "reject")}>
                      <X className="mr-2 h-4 w-4" />Reject
                    </Button>
                  </>}
                  {activeView === "outgoing" && (
                    <Button size="sm" variant="outline" disabled={actionId === connection.id} onClick={() => void performAction(connection, "cancel")}>
                      <Clock3 className="mr-2 h-4 w-4" />Cancel request
                    </Button>
                  )}
                  {activeView === "connections" && (
                    <Button size="sm" variant="outline" disabled={actionId === connection.id} onClick={() => void performAction(connection, "remove")}>
                      <UserRoundX className="mr-2 h-4 w-4" />Remove
                    </Button>
                  )}
                  {actionId === connection.id && <span role="status" className="sr-only">Updating connection...</span>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!loading && totalPages > 1 && (
        <div className="flex justify-center gap-3">
          <Button variant="outline" disabled={page <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }}>Previous</Button>
          <span className="self-center text-sm">Page {page} of {totalPages}</span>
          <Button variant="outline" disabled={page >= totalPages} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Next</Button>
        </div>
      )}
    </div>
  );
}
