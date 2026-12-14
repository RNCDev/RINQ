/**
 * Changing roles and who holds them, for board admins (Club › Roles).
 * Every change re-checks roles.manage on the server, applies the guardrails
 * (Club admin keeps roles.manage, can't be retired, and its last holder can't be ended),
 * and writes one audit_event with the before and after.
 */
import type postgres from "postgres";
import { sqlClient as sql } from "@/db/client";
import { can } from "./rbac";
import { PERMISSIONS, isPermissionKey, permissionLabel } from "./permissions";
import { CLUB_ADMIN_KEY, CLUB_BODY_KINDS } from "./roles-defaults";

const BODIES = [...CLUB_BODY_KINDS] as string[];

export type Code = "ok" | "scheduled" | "denied" | "notfound" | "invalid" | "duplicate" | "system" | "lastadmin" | "scope";
type Tx = postgres.TransactionSql<Record<string, never>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (x: unknown): x is string => typeof x === "string" && UUID.test(x);
const clean = (x: unknown, max: number) => (typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, max) : "");
const keyOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const ACTIVE = sql`ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)`;

/** The actor's organization, if they may manage roles. */
async function adminOrg(actorId: string): Promise<string | null> {
  if (!isId(actorId) || !(await can(actorId, "roles.manage"))) return null;
  const [p] = await sql<{ org: string }[]>`select organization_id as org from person where id = ${actorId}`;
  return p?.org ?? null;
}

