import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "./server";

const PROTECTED_PREFIXES = ["/dashboard", "/rooms", "/finance", "/reports", "/settings", "/reservations"];

function isProtected(path: string) {
  return PROTECTED_PREFIXES.some((prefix) => path.startsWith(prefix));
}

/** The platform owner console has its own login screen, so it needs its own redirect. */
function isAdminArea(path: string) {
  return path === "/admin" || path.startsWith("/admin/");
}

function redirectToAdminLogin(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = "/admin/login";
  url.search = "";
  return NextResponse.redirect(url);
}

function redirectToLogin(request: NextRequest, path: string) {
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", path);
  return NextResponse.redirect(url);
}

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const needsAdmin = isAdminArea(path) && path !== "/admin/login";

  if (!isSupabaseConfigured()) {
    return NextResponse.next({ request });
  }

  // Without a session cookie there is nothing to refresh, so skip the auth
  // round-trip entirely. Only the token refresh below touches the network —
  // no table queries run in middleware.
  const hasSessionCookie = request.cookies
    .getAll()
    .some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"));

  if (!hasSessionCookie) {
    if (needsAdmin) return redirectToAdminLogin(request);
    return isProtected(path) ? redirectToLogin(request, path) : NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims verifies the JWT locally when the project uses asymmetric signing
  // keys and falls back to the Auth server otherwise, refreshing the session
  // (and cookies) when the access token has expired.
  const { data, error } = await supabase.auth.getClaims();
  const isSignedIn = !error && Boolean(data?.claims?.sub);

  if (!isSignedIn && needsAdmin) {
    return redirectToAdminLogin(request);
  }

  if (!isSignedIn && isProtected(path)) {
    return redirectToLogin(request, path);
  }

  return response;
}
