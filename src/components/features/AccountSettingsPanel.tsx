"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

export function AccountSettingsPanel() {
  const { currentUser, applicationProfile, logout } = useAppContext();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    setLoggingOut(true);
    setError(null);
    try {
      await logout();
      router.replace("/");
    } catch (logoutError) {
      setError(logoutError instanceof Error ? logoutError.message : "Unable to sign out. Please try again.");
      setLoggingOut(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage your account and sign-in security.</p>
      </header>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><UserRound className="h-5 w-5 text-primary" />Account information</CardTitle>
          <CardDescription>Your account details are managed by Dharashiv Foundation and Supabase.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <AccountField label="Name" value={applicationProfile?.full_name || currentUser?.name || "Not available"} />
          <AccountField label="Email" value={currentUser?.email || "Not available"} />
          <AccountField label="Application role" value={currentUser?.applicationRole || "Not available"} />
          <AccountField label="Account status" value={currentUser?.accountStatus || "Not available"} />
          <div className="sm:col-span-2">
            <Button asChild variant="outline"><Link href={currentUser?.applicationRole === "SYSTEM_ADMIN" ? "/admin/profile/edit" : "/member/profile/edit"}>Edit profile</Link></Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-primary" />Password and security</CardTitle>
          <CardDescription>Verify your current password before setting a new password.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">For security, you will be asked to confirm your current password first.</p>
          <Button asChild variant="outline"><Link href="/reset-password">Change password</Link></Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" />Preferences and privacy</CardTitle>
          <CardDescription>These preferences are not stored by the current V1 backend.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Notification preferences and public-profile visibility are not available yet. No unsaved or browser-only switches are shown.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sign out</CardTitle>
          <CardDescription>End your current authenticated session on this device.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => void signOut()} disabled={loggingOut}>
            <LogOut className="mr-2 h-4 w-4" />{loggingOut ? "Signing out..." : "Sign out"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function AccountField({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-1 break-words text-sm font-medium">{value}</p></div>;
}
