"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { useAppContext } from "@/context/AppContext";
import {
  changeAccountPassword,
  getAuthErrorMessage,
  verifyCurrentPassword,
} from "@/lib/supabase/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type ResetMode = "loading" | "request" | "change" | "update" | "invalid";

export default function ResetPasswordPage() {
  const { currentUser } = useAppContext();
  const [mode, setMode] = useState<ResetMode>("loading");
  const [hasSession, setHasSession] = useState(false);
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [currentPasswordVerified, setCurrentPasswordVerified] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const resetRequested = new URLSearchParams(window.location.search).get("update") === "1";
    void Promise.resolve()
      .then(() => getSupabaseBrowserClient().auth.getSession())
      .then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) {
          setHasSession(false);
          setMode(resetRequested ? "invalid" : "request");
          setError("Unable to verify your password reset session. Request a new reset link.");
          return;
        }
        if (data.session) {
          setHasSession(true);
          if (data.session.user?.email) {
            setEmail(data.session.user.email);
          }
          setMode(resetRequested ? "update" : "change");
        } else {
          setHasSession(false);
          setMode(resetRequested ? "invalid" : "request");
        }
      })
      .catch(() => {
        if (active) {
          setHasSession(false);
          setMode(resetRequested ? "invalid" : "request");
          setError("Unable to verify your password reset session. Request a new reset link.");
        }
      });
    return () => { active = false; };
  }, []);

  async function requestReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setIsLoading(true);
    try {
      const callback = new URL("/auth/callback", window.location.origin);
      callback.searchParams.set("next", "/reset-password?update=1");
      const { error: resetError } = await getSupabaseBrowserClient().auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: callback.toString() }
      );
      if (resetError) throw resetError;
      setSuccess("If an account exists for that email, a password reset link has been sent.");
    } catch (resetError) {
      setError(getAuthErrorMessage(resetError));
    } finally {
      setIsLoading(false);
    }
  }

  async function verifyExistingPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!currentPassword) {
      setError("Enter your current password.");
      return;
    }

    setIsLoading(true);
    try {
      const { data: { session } } = await getSupabaseBrowserClient().auth.getSession();
      if (!session) {
        throw new Error("Your sign-in session has expired. Please sign in again.");
      }
      await verifyCurrentPassword(session.access_token, currentPassword);
      setCurrentPasswordVerified(true);
    } catch (verifyError) {
      setCurrentPasswordVerified(false);
      setError(getAuthErrorMessage(verifyError));
    } finally {
      setIsLoading(false);
    }
  }

  async function submitChangedPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password === currentPassword) {
      setError("New password must be different from your current password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsLoading(true);
    try {
      const { data: { session } } = await getSupabaseBrowserClient().auth.getSession();
      if (!session) {
        throw new Error("Your sign-in session has expired. Please sign in again.");
      }
      await changeAccountPassword(session.access_token, currentPassword, password);
      await getSupabaseBrowserClient().auth.refreshSession().catch(() => null);
      setSuccess("Your password has been updated successfully.");
      setCurrentPassword("");
      setCurrentPasswordVerified(false);
      setPassword("");
      setConfirmPassword("");
    } catch (updateError) {
      setError(getAuthErrorMessage(updateError));
    } finally {
      setIsLoading(false);
    }
  }

  async function updatePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setIsLoading(true);
    try {
      const { error: updateError } = await getSupabaseBrowserClient().auth.updateUser({ password });
      if (updateError) throw updateError;
      setSuccess("Your password has been updated. Return to sign in.");
      setPassword("");
      setConfirmPassword("");
    } catch (updateError) {
      setError(getAuthErrorMessage(updateError));
    } finally {
      setIsLoading(false);
    }
  }

  if (mode === "loading") {
    return <div role="status" className="flex min-h-screen items-center justify-center text-muted-foreground">Verifying session...</div>;
  }

  const backHref = hasSession
    ? (currentUser?.applicationRole === "SYSTEM_ADMIN" ? "/admin/settings" : "/member/settings")
    : "/login";
  const backLabel = hasSession ? "Back to settings" : "Back to sign in";

  const title =
    mode === "change"
      ? currentPasswordVerified
        ? "Choose a new password"
        : "Change your password"
      : mode === "update"
        ? "Choose a new password"
        : "Reset your password";

  const description =
    mode === "change"
      ? currentPasswordVerified
        ? "Current password verified. Enter and confirm your new password below."
        : "Enter your current password first to verify your identity."
      : mode === "update"
        ? "Use a new password to secure your account."
        : "We will email you a secure password reset link.";

  return (
    <main className="flex min-h-screen flex-col justify-center bg-[#FAF9F7] py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md px-4 sm:px-0">
        <Card className="border border-border/50 shadow-lg">
          <CardHeader className="space-y-1 border-b bg-white pb-6">
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 bg-white pt-6">
            {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-600">{error}</p>}
            {success && <p role="status" className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-700">{success}</p>}
            {mode === "invalid" ? (
              <Button className="w-full" onClick={() => { setError(null); setMode("request"); }}>
                Request a new reset link
              </Button>
            ) : mode === "change" ? (
              !currentPasswordVerified ? (
                <form onSubmit={verifyExistingPassword} className="space-y-4">
                  <label className="block space-y-2 text-sm font-medium">
                    Current password
                    <Input
                      type="password"
                      autoComplete="current-password"
                      required
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      placeholder="Enter your current password"
                    />
                  </label>
                  <Button type="submit" disabled={isLoading} className="w-full">
                    {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Verifying...</> : "Verify current password"}
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSuccess(null);
                      setMode("request");
                    }}
                    className="block w-full text-center text-xs font-medium text-primary hover:underline cursor-pointer"
                  >
                    Forgot current password? Send a reset link instead
                  </button>
                </form>
              ) : (
                <form onSubmit={submitChangedPassword} className="space-y-4">
                  <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Current password verified</span>
                  </div>
                  <label className="block space-y-2 text-sm font-medium">
                    New password
                    <Input
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </label>
                  <label className="block space-y-2 text-sm font-medium">
                    Confirm new password
                    <Input
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                  </label>
                  <Button type="submit" disabled={isLoading} className="w-full">
                    {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Updating...</> : "Update password"}
                  </Button>
                </form>
              )
            ) : mode === "update" ? (
              <form onSubmit={updatePassword} className="space-y-4">
                <label className="block space-y-2 text-sm font-medium">
                  New password
                  <Input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
                </label>
                <label className="block space-y-2 text-sm font-medium">
                  Confirm new password
                  <Input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                </label>
                <Button type="submit" disabled={isLoading} className="w-full">
                  {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Updating...</> : "Update password"}
                </Button>
              </form>
            ) : (
              <form onSubmit={requestReset} className="space-y-4">
                <label className="block space-y-2 text-sm font-medium">
                  Email address
                  <Input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
                </label>
                <Button type="submit" disabled={isLoading} className="w-full">
                  {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending...</> : "Send reset link"}
                </Button>
              </form>
            )}
            <Link href={backHref} className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="mr-2 h-4 w-4" /> {backLabel}
            </Link>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
