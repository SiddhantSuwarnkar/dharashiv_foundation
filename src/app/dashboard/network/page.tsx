"use client";

import { UnavailableFeature } from "@/components/shared/UnavailableFeature";

export default function DashboardNetworkPage() {
  return <UnavailableFeature title="Connections are outside V1" description="Networking and connection management are outside the agreed V1 scope. No sample connection data is shown." returnHref="/dashboard" />;
}
