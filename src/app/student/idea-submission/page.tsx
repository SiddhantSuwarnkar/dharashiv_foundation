"use client";

import { UnavailableFeature } from "@/components/shared/UnavailableFeature";

export default function StudentIdeaSubmissionPage() {
  return <UnavailableFeature title="Idea submissions are outside V1" description="Student ideas are explicitly outside the agreed V1 scope. No mock idea form or fake submission action is available." returnHref="/student" />;
}
