"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X } from "lucide-react";
import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { useAppContext } from "@/context/AppContext";
import { Avatar } from "@/components/ui/Avatar";

const adminNavigation = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/members", label: "Members" },
  { href: "/admin/categories", label: "Categories" },
  { href: "/admin/events", label: "Events" },
  { href: "/admin/jobs", label: "Jobs/Vacancies" },
  { href: "/admin/applications", label: "Applications" },
  { href: "/admin/registrations", label: "Registrations" },
  { href: "/admin/analytics", label: "Member Analytics" },
  { href: "/admin/role-management", label: "Role Management" },
  { href: "/admin/announcements", label: "Announcements" },
  { href: "/admin/notifications", label: "Notifications" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/profile", label: "My Profile" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { currentUser, applicationProfile, authLoading, profileCompletionRequired } = useAppContext();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    ); 
  }

  return (
    <div className="flex min-h-screen bg-muted/30 overflow-x-hidden">
      <AdminSidebar />
      <div className="md:pl-64 flex flex-col flex-1 min-w-0 w-full dark bg-background text-foreground min-h-screen">
        <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-x-4 border-b bg-background px-4 shadow-sm sm:gap-x-6 sm:px-6 lg:px-8 justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-lg border text-muted-foreground hover:bg-muted md:hidden shrink-0" aria-label={mobileMenuOpen ? "Close admin navigation" : "Open admin navigation"} aria-expanded={mobileMenuOpen} aria-controls="admin-mobile-navigation" onClick={() => setMobileMenuOpen((open) => !open)}>
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <h1 className="text-lg font-semibold leading-6 text-foreground sm:text-xl truncate">Admin Console</h1>
          </div>
          <div className="flex items-center space-x-4 shrink-0">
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
        {mobileMenuOpen && <nav id="admin-mobile-navigation" aria-label="Admin navigation" className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-b bg-background p-3 md:hidden">
          {adminNavigation.map((item) => {
            const active = pathname === item.href;
            return <Link key={item.href} href={item.href} onClick={() => setMobileMenuOpen(false)} aria-current={active ? "page" : undefined} className={`rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
              {item.label}
            </Link>;
          })}
        </nav>}
        <main className="flex-1 min-w-0 p-3 sm:p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