async function log(tx: Tx, org: string, actor: string, action: string, entity: string, entityId: string, before: unknown, after: unknown) {
  await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
    values (${org}, ${actor}, ${action}, ${entity}, ${entityId},
      ${before === null ? null : JSON.stringify(before)}::jsonb, ${after === null ? null : JSON.stringify(after)}::jsonb)`;
}

type RoleRow = { id: string; key: string; name: string; description: string | null; category: string | null; isSystem: boolean; retired: boolean };
async function roleIn(tx: Tx, org: string, roleId: string) {
  if (!isId(roleId)) return null;
  const [r] = await tx<RoleRow[]>`select id, key, name, description, tier as category, is_system as "isSystem", retired_at is not null as retired
    from role_type where id = ${roleId} and organization_id = ${org} for update`;
  return r ?? null;
}
const permsOf = async (tx: Tx, roleId: string) =>
  (await tx<{ p: string }[]>`select permission p from role_permission where role_type_id = ${roleId} order by 1`).map((r) => r.p);

export type RoleInput = { name: string; description?: string; category?: string; permissions?: string[] };

export async function createRole(actorId: string, input: RoleInput): Promise<{ id: string } | Code> {
  const org = await adminOrg(actorId);
  if (!org) return "denied";
  const name = clean(input.name, 60);
  const key = keyOf(name);
  if (!name || !key) return "invalid";
  const permissions = [...new Set((input.permissions ?? []).filter(isPermissionKey))].sort();
  return sql.begin(async (tx) => {
    const [dupe] = await tx`select 1 from role_type where organization_id = ${org} and (key = ${key} or lower(name) = lower(${name}))`;
    if (dupe) return "duplicate" as const;
    const [r] = await tx<{ id: string }[]>`insert into role_type (organization_id, key, name, tier, description)
      values (${org}, ${key}, ${name}, ${clean(input.category, 40) || null}, ${clean(input.description, 300) || null}) returning id`;
    for (const p of permissions) await tx`insert into role_permission (organization_id, role_type_id, permission) values (${org}, ${r.id}, ${p})`;
    await log(tx, org, actorId, "role.create", "role", r.id, null, { name, category: clean(input.category, 40) || null, permissions });
    return { id: r.id };
  });
}

export async function updateRole(actorId: string, roleId: string, input: RoleInput): Promise<Code> {
  const org = await adminOrg(actorId);
  if (!org) return "denied";
  const name = clean(input.name, 60);
  if (!isId(roleId)) return "notfound";
  if (!name) return "invalid";
  return sql.begin(async (tx) => {
    const r = await roleIn(tx, org, roleId);
    if (!r) return "notfound" as const;
    const [dupe] = await tx`select 1 from role_type where organization_id = ${org} and id <> ${roleId} and lower(name) = lower(${name})`;
    if (dupe) return "duplicate" as const;
    const after = { name, description: clean(input.description, 300) || null, category: clean(input.category, 40) || null };
    const before = { name: r.name, description: r.description, category: r.category };
    if (JSON.stringify(before) === JSON.stringify(after)) return "ok" as const;
    await tx`update role_type set name = ${after.name}, description = ${after.description}, tier = ${after.category} where id = ${roleId}`;
    await log(tx, org, actorId, "role.update", "role", roleId, before, after);
    return "ok" as const;
  });
}

export async function setRolePermissions(actorId: string, roleId: string, permissions: string[]): Promise<Code> {
  const org = await adminOrg(actorId);
  if (!org) return "denied";
  if (!isId(roleId)) return "notfound";
  const want = [...new Set(permissions.filter(isPermissionKey))].sort();
  return sql.begin(async (tx) => {
    const r = await roleIn(tx, org, roleId);
    if (!r) return "notfound" as const;
    if (r.isSystem && !want.includes("roles.manage")) return "system" as const;
    const have = await permsOf(tx, roleId);
    if (JSON.stringify(have) === JSON.stringify(want)) return "ok" as const;
    await tx`delete from role_permission where role_type_id = ${roleId} and not (permission = any(${want}::text[]))`;
    for (const p of want.filter((p) => !have.includes(p))) {
      await tx`insert into role_permission (organization_id, role_type_id, permission) values (${org}, ${roleId}, ${p})`;
    }
    await log(tx, org, actorId, "role.permissions", "role", roleId, { name: r.name, permissions: have }, { name: r.name, permissions: want });
    return "ok" as const;
  });
}

export async function retireRole(actorId: string, roleId: string): Promise<Code> {
  const org = await adminOrg(actorId);
  if (!org) return "denied";
  if (!isId(roleId)) return "notfound";
  return sql.begin(async (tx) => {
    const r = await roleIn(tx, org, roleId);
    if (!r) return "notfound" as const;
    if (r.isSystem) return "system" as const;
    if (r.retired) return "invalid" as const;
    await tx`update role_type set retired_at = now() where id = ${roleId}`;
    await log(tx, org, actorId, "role.retire", "role", roleId, { name: r.name }, { name: r.name, retired: true });
    return "ok" as const;
  });
}

export async function copyRole(actorId: string, roleId: string): Promise<{ id: string } | Code> {
  const org = await adminOrg(actorId);
  if (!org) return "denied";
  if (!isId(roleId)) return "notfound";
  return sql.begin(async (tx) => {
    const r = await roleIn(tx, org, roleId);
    if (!r) return "notfound" as const;
    const permissions = await permsOf(tx, roleId);
    let name = `Copy of ${r.name}`.slice(0, 60);
    for (let n = 2; (await tx`select 1 from role_type where organization_id = ${org} and (key = ${keyOf(name)} or lower(name) = lower(${name}))`).length; n++) {
      name = `Copy ${n} of ${r.name}`.slice(0, 60);
    }
    const [c] = await tx<{ id: string }[]>`insert into role_type (organization_id, key, name, tier, description)
      values (${org}, ${keyOf(name)}, ${name}, ${r.category}, ${r.description}) returning id`;
    for (const p of permissions) await tx`insert into role_permission (organization_id, role_type_id, permission) values (${org}, ${c.id}, ${p})`;
    await log(tx, org, actorId, "role.copy", "role", c.id, { name: r.name }, { name, permissions });
    return { id: c.id };
  });
}

export type AssignInput = { roleId: string; personId: string; groupId: string | null; startsOn?: string };

export async function assignRole(actorId: string, input: AssignInput): Promise<Code> {
  const org = await adminOrg(actorId);
  if (!org) return "denied";
  if (!isId(input.roleId) || !isId(input.personId) || (input.groupId !== null && !isId(input.groupId))) return "notfound";
  const starts = input.startsOn ?? null;
  if (starts !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(starts) || Number.isNaN(Date.parse(`${starts}T00:00:00Z`))
    || new Date(`${starts}T00:00:00Z`).toISOString().slice(0, 10) !== starts)) return "invalid";
  return sql.begin(async (tx) => {
    const r = await roleIn(tx, org, input.roleId);
    if (!r) return "notfound" as const;
    if (r.retired) return "invalid" as const;
    const [p] = await tx<{ name: string }[]>`select first_name || ' ' || last_name as name from person where id = ${input.personId} and organization_id = ${org}`;
    if (!p) return "notfound" as const;
    let scope: string | null = null;
    if (input.groupId) {
      const [g] = await tx<{ name: string; kind: string }[]>`select name, kind::text as kind from person_group where id = ${input.groupId} and organization_id = ${org}`;
      if (!g) return "notfound" as const;
      scope = g.name;
      // A role whose permissions all count only club-wide would grant nothing on a team or division.
      const perms = await permsOf(tx, input.roleId);
      const scopable = perms.some((k) => PERMISSIONS.find((p) => p.key === k)?.scopable);
      if (perms.length && !scopable && !BODIES.includes(g.kind)) return "scope" as const;
    }
    const [dupe] = await tx`select 1 from role_assignment ra where ra.person_id = ${input.personId} and ra.role_type_id = ${input.roleId}
      and ra.scope_group_id is not distinct from ${input.groupId}::uuid and (ra.ends_on is null or ra.ends_on >= current_date)`;
    if (dupe) return "duplicate" as const;
    const [a] = await tx<{ id: string; starts: string; later: boolean }[]>`insert into role_assignment (organization_id, person_id, role_type_id, scope_group_id, starts_on, created_by_person_id)
      values (${org}, ${input.personId}, ${input.roleId}, ${input.groupId}, coalesce(${starts}::date, current_date), ${actorId})
      returning id, to_char(starts_on, 'YYYY-MM-DD') as starts, starts_on > current_date as later`;
    await log(tx, org, actorId, "assignment.create", "role_assignment", a.id, null, { role: r.name, person: p.name, scope, startsOn: a.starts });
    return a.later ? "scheduled" as const : "ok" as const;
  });
}

export async function endAssignment(actorId: string, assignmentId: string): Promise<Code> {
  const org = await adminOrg(actorId);
  if (!org) return "denied";
  if (!isId(assignmentId)) return "notfound";
  return sql.begin(async (tx) => {
    // Lock every live Club admin assignment first, so two admins can't end each other at once.
    await tx`select ra.id from role_assignment ra join role_type rt on rt.id = ra.role_type_id
      where rt.organization_id = ${org} and rt.key = ${CLUB_ADMIN_KEY} order by ra.id for update of ra`;
    const [a] = await tx<{ id: string; role: string; key: string; person: string; scope: string | null; live: boolean }[]>`
      select ra.id, rt.name as role, rt.key, p.first_name || ' ' || p.last_name as person, g.name as scope,
        (ra.ends_on is null or ra.ends_on >= current_date) as live
      from role_assignment ra join role_type rt on rt.id = ra.role_type_id join person p on p.id = ra.person_id
      left join person_group g on g.id = ra.scope_group_id
      where ra.id = ${assignmentId} and ra.organization_id = ${org}`;
    if (!a) return "notfound" as const;
    if (!a.live) return "invalid" as const;
    if (a.key === CLUB_ADMIN_KEY) {
      // Only Club admin assignments that actually grant count: club-wide, or on a club body (not on a team).
      const [{ n }] = await tx<{ n: number }[]>`select count(*)::int n from role_assignment ra join role_type rt on rt.id = ra.role_type_id
        left join person_group g on g.id = ra.scope_group_id
        where rt.organization_id = ${org} and rt.key = ${CLUB_ADMIN_KEY} and ra.id <> ${assignmentId} and ${ACTIVE}
          and (ra.scope_group_id is null or g.kind::text = any(${BODIES}))`;
      if (n === 0) return "lastadmin" as const;
    }
    await tx`update role_assignment set ends_on = current_date - 1, ended_by_person_id = ${actorId} where id = ${assignmentId}`;
    await log(tx, org, actorId, "assignment.end", "role_assignment", assignmentId, { role: a.role, person: a.person, scope: a.scope }, { ended: true });
    return "ok" as const;
  });
}

// Reads for the screens.

export type RoleSummary = { id: string; key: string; name: string; description: string | null; category: string | null; isSystem: boolean; retired: boolean; people: number; permissions: string[] };
export async function roleList(orgId: string) {
  return sql<RoleSummary[]>`
    select rt.id, rt.key, rt.name, rt.description, rt.tier as category, rt.is_system as "isSystem", rt.retired_at is not null as retired,
      (select count(distinct ra.person_id)::int from role_assignment ra where ra.role_type_id = rt.id and ${ACTIVE}) as people,
      array(select rp.permission from role_permission rp where rp.role_type_id = rt.id order by 1) as permissions
    from role_type rt where rt.organization_id = ${orgId}
    order by rt.retired_at is not null, case rt.tier when 'governance' then 0 when 'staff' then 1 when 'volunteer' then 2 when 'participant' then 3 else 4 end,
      rt.tier nulls last, rt.is_system desc, rt.name`;
}

/** active: grants now. upcoming: scheduled to start later. canEnd: not ended yet (ending an upcoming one cancels it). */
export type Holder = { id: string; personId: string; name: string; scope: string | null; startsOn: string; endsOn: string | null; active: boolean; upcoming: boolean; canEnd: boolean };
export async function roleDetail(orgId: string, roleId: string) {
  if (!isId(roleId)) return null;
  const [role] = await sql<RoleSummary[]>`
    select rt.id, rt.key, rt.name, rt.description, rt.tier as category, rt.is_system as "isSystem", rt.retired_at is not null as retired,
      0 as people, array(select rp.permission from role_permission rp where rp.role_type_id = rt.id order by 1) as permissions
    from role_type rt where rt.id = ${roleId} and rt.organization_id = ${orgId}`;
  if (!role) return null;
  const holders = await sql<Holder[]>`
    select ra.id, p.id as "personId", p.first_name || ' ' || p.last_name as name, g.name as scope,
      to_char(ra.starts_on, 'YYYY-MM-DD') as "startsOn", to_char(ra.ends_on, 'YYYY-MM-DD') as "endsOn", (${ACTIVE}) as active,
      (ra.starts_on > current_date and (ra.ends_on is null or ra.ends_on >= ra.starts_on)) as upcoming,
      (ra.ends_on is null or (ra.ends_on >= current_date and ra.ends_on >= ra.starts_on)) as "canEnd"
    from role_assignment ra join person p on p.id = ra.person_id left join person_group g on g.id = ra.scope_group_id
    where ra.role_type_id = ${roleId}
    order by (${ACTIVE}) desc, p.last_name, p.first_name, g.name nulls first`;
  const changes = await changeLog(orgId, 20, roleId);
  return { role: { ...role, people: new Set(holders.filter((h) => h.active).map((h) => h.personId)).size }, holders, changes };
}

/** Groups a role can be limited to, for the Assign form. */
export async function scopeGroups(orgId: string) {
  return sql<{ id: string; name: string; kind: string }[]>`
    select id, name, kind::text as kind from person_group where organization_id = ${orgId}
    order by case kind when 'committee' then 0 when 'staff_department' then 1 when 'program' then 2 when 'team' then 3 else 4 end, name`;
}

type Ev = { id: string; action: string; at: string; actor: string | null; entityId: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null };
export type Change = { id: string; at: string; actor: string; text: string };

const q = (x: unknown) => `“${String(x ?? "")}”`;
const labels = (xs: unknown) => (Array.isArray(xs) ? xs.map((x) => permissionLabel(String(x))) : []);
export function describe(e: Pick<Ev, "action" | "before" | "after">): string {
  const b = e.before ?? {}, a = e.after ?? {};
  switch (e.action) {
    case "role.create": return `created the role ${q(a.name)}${labels(a.permissions).length ? `: ${labels(a.permissions).join(", ")}` : ", with no permissions"}`;
    case "role.update": return b.name !== a.name ? `renamed ${q(b.name)} to ${q(a.name)}` : `edited the description or category of ${q(a.name)}`;
    case "role.permissions": {
      const was = labels(b.permissions), now = labels(a.permissions);
      const added = now.filter((x) => !was.includes(x)), removed = was.filter((x) => !now.includes(x));
      return `changed what ${q(a.name)} may do: ${[added.length ? `added ${added.join(", ")}` : "", removed.length ? `removed ${removed.join(", ")}` : ""].filter(Boolean).join("; ")}`;
    }
    case "role.retire": return `retired the role ${q(b.name)}`;
    case "role.copy": return `copied ${q(b.name)} to ${q(a.name)}`;
    case "assignment.create": return `gave ${q(a.role)} to ${a.person} (${a.scope ?? "whole club"}) from ${a.startsOn}`;
    case "assignment.end": return `ended ${b.person}'s ${q(b.role)} (${b.scope ?? "whole club"})`;
    case "message.pin": case "message.unpin": case "message.remove": {
      const verb = { "message.pin": "pinned", "message.unpin": "unpinned", "message.remove": "removed" }[e.action];
      const body = String(b.body ?? "");
      return `${verb} a message in ${q(b.where ?? "a chat")}${body ? `: ${q(body.length > 60 ? `${body.slice(0, 60)}…` : body)}` : ""}`;
    }
    case "forms.publish": return `published version ${a.version} of ${q(a.title)} ${a.resign ? "and asked everyone to sign again" : "as a correction"}`;
    case "medical.view": return `looked at ${a.name ?? "someone"}'s medical details`;
    case "medical.share": return `${a.share ? "shared" : "stopped sharing"} ${a.name ?? b.name ?? "someone"}'s medical details with coaches`;
    case "tickets.void": return `voided ticket ${a.code} for ${q(a.title)} on ${a.day}`;
    case "tickets.series": return `changed ${a.name}: ${a.changes}`;
    case "tickets.override": return `changed tickets for ${q(a.title)} on ${a.day}: ${a.changes}`;
    case "billing.standing": return `${a.account}: ${a.label}`;
    case "facility.layout": return `moved ${a.rooms} ${a.rooms === 1 ? "room" : "rooms"} on the floor plan`;
    case "facility.closure": return `${a.space} closed ${a.when}: ${a.reason}`;
    case "facility.closure_end": return a.calledOff ? `${a.space} closure called off` : `${a.space} reopened`;
    case "facility.work_order": return `Work order #${a.number} ${a.what}`;
    case "facility.reading": return `${a.equipment}: ${a.label} ${a.value} ${a.unit}`;
    case "facility.locker": return `${a.room} given to ${a.label} for ${a.session}`;
    case "accounting.export": return `exported ${a.file} for ${a.range} for QuickBooks`;
    case "accounting.mapping": return `mapped ${a.label} to ${q(a.account)}`;
    case "attendance.take": return `took attendance for ${q(a.title)} on ${a.day} (${a.present} present, ${a.absent} absent, ${a.excused} excused)`;
    default: return e.action;
  }
}

