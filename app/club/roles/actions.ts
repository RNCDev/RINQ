"use server";
import { redirect } from "next/navigation";
import { assignRole, copyRole, createRole, endAssignment, retireRole, setRolePermissions, updateRole } from "@/lib/roles-admin";
import { requirePerson } from "@/lib/session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const back = (id: string, q: Record<string, string>) => redirect(`/club/roles/${encodeURIComponent(id)}?${new URLSearchParams(q)}`);

/** Every action re-checks roles.manage inside lib/roles-admin.ts. */
export async function createRoleAction(f: FormData) {
  const me = await requirePerson();
  const r = await createRole(me.id, { name: str(f, "name"), description: str(f, "description"), category: str(f, "category"), permissions: f.getAll("permission").map(String) });
  if (typeof r === "object") redirect(`/club/roles/${r.id}?saved=created`);
  redirect(`/club/roles/new?${new URLSearchParams({ error: r, name: str(f, "name") })}`);
}

export async function saveRoleAction(f: FormData) {
  const me = await requirePerson();
  const id = str(f, "roleId");
  const u = await updateRole(me.id, id, { name: str(f, "name"), description: str(f, "description"), category: str(f, "category") });
  if (u !== "ok") back(id, { error: u });
  const p = await setRolePermissions(me.id, id, f.getAll("permission").map(String));
  back(id, p === "ok" ? { saved: "role" } : { error: p });
}

export async function copyRoleAction(f: FormData) {
  const me = await requirePerson();
  const r = await copyRole(me.id, str(f, "roleId"));
  if (typeof r === "object") redirect(`/club/roles/${r.id}?saved=copied`);
  back(str(f, "roleId"), { error: r });
}

export async function retireRoleAction(f: FormData) {
  const me = await requirePerson();
  const r = await retireRole(me.id, str(f, "roleId"));
  if (r === "ok") redirect("/club/roles?saved=retired");
  back(str(f, "roleId"), { error: r });
}

export async function assignRoleAction(f: FormData) {
  const me = await requirePerson();
  const id = str(f, "roleId");
  const scope = str(f, "groupId");
  const r = await assignRole(me.id, { roleId: id, personId: str(f, "personId"), groupId: scope === "club" ? null : scope, startsOn: str(f, "startsOn") || undefined });
  back(id, r === "ok" ? { saved: "assigned" } : r === "scheduled" ? { saved: "scheduled" } : { error: r });
}

export async function endAssignmentAction(f: FormData) {
  const me = await requirePerson();
  const r = await endAssignment(me.id, str(f, "assignmentId"));
  back(str(f, "roleId"), r === "ok" ? { saved: "ended" } : { error: r });
}
