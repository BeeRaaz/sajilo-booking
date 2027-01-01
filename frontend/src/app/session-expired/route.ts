import { NextResponse } from "next/server";

import { LOGIN_PATH } from "@/lib/auth/constants";
import { clearTokens } from "@/lib/auth/session";

// Never cache: this must run every time to clear cookies.
export const dynamic = "force-dynamic";

/** Forget a dead session, then show the login page. */
export async function GET(request: Request) {
  await clearTokens();
  return NextResponse.redirect(new URL(LOGIN_PATH, request.url));
}
