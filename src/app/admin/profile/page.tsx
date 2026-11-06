"use client";

import { ApplicationProfileView } from "@/components/profile/ApplicationProfileView";

export default function AdminProfilePage() {
  return <ApplicationProfileView editHref="/admin/profile/edit" />;
}
