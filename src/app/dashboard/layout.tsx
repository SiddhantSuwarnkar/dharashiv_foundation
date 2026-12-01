"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { EntrepreneurSidebar } from "@/components/layout/EntrepreneurSidebar";
import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { useAppContext } from "@/context/AppContext";
import { Avatar } from "@/components/ui/Avatar";
import Link from "next/link";
import { RoleGuard } from "@/components/auth/RoleGuard";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const {
    currentUser,
    applicationProfile,
    authLoading,
    profileCompletionRequired,
    authError,
  } = useAppContext();
  const router = useRouter();
  const pathname = usePathname();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (profileCompletionRequired) {
      router.replace("/register?complete=1");
      return;
    }
    if (!currentUser) {
      if (!authError) router.replace("/login");
    } else if (currentUser.applicationRole === "SYSTEM_ADMIN" && pathname === "/dashboard") {
      router.replace("/admin");
    }
  }, [authError, authLoading, currentUser, profileCompletionRequired, router, pathname]);

  if (authLoading || profileCompletionRequired || !currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const isAdmin = currentUser.applicationRole === "SYSTEM_ADMIN";

  return (
    <RoleGuard>
      <div className="flex min-h-screen bg-muted/30 overflow-x-hidden">
      {isAdmin ? (
        <AdminSidebar />
      ) : (
        <EntrepreneurSidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
      )}
      
      <div className="md:pl-64 flex flex-col flex-1 min-w-0 w-full dark bg-background text-foreground min-h-screen">
        {isAdmin ? (
          <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-x-4 border-b bg-background px-4 shadow-sm sm:gap-x-6 sm:px-6 lg:px-8 justify-between">
            <h1 className="text-xl font-semibold leading-6 text-foreground">Admin Console</h1>
            <div className="flex items-center space-x-4">
              <Link href="/admin/profile" className="flex items-center gap-x-3 hover:opacity-80 transition-opacity">
                <div className="hidden lg:flex flex-col items-end">
                  <span className="text-sm font-semibold leading-none text-foreground">
                    {currentUser.name || currentUser.email}
                  </span>
                  <span className="text-xs text-muted-foreground mt-1">
                    {currentUser.applicationRole}
                  </span>
                </div>
                <Avatar size="sm" fallback={applicationProfile?.full_name.charAt(0) || currentUser.email.charAt(0)} />
              </Link>
            </div>
          </header>
        ) : (
          <DashboardHeader onMenuClick={() => setIsSidebarOpen(true)} />
        )}
        
        <main className="flex-1 min-w-0 p-3 sm:p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
    </RoleGuard>
  );
}
