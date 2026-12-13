/**
 * Sends anyone without the demo cookie to the front page, where the demo sign-in is (see lib/demo-gate.ts).
 * The front page and the club's public pages stay open.
 */
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_COOKIE, WELCOME_PATH, demoCredentials, demoGateOn, demoToken, isPublicPath, sameText } from "@/lib/demo-gate";

/** Photos in public/club. The folder shares its name with the /club pages, which stay gated. */
const CLUB_PHOTO = /^\/club\/[^/]+\.(?:jpe?g|png|webp|svg)$/i;

export async function proxy(request: NextRequest) {
  if (!demoGateOn()) return;
  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname) || CLUB_PHOTO.test(pathname)) return;

  const creds = demoCredentials();
  if (!creds) return new NextResponse("Demo gate is not configured.", { status: 503 });

  const cookie = request.cookies.get(DEMO_COOKIE)?.value ?? "";
  if (cookie && sameText(cookie, await demoToken(creds))) return;

  const url = new URL(WELCOME_PATH, request.url);
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  // Static files and pictures load without the cookie; everything else is gated.
  matcher: ["/((?!_next/|favicon.ico|icon.svg|hero/|brand/).*)"],
};
