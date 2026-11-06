"use client";

import { UnavailableFeature } from "@/components/shared/UnavailableFeature";

export default function AdminDiscoverPage() {
  return <UnavailableFeature title="Member discovery is unavailable" description="The V1 permissions do not define a member directory or public profile visibility. This page does not display mock member records." returnHref="/admin" />;
}
