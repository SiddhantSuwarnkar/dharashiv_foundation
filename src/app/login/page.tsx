"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { useAppContext } from "@/context/AppContext";
import {
  getAuthErrorMessage,
  getRoleDashboardRedirect,
  verifyBackendSession,
} from "@/lib/supabase/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const { setAuthenticatedUser } = useAppContext();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const errorCode = new URLSearchParams(window.location.search).get("error");
    const message =
      errorCode === "oauth"
        ? "Google sign-in could not be completed. Please try again."
        : errorCode === "inactive"
          ? "Your application account is not active. Contact an administrator for assistance."
          : errorCode === "backend"
            ? "Your application account could not be loaded. Please try again."
            : null;
    if (message) {
      window.setTimeout(
        () => setError(message),
        0
      );
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const { data, error: signInError } = await getSupabaseBrowserClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) throw signInError;
      if (!data.session) {
        throw new Error("No active session was returned. Verify your email address and try again.");
      }

      const verifiedUser = await verifyBackendSession(data.session.access_token);
      setAuthenticatedUser(verifiedUser);

      if (
        verifiedUser.applicationUser &&
        verifiedUser.applicationUser.status !== "ACTIVE"
      ) {
        throw new Error(
          `Your application account is ${verifiedUser.applicationUser.status.toLowerCase()}. Contact an administrator for assistance.`
        );
      }

      const redirectUrl = new URLSearchParams(window.location.search).get("redirect");
      const applicationUser = verifiedUser.applicationUser;
      const destination =
        applicationUser && !verifiedUser.profileCompletionRequired
          ? getRoleDashboardRedirect(
              applicationUser.role,
              redirectUrl,
              window.location.origin
            )
          : "/register?complete=1";
      router.replace(destination);
    } catch (authError) {
      setError(getAuthErrorMessage(authError));
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const callbackUrl = new URL("/auth/callback?next=/member", window.location.origin);
      const { error: oauthError } = await getSupabaseBrowserClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callbackUrl.toString() },
      });

      if (oauthError) throw oauthError;
    } catch (authError) {
      setError(getAuthErrorMessage(authError));
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <Link href="/" className="flex items-center space-x-2">
            <img src="/logo.png" alt="Dharashiv Foundation Logo" className="h-14 w-14 object-contain rounded-full shadow-sm" />
          </Link>
        </div>
        <h2 className="mt-6 text-center text-3xl font-bold tracking-tight text-foreground">
          Sign in to your account
        </h2>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          Or <Link href="/register" className="font-medium text-primary hover:text-primary/80 transition-colors">join the community</Link>
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <Card className="shadow-lg border border-border/50">
          <CardHeader className="space-y-1 bg-white border-b pb-6 rounded-t-xl">
            <CardTitle className="text-xl">
              Member Login
            </CardTitle>
            <CardDescription>
              Enter your credentials to access your unified dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-6 bg-white rounded-b-xl">
            <form onSubmit={handleLogin} className="space-y-4">
              {error && (
                <div className="p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-md">
                  {error}
                </div>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium leading-none text-foreground">
                  Email Address
                </label>
                <Input 
                  type="email" 
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required 
                  className="bg-white border-gray-300 focus-visible:ring-primary"
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium leading-none text-foreground">
                    Password
                  </label>
                  <Link href="/reset-password" className="text-xs font-medium text-primary hover:text-primary/80 transition-colors">
                    Forgot password?
                  </Link>
                </div>
                <Input 
                  type="password" 
                  placeholder="••••••••" 
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required 
                  className="bg-white border-gray-300 focus-visible:ring-primary"
                />
              </div>
              <Button type="submit" disabled={isLoading} className="w-full bg-primary text-primary-foreground hover:bg-primary/90 transition-all">
                {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Signing in...</> : "Sign In"}
              </Button>
            </form>

            <div className="mt-8">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="bg-white px-2 text-muted-foreground">Or continue with</span>
                </div>
              </div>

              <div className="mt-6">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isLoading}
                  onClick={handleGoogleLogin}
                  className="w-full bg-white hover:bg-primary/5"
                >
                  <span aria-hidden="true" className="mr-2 font-bold text-blue-600">G</span>
                  Continue with Google
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
        
        <div className="mt-6 text-center">
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center transition-colors">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
