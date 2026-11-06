import { NextResponse, type NextRequest } from "next/server";
import {
  getRoleDashboardRedirect,
  getSafePostAuthRedirectPath,
  verifyBackendSession,
} from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function redirectWithAuthCookies(url: URL, headers: Headers) {
  const response = NextResponse.redirect(url);
  headers.forEach((value, name) => response.headers.set(name, value));
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(request: NextRequest) {
  const responseHeaders = new Headers();
  const code = request.nextUrl.searchParams.get("code");
  const requestedPath = request.nextUrl.searchParams.get("next");
  const nextPath = getSafePostAuthRedirectPath(requestedPath, request.nextUrl.origin);

  if (code) {
    const supabase = await createSupabaseServerClient(responseHeaders);
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      const { data: sessionData } = await supabase.auth.getSession();
      if (userError || !userData.user || !sessionData.session) {
        console.error("Supabase authentication callback could not verify the session.");
        return redirectWithAuthCookies(
          new URL("/login?error=oauth", request.url),
          responseHeaders
        );
      }

      if (new URL(nextPath, request.nextUrl.origin).pathname === "/reset-password") {
        return redirectWithAuthCookies(new URL(nextPath, request.url), responseHeaders);
      }

      try {
        const account = await verifyBackendSession(sessionData.session.access_token);
        if (!account.profile || !account.applicationUser) {
          return redirectWithAuthCookies(
            new URL("/register?complete=1", request.url),
            responseHeaders
          );
        }

        if (account.applicationUser.status !== "ACTIVE") {
          return redirectWithAuthCookies(
            new URL("/login?error=inactive", request.url),
            responseHeaders
          );
        }

        const destination = getRoleDashboardRedirect(
          account.applicationUser.role,
          nextPath,
          request.nextUrl.origin
        );
        return redirectWithAuthCookies(new URL(destination, request.url), responseHeaders);
      } catch {
        console.error("Application account could not be loaded from the auth callback.");
        return redirectWithAuthCookies(
          new URL("/login?error=backend", request.url),
          responseHeaders
        );
      }
    }

    console.error("Supabase authentication callback failed.");
  }

  return redirectWithAuthCookies(
    new URL("/login?error=oauth", request.url),
    responseHeaders
  );
}
