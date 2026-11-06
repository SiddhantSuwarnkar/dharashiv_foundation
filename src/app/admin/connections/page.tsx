"use client";

import { UnavailableFeature } from "@/components/shared/UnavailableFeature";

export default function AdminConnectionsPage() {
  return <UnavailableFeature title="Connections are outside V1" description="Member connections and messaging are not part of the agreed V1 scope. Sample people and local-only connection actions have been removed." returnHref="/admin" />;
}
