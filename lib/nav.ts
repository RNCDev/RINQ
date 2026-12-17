/** Which member tabs a person sees. Everyone: Home, Calendar, Messages, Register, Account. Teams with "Run a team"; Front desk with "Sell tickets"; Facility with "See the facility"; Club with "See the Club tab". */
import { managedTeams } from "./queries";
import type { PermissionKey } from "./permissions";
import { holdingsOf } from "./rbac";

export type Tab = "home" | "schedule" | "messages" | "register" | "account" | "teams" | "desk" | "facility" | "club";

export const TAB_LABEL: Record<Tab, string> = { home: "Home", schedule: "Calendar", messages: "Messages", register: "Register", account: "Account", teams: "Teams", desk: "Front desk", facility: "Facility", club: "Club" };
// The Calendar tab keeps /schedule: /calendar is the club's public calendar.
export const TAB_HREF: Record<Tab, string> = { home: "/home", schedule: "/schedule", messages: "/messages", register: "/register", account: "/account", teams: "/teams", desk: "/desk", facility: "/facility", club: "/club" };

/** Runs on every page (the top bar), so it asks for all four permissions in one query, and looks up teams only for people who may run one. */
export async function tabsFor(personId: string): Promise<Tab[]> {
  const held = await holdingsOf(personId, ["club.view", "tickets.sell", "facility.view", "team.manage"]);
  const clubWide = (p: PermissionKey) => held.get(p)!.includes(null);
  const [club, desk, facility] = [clubWide("club.view"), clubWide("tickets.sell"), clubWide("facility.view")];
  const managed = held.get("team.manage")!.length ? await managedTeams(personId) : [];
  return ["home", "schedule", "messages", "register", "account", ...(managed.length ? ["teams" as const] : []), ...(desk ? ["desk" as const] : []),
    ...(facility ? ["facility" as const] : []), ...(club ? ["club" as const] : [])];
}

export type TryThis = { title: string; text: string; href: string; cta: string };
/** One suggestion per persona for board members exploring on their own; first match wins. */
export function tryThis(who: { admin: boolean; staff: boolean; hasKids: boolean; manages: boolean }): TryThis {
  if (who.admin) return { title: "Open Club › Roles and change who can do what", text: "Make a role, tick what it may do, give it to someone, then see it in the change log.", href: "/club/roles", cta: "Open Roles" };
  if (who.staff) return { title: "Open Club and look someone up", text: "Search the whole club, see every division, and find the gaps staff need to close.", href: "/club", cta: "Open Club" };
  if (who.hasKids) return { title: "Sign a kid up on Register", text: "Pick a program, register one of your kids, then find the fee on your house account.", href: "/register", cta: "Open Register" };
  if (who.manages) return { title: "Check your roster on Teams", text: "See who's on your team, which minors have no guardian on file, and your next ice.", href: "/teams", cta: "Open Teams" };
  return { title: "See your week on Calendar", text: "Every session you're on, with sign-ups for shared ice.", href: "/schedule", cta: "Open Calendar" };
}
