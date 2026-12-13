/**
 * Sends anyone without the demo cookie to the welcome screen (see lib/demo-gate.ts).
 * The welcome screen and the club's public pages stay open.
 */
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_COOKIE, WELCOME_PATH, demoCredentials, demoGateOn, demoToken, isPublicPath, sameText } from "@/lib/demo-gate";

export async function proxy(request: NextRequest) {
  if (!demoGateOn()) return;
  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname)) return;

  const creds = demoCredentials();
  if (!creds) return new NextResponse("Demo gate is not configured.", { status: 503 });

  const cookie = request.cookies.get(DEMO_COOKIE)?.value ?? "";
  if (cookie && sameText(cookie, await demoToken(creds))) return;

  const url = new URL(WELCOME_PATH, request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  // Static files and pictures load without the cookie; everything else is gated.
  matcher: ["/((?!_next/|favicon.ico|icon.svg|hero/|brand/|club/).*)"],
};
