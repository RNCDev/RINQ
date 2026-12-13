import { redirect } from "next/navigation";
import { can } from "@/lib/rbac";
import { requirePerson } from "@/lib/session";

/** The signed-in person, if they may manage roles; everyone else goes back to Home. */
export async function requireRoleAdmin() {
  const me = await requirePerson();
  if (!(await can(me.id, "roles.manage"))) redirect("/home");
  return me;
}

/** Sentences for the result codes of lib/roles-admin.ts. */
export const ERRORS: Record<string, string> = {
  denied: "You can't manage roles.",
  notfound: "That role, person or group isn't here any more.",
  invalid: "That didn't work: check the name and the date, and that the role isn't retired.",
  duplicate: "That already exists: a role with this name, or this person already holds the role there.",
  system: "Club admin is built in: it always keeps “Manage roles” and can't be retired.",
  scope: "This role only does things for the whole club, so giving it for one team or division would do nothing. Choose “The whole club”, or a committee or staff department.",
  lastadmin: "That's the last Club admin. Give the role to someone else first, so someone can still manage roles.",
};
