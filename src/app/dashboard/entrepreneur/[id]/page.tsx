"use client";

import { UnavailableFeature } from "@/components/shared/UnavailableFeature";

export default function DashboardEntrepreneurPage() {
  return <UnavailableFeature title="Member directory is unavailable" description="The V1 permissions do not define access to other members' private profile details." returnHref="/dashboard" />;
}
