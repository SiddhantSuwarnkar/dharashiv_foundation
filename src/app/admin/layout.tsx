"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { useAppContext } from "@/context/AppContext";
import { Avatar } from "@/components/ui/Avatar";
import Link from "next/link";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { currentUser, applicationProfile, authLoading, profileCompletionRequired } = useAppContext();
  const router = useRouter();

  useEffect(() => {
    if (authLoading) return;
    if (profileCompletionRequired) {
      router.replace("/register?complete=1");
    } else if (!currentUser) {
      router.replace("/login");
    } else if (currentUser.applicationRole !== "SYSTEM_ADMIN") {
      router.replace("/member");
    }
  }, [authLoading, currentUser, profileCompletionRequired, router]);

  if (
    authLoading ||
    !currentUser ||
    currentUser.applicationRole !== "SYSTEM_ADMIN" ||
    currentUser.accountStatus !== "ACTIVE" ||
    profileCompletionRequired
  ) {
    if (
      !authLoading &&
      currentUser &&
      currentUser.accountStatus !== "ACTIVE"
    ) {
      return (
        <div role="alert" className="min-h-screen flex items-center justify-center p-6 text-center">
          Your application account is {currentUser.accountStatus.toLowerCase()} and cannot access the admin area.
        </div>
      );
    }
    return null; 
  }

  return (
    <div className="flex min-h-screen bg-muted/30">
      <AdminSidebar />
      <div className="md:pl-64 flex flex-col flex-1 dark bg-background text-foreground min-h-screen">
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
        <main className="flex-1 p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
