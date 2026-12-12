/**
 * Site-wide demo gate: one username and password (HTTP Basic) in front of everything.
 * On in production; there it fails closed when DEMO_USER or DEMO_PASSWORD is missing.
 * Set RINQ_DEMO_GATE=1 to try it locally.
 */
import { NextResponse, type NextRequest } from "next/server";

const challenge = () =>
  new NextResponse("Sign in to see the RINQ demo.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="RINQ demo", charset="UTF-8"' },
  });

/** Compares without stopping at the first difference. */
function same(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export function proxy(request: NextRequest) {
  if (process.env.NODE_ENV !== "production" && process.env.RINQ_DEMO_GATE !== "1") return;

  const user = process.env.DEMO_USER;
  const pass = process.env.DEMO_PASSWORD;
  if (!user || !pass) return new NextResponse("Demo gate is not configured.", { status: 503 });

  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Basic ")) return challenge();
  let decoded = "";
  try {
    decoded = atob(header.slice(6));
  } catch {
    return challenge();
  }
  const i = decoded.indexOf(":");
  if (i < 0) return challenge();
  const userOk = same(decoded.slice(0, i), user);
  const passOk = same(decoded.slice(i + 1), pass);
  return userOk && passOk ? undefined : challenge();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
