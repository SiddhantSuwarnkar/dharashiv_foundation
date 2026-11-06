"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { JobsPanel } from "@/components/features/JobsPanel";

export function JobsRoute({ admin = false }: { admin?: boolean }) {
  return <Suspense fallback={<div role="status" className="p-6">Loading jobs...</div>}><JobsRouteContent admin={admin} /></Suspense>;
}

function JobsRouteContent({ admin }: { admin: boolean }) {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("q") ?? "";
  return <JobsPanel key={`${admin}-${initialSearch}`} admin={admin} initialSearch={initialSearch} />;
}
