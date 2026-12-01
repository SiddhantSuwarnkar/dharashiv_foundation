"use client";

import { ProfileCompletionNudge } from "@/components/shared/ProfileCompletionNudge";
import { AdminDashboardStats } from "@/components/features/AdminDashboardStats";
import { PeopleYouMayKnowSection } from "@/components/shared/PeopleYouMayKnowSection";

export default function AdminDashboardPage() {
  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-10">
      <div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Dashboard Overview</h2>
        <p className="text-muted-foreground mt-1 text-sm sm:text-base">Monitor the network&apos;s growth and recent activities.</p>
      </div>

      <ProfileCompletionNudge role="admin" />
      <PeopleYouMayKnowSection viewAllHref="/admin/members" />
      <AdminDashboardStats />
    </div>
  );
}
