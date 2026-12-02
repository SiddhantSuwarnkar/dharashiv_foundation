"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, KeyRound, LogOut, ShieldCheck, Trash2, UserRound } from "lucide-react";
import { useAppContext } from "@/context/AppContext";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";

export function AccountSettingsPanel() {
  const { currentUser, applicationProfile, logout } = useAppContext();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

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

  async function handleExportData() {
    setExporting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const result = await apiRequest<{ data: unknown }>("/api/profile/me/export");
      const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "dharashiv-profile-export.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setStatusMessage("Your data export has been downloaded.");
    } catch (exportErr) {
      setError(exportErr instanceof Error ? exportErr.message : "Unable to export your data.");
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount() {
    if (deleteText.trim().toUpperCase() !== "DELETE") {
      setError('Type "DELETE" to permanently delete your account.');
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await apiRequest<{ data: { deleted: boolean } }>("/api/profile/me", {
        method: "DELETE",
        body: JSON.stringify({ confirmation: "DELETE" }),
      });
      await logout();
      router.replace("/");
    } catch (delErr) {
      setError(delErr instanceof Error ? delErr.message : "Unable to delete your account.");
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage your account and sign-in security.</p>
      </header>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {statusMessage && <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{statusMessage}</p>}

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
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" />Data &amp; Privacy</CardTitle>
          <CardDescription>Download a copy of your account data or permanently erase your profile.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">Export your profile details, applications, event registrations, and connections as JSON.</p>
            <Button variant="outline" onClick={() => void handleExportData()} disabled={exporting}>
              <Download className="mr-2 h-4 w-4" />{exporting ? "Exporting..." : "Download my data"}
            </Button>
          </div>
          <div className="border-t border-border pt-4">
            {!showDeleteConfirm ? (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="text-sm text-muted-foreground">Permanently delete your profile, connections, and uploaded files from the community portal.</p>
                <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => setShowDeleteConfirm(true)}>
                  <Trash2 className="mr-2 h-4 w-4" />Delete account
                </Button>
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
                <p className="text-sm font-medium text-destructive">This action cannot be undone. Type DELETE below to confirm.</p>
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    value={deleteText}
                    onChange={(e) => setDeleteText(e.target.value)}
                    placeholder="Type DELETE"
                    className="max-w-xs"
                    aria-label="Confirm account deletion"
                  />
                  <Button
                    variant="destructive"
                    disabled={deleting || deleteText.trim().toUpperCase() !== "DELETE"}
                    onClick={() => void handleDeleteAccount()}
                  >
                    {deleting ? "Deleting..." : "Confirm permanent deletion"}
                  </Button>
                  <Button variant="ghost" disabled={deleting} onClick={() => { setShowDeleteConfirm(false); setDeleteText(""); }}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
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