/** Newest first. With roleId, only changes to that role and its assignments. */
export async function changeLog(orgId: string, limit = 100, roleId?: string): Promise<Change[]> {
  const rows = await sql<Ev[]>`
    select e.id, e.action, to_char(e.at at time zone o.timezone, 'Mon FMDD, YYYY FMHH12:MI am') as at,
      p.first_name || ' ' || p.last_name as actor, e.entity_id as "entityId", e.before, e.after
    from audit_event e join organization o on o.id = e.organization_id left join person p on p.id = e.actor_person_id
    where e.organization_id = ${orgId}
      and (${roleId ?? null}::uuid is null or e.entity_id = ${roleId ?? null}::uuid
        or e.entity_id in (select id from role_assignment where role_type_id = ${roleId ?? null}::uuid))
    order by e.at desc limit ${limit}`;
  return rows.map((e) => ({ id: e.id, at: e.at, actor: e.actor ?? (e.action.startsWith("billing.") || e.action.startsWith("facility.") ? "RINQ" : "Someone"), text: describe(e) }));
}

/** A person's name, if they're in the organization (for the Assign form's picked person). */
export async function personInOrg(orgId: string, personId: string | undefined) {
  if (!isId(personId)) return null;
  const [p] = await sql<{ id: string; name: string }[]>`select id, first_name || ' ' || last_name as name from person where id = ${personId} and organization_id = ${orgId}`;
  return p ?? null;
}
