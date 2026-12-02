"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MemberSidebar } from "@/components/layout/MemberSidebar";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { useAppContext } from "@/context/AppContext";
import { RoleGuard } from "@/components/auth/RoleGuard";

export default function MemberLayout({ children }: { children: React.ReactNode }) {
  const { currentUser, authLoading, authError, profileCompletionRequired } = useAppContext();
  const router = useRouter();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && profileCompletionRequired) {
      router.replace("/register?complete=1");
      return;
    }
    if (!authLoading && !currentUser && !authError) {
      router.replace("/login");
    }
  }, [authLoading, authError, currentUser, profileCompletionRequired, router]);

  if (authLoading || profileCompletionRequired) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!currentUser) {
    if (!authError) return null;
    return (
      <div role="alert" className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background p-6 text-center">
        <p className="text-red-600 font-medium">{authError}</p>
        <Link href="/login" className="text-primary hover:underline">Return to sign in</Link>
      </div>
    );
  }

  return (
    <RoleGuard>
      <div className="flex min-h-screen bg-muted/30 overflow-x-hidden">
      <MemberSidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
      
      <div className="md:pl-64 flex flex-col flex-1 min-w-0 w-full">
        <DashboardHeader onMenuClick={() => setIsSidebarOpen(true)} />
        
        <main className="flex-1 min-w-0 p-3 sm:p-4 md:p-8">
          {children}
        </main>
      </div>
      </div>
    </RoleGuard>
  );
}
