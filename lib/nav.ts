/** Which member tabs a person sees. Everyone: Home, Calendar, Register, Account. Teams if they run a team; Club for staff and the board. */
import { hats, managedTeams } from "./queries";

export type Tab = "home" | "schedule" | "register" | "account" | "teams" | "club";

export const TAB_LABEL: Record<Tab, string> = { home: "Home", schedule: "Calendar", register: "Register", account: "Account", teams: "Teams", club: "Club" };
// The Calendar tab keeps /schedule: /calendar is the club's public calendar.
export const TAB_HREF: Record<Tab, string> = { home: "/home", schedule: "/schedule", register: "/register", account: "/account", teams: "/teams", club: "/club" };

export const seesClub = (h: { tier: string | null }[]) => h.some((x) => x.tier === "governance" || x.tier === "staff");

export async function tabsFor(personId: string): Promise<Tab[]> {
  const [h, managed] = await Promise.all([hats(personId), managedTeams(personId)]);
  return ["home", "schedule", "register", "account", ...(managed.length ? ["teams" as const] : []), ...(seesClub(h) ? ["club" as const] : [])];
}

export type TryThis = { title: string; text: string; href: string; cta: string };
/** One suggestion per persona for board members exploring on their own; first match wins. */
export function tryThis(who: { staff: boolean; hasKids: boolean; manages: boolean }): TryThis {
  if (who.staff) return { title: "Open Club and look someone up", text: "Search the whole club, see every division, and find the gaps staff need to close.", href: "/club", cta: "Open Club" };
  if (who.hasKids) return { title: "Sign a kid up on Register", text: "Pick a program, register one of your kids, then find the fee on your house account.", href: "/register", cta: "Open Register" };
  if (who.manages) return { title: "Check your roster on Teams", text: "See who's on your team, which minors have no guardian on file, and your next ice.", href: "/teams", cta: "Open Teams" };
  return { title: "See your week on Calendar", text: "Every session you're on, with sign-ups for shared ice.", href: "/schedule", cta: "Open Calendar" };
}
