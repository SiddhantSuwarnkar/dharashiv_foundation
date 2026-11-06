"use client";

import { UnavailableFeature } from "@/components/shared/UnavailableFeature";

export default function DirectoryPage() {
  return <UnavailableFeature title="Member directory is unavailable" description="The V1 permissions do not define a member directory or public profile visibility. This page does not display mock member records." returnHref="/dashboard" />;
}
