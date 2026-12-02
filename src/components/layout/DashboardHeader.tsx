"use client";

import { Menu, Bell, Moon, Search, Sun } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ProfileCompletionAvatar } from "@/components/ui/ProfileCompletionAvatar";
import { useAppContext } from "@/context/AppContext";
import { usePathname, useRouter } from "next/navigation";
import { Input } from "@/components/ui/Input";
import { apiRequest } from "@/lib/api";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

interface DashboardHeaderProps {
  onMenuClick?: () => void;
}

export function DashboardHeader({ onMenuClick }: DashboardHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, applicationProfile } = useAppContext();
  const currentProfile = applicationProfile
    ? {
        name: applicationProfile.full_name,
        profile_completion_percent: applicationProfile.profile_completion_percent,
      }
    : null;
  const profilePath =
    currentUser?.applicationRole === "SYSTEM_ADMIN"
      ? "/admin/profile"
      : "/member/profile";
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [isDark, setIsDark] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationError, setNotificationError] = useState<string | null>(null);

  // Generate clickable breadcrumbs from pathname (hide raw UUIDs)
  const paths = pathname.split("/").filter(Boolean);
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const formatSegmentLabel = (segment: string) => {
    if (uuidPattern.test(segment)) return "Details";
    return segment
      .split("-")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };
  const breadcrumbs = [
    { label: "Home", href: "/" },
    ...paths.map((segment, idx) => ({
      label: formatSegmentLabel(segment),
      href: `/${paths.slice(0, idx + 1).join("/")}`,
    })),
  ];

  useEffect(() => {
    let savedDark = false;
    try {
      const stored = window.localStorage.getItem("theme");
      if (stored === "dark") {
        document.documentElement.classList.add("dark");
        savedDark = true;
      } else if (stored === "light") {
        document.documentElement.classList.remove("dark");
        savedDark = false;
      } else {
        savedDark = document.documentElement.classList.contains("dark");
      }
    } catch {
      savedDark = document.documentElement.classList.contains("dark");
    }

    const timeout = window.setTimeout(() => setIsDark(savedDark), 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const refreshUnread = async () => {
      if (!currentUser) {
        setUnreadCount(0);
        return;
      }
      try {
        const result = await apiRequest<{ unreadCount: number }>("/api/notifications?page=1&limit=1");
        if (active) {
          setUnreadCount(result.unreadCount);
          setNotificationError(null);
        }
      } catch (error) {
        if (active) {
          setUnreadCount(0);
          setNotificationError(error instanceof Error ? error.message : "Unable to load unread notifications.");
        }
      }
    };
    void refreshUnread();
    const interval = window.setInterval(() => void refreshUnread(), 60000);
    window.addEventListener("notificationsChanged", refreshUnread);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("notificationsChanged", refreshUnread);
    };
  }, [currentUser]);

  const notificationsPath =
    currentUser?.applicationRole === "SYSTEM_ADMIN"
      ? "/admin/notifications"
      : "/member/notifications";

  const toggleTheme = () => {
    if (typeof document !== "undefined") {
      const root = document.documentElement;
      root.classList.toggle("dark");
      const nextDark = root.classList.contains("dark");
      setIsDark(nextDark);
      try {
        window.localStorage.setItem("theme", nextDark ? "dark" : "light");
      } catch {
        // Ignore storage restriction errors
      }
    }
  };

  return (
    <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-x-4 border-b bg-background px-4 shadow-sm sm:gap-x-6 sm:px-6 lg:px-8">
      <Button variant="ghost" size="icon" className="md:hidden shrink-0" onClick={onMenuClick}>
        <Menu className="h-6 w-6" />
      </Button>

      <div className="flex flex-1 justify-between items-center gap-x-4 self-stretch lg:gap-x-6">
        
        {/* Left: Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="hidden sm:flex text-sm text-muted-foreground whitespace-nowrap">
          {breadcrumbs.map((crumb, i) => {
            const isLast = i === breadcrumbs.length - 1;
            return (
              <span key={crumb.href} className="flex items-center">
                {i > 0 && <span className="mx-2 text-muted-foreground/50">{">"}</span>}
                {isLast ? (
                  <span className="font-semibold text-foreground">{crumb.label}</span>
                ) : (
                  <Link
                    href={crumb.href}
                    className="hover:text-primary hover:underline transition-colors"
                  >
                    {crumb.label}
                  </Link>
                )}
              </span>
            );
          })}
        </nav>

        {/* Center: Search */}
        <div className="flex-1 max-w-lg hidden md:flex items-center mx-4">
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <form onSubmit={(e) => {
              e.preventDefault();
              const val = searchInputRef.current?.value;
              const jobsPath =
                currentUser?.applicationRole === "SYSTEM_ADMIN"
                  ? "/admin/jobs"
                  : "/member/jobs";
              router.push(val ? `${jobsPath}?q=${encodeURIComponent(val)}` : jobsPath);
            }}>
              <Input 
                ref={searchInputRef}
                placeholder="Search jobs..."
                className="pl-9 pr-12 rounded-full bg-card border-border h-10 w-full focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary transition-all shadow-sm"
              />
            </form>
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center pointer-events-none">
              <span className="text-xs border rounded px-1.5 py-0.5 text-muted-foreground bg-background font-mono">⌘K</span>
            </div>
          </div>
        </div>

        {/* Right: Actions and Profile */}
        <div className="flex items-center gap-x-4 lg:gap-x-6 shrink-0">
          
          <div className="hidden lg:block text-sm font-medium text-muted-foreground">
            {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </div>

          <Button variant="ghost" size="icon" className="relative text-muted-foreground hover:text-foreground" asChild>
            <Link href={notificationsPath} aria-label={notificationError ? "Notifications unavailable" : "Notifications"} title={notificationError ?? "Notifications"}>
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white border-2 border-background">
                  {unreadCount}
                </span>
              )}
            </Link>
          </Button>

          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground" onClick={toggleTheme}>
            {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </Button>

          <div className="hidden lg:block lg:h-6 lg:w-px lg:bg-border" aria-hidden="true" />

          <Link href={profilePath} className="flex items-center gap-x-3 hover:opacity-80 transition-opacity">
            <div className="hidden lg:flex flex-col items-end">
              <span className="text-sm font-semibold leading-none text-foreground">
                {currentUser?.name || currentUser?.email}
              </span>
              <span className="text-xs text-muted-foreground mt-1">
                {currentUser?.applicationRole === "SYSTEM_ADMIN"
                  ? "SYSTEM_ADMIN"
                  : currentUser?.applicationRole === "GENERAL_MEMBER"
                    ? "GENERAL_MEMBER"
                    : ""}
              </span>
            </div>
            <ProfileCompletionAvatar profile={currentProfile} size={32} strokeWidth={2.5} />
          </Link>
        </div>
      </div>
    </header>
  );
}
