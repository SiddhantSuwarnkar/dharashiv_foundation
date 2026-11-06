"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAppContext } from "@/context/AppContext";

interface RoleGuardProps {
  children: React.ReactNode;
}

export function RoleGuard({ children }: RoleGuardProps) {
  const {
    currentUser,
    authLoading,
    authError,
    profileCompletionRequired,
  } = useAppContext();
  const router = useRouter();
  const pathname = usePathname();
  const expectedDashboard =
    currentUser?.applicationRole === "SYSTEM_ADMIN"
      ? "/admin"
      : currentUser?.applicationRole === "GENERAL_MEMBER"
        ? "/member"
        : "/login";
  const currentBase = "/" + pathname.split("/")[1];
  const isAuthorized = Boolean(
    currentUser &&
      currentUser.accountStatus === "ACTIVE" &&
      !profileCompletionRequired &&
      ((currentBase === "/admin" &&
        currentUser.applicationRole === "SYSTEM_ADMIN") ||
        (currentBase === "/member" &&
          currentUser.applicationRole === "GENERAL_MEMBER"))
  );

  useEffect(() => {
    if (authLoading) return;

    if (profileCompletionRequired) {
      router.replace("/register?complete=1");
      return;
    }

    if (!currentUser) {
      if (!authError) router.replace("/login");
      return;
    }

    if (currentUser.accountStatus !== "ACTIVE") {
      return;
    }

    if (!isAuthorized) {
      router.replace(expectedDashboard);
    }
  }, [
    authError,
    authLoading,
    currentUser,
    expectedDashboard,
    isAuthorized,
    profileCompletionRequired,
    router,
  ]);

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F7]">
        <div className="text-center space-y-4">
          {authLoading ? (
            <>
              <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="text-muted-foreground font-medium">Verifying access...</p>
            </>
          ) : authError ? (
            <p role="alert" className="text-red-600 font-medium">{authError}</p>
          ) : profileCompletionRequired ? (
            <p className="text-muted-foreground font-medium">
              Redirecting to profile completion...
            </p>
          ) : currentUser && currentUser.accountStatus !== "ACTIVE" ? (
            <p role="alert" className="text-red-600 font-medium">
              Your application account is {currentUser.accountStatus.toLowerCase()} and cannot access this page.
            </p>
          ) : (
            <>
              <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="text-muted-foreground font-medium">Verifying access...</p>
            </>
          )}
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
