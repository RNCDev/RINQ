/**
 * The demo gate: one username and password (DEMO_USER, DEMO_PASSWORD) in front of the
 * whole site. Signing in on the front page (/) sets a cookie holding a hash of the credentials, so
 * changing the password signs everyone out. On in production, where it fails closed when
 * the credentials are missing; set RINQ_DEMO_GATE=1 to try it locally.
 *
 * No database or Node-only imports: proxy.ts uses this on every request.
 */
export const DEMO_COOKIE = "rinq_demo";
/** The hero: the club's public front page, with the demo sign-in. */
export const WELCOME_PATH = "/";
/** Where the demo starts once signed in: the member dashboard. */
export const DEMO_HOME = "/home";

/** The club's public pages (about, calendar, news, join, donate): open to anyone, like the welcome screen. */
const PUBLIC_PREFIXES = ["/about", "/calendar", "/news", "/join", "/donate"];
export const isPublicPath = (pathname: string) =>
  pathname === WELCOME_PATH || pathname === "/welcome" || PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export const demoGateOn = () => process.env.NODE_ENV === "production" || process.env.RINQ_DEMO_GATE === "1";

export function demoCredentials() {
  const user = process.env.DEMO_USER;
  const pass = process.env.DEMO_PASSWORD;
  return user && pass ? { user, pass } : null;
}

/** Compares without stopping at the first difference. */
export function sameText(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** The cookie value for the current credentials. */
export async function demoToken(creds: { user: string; pass: string }) {
  const bytes = new TextEncoder().encode(`rinq-demo\u0000${creds.user}\u0000${creds.pass}`);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Only same-site paths, never "//host" or a full URL. */
export function safeNext(next: unknown) {
  const s = typeof next === "string" ? next : "";
  const ok = s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") && s !== WELCOME_PATH && !s.startsWith("/welcome");
  return ok ? s : DEMO_HOME;
}
