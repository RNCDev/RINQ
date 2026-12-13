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
