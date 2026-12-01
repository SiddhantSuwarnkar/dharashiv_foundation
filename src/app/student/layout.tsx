"use client";

import { useState } from "react";
import { StudentSidebar } from "@/components/layout/StudentSidebar";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { GlobalChat } from "@/components/shared/GlobalChat";
import { RoleGuard } from "@/components/auth/RoleGuard";

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <RoleGuard>
      <div className="flex min-h-screen bg-muted/30 overflow-x-hidden">
      <StudentSidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
      
      <div className="md:pl-64 flex flex-col flex-1 min-w-0 w-full">
        <DashboardHeader onMenuClick={() => setIsSidebarOpen(true)} />
        
        <main className="flex-1 min-w-0 p-3 sm:p-4 md:p-8">
          {children}
        </main>
      </div>
      <GlobalChat />
      </div>
    </RoleGuard>
  );
}
