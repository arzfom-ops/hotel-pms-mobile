import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Skip static assets, Next internals, images and the machine-to-machine
  // channel-manager API so middleware only runs on real page navigations.
  matcher: [
    "/((?!_next/|favicon.ico|icon.svg|api/v1/cm/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|txt|woff|woff2|ttf)$).*)",
  ],
};
