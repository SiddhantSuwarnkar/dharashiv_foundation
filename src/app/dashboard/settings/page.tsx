"use client";

import { UnavailableFeature } from "@/components/shared/UnavailableFeature";

export default function DashboardSettingsPage() {
  return <UnavailableFeature title="Settings are not available" description="The current V1 PostgreSQL schema does not store member preferences. No local-only changes will be presented as saved." returnHref="/dashboard" />;
}
