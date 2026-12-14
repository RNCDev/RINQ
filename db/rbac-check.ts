/**
 * Checks for roles and permissions (lib/rbac.ts, lib/roles-defaults.ts, lib/roles-admin.ts).
 * Runs against rinq_dev only. Each section cleans up what it creates.
 *   pnpm db:rbac:check
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

async function perms(key: string) {
  const rows = await sql<{ permission: string }[]>`
    select rp.permission from role_permission rp join role_type rt on rt.id = rp.role_type_id
    where rt.key = ${key} order by 1`;
  return rows.map((r) => r.permission).join(",");
}

async function schemaChecks() {
  const tables = await sql<{ t: string }[]>`select table_name t from information_schema.tables where table_name in ('role_permission', 'audit_event')`;
  ok("role_permission and audit_event exist", tables.length === 2, tables.map((x) => x.t).join(","));
  const cols = await sql<{ c: string }[]>`select table_name || '.' || column_name c from information_schema.columns
    where (table_name = 'role_type' and column_name in ('is_system', 'retired_at'))
       or (table_name = 'role_assignment' and column_name in ('created_by_person_id', 'ended_by_person_id'))`;
  ok("new role columns exist", cols.length === 4, cols.map((x) => x.c).join(","));
  if (tables.length < 2 || cols.length < 4) return;

  const [orgs] = await sql<{ n: number; admins: number }[]>`
    select (select count(*)::int from organization) n,
      (select count(*)::int from role_type where key = 'club_admin' and is_system) admins`;
  ok("a system Club admin role per organization", orgs.admins === orgs.n, JSON.stringify(orgs));
  const msgT = await sql<{ t: string }[]>`select table_name t from information_schema.tables where table_name in ('conversation', 'message', 'conversation_read')`;
  ok("messaging tables exist", msgT.length === 3, msgT.map((x) => x.t).join(","));
  ok("Club admin permissions", (await perms("club_admin")) === "accounts.export,accounts.view,audit.view,club.view,facility.manage,facility.view,forms.manage,medical.view,messages.announce,messages.inbox,messages.moderate,people.search,roles.manage,tickets.manage,tickets.sell", await perms("club_admin"));
  const formT = await sql<{ t: string }[]>`select table_name t from information_schema.tables where table_name in ('form_document', 'form_version', 'form_signature', 'medical_record', 'emergency_contact')`;
  ok("forms tables exist", formT.length === 5, formT.map((x) => x.t).join(","));
  const [others] = await sql<{ n: number }[]>`select count(*)::int n from role_permission rp join role_type r on r.id = rp.role_type_id
    where rp.permission in ('forms.manage', 'medical.view') and r.key <> 'club_admin'
      and not exists (select 1 from audit_event e where e.entity_id = r.id)`;
  ok("only Club admin gets forms and medical permissions by default", others.n === 0, String(others.n));
  const [hasCommissioner] = await sql<{ n: number }[]>`select count(*)::int n from role_type where key = 'commissioner'`;
  if (hasCommissioner.n) ok("commissioner permissions", (await perms("commissioner")) === "accounts.view,club.view,messages.announce,messages.inbox,messages.moderate,people.search", await perms("commissioner"));
  const [hasTm] = await sql<{ n: number }[]>`select count(*)::int n from role_type where key = 'team_manager'`;
  if (hasTm.n) ok("team manager permissions", (await perms("team_manager")) === "messages.announce,messages.moderate,team.manage", await perms("team_manager"));
  ok("player has no permissions", (await perms("player")) === "");
  const [adm] = await sql<{ n: number }[]>`
    select count(*)::int n from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.key = 'club_admin' and ra.scope_group_id is null and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)`;
  ok("someone holds Club admin", adm.n > 0, `got ${adm.n}`);

  // The migration's SQL default table and lib/roles-defaults.ts must agree.
  const { readdirSync, readFileSync } = await import("node:fs");
  const files = readdirSync("db/migrations").filter((f) => f.endsWith(".sql"));
  const sqlPairs = [...new Set(files.flatMap((file) => [...readFileSync(`db/migrations/${file}`, "utf8").matchAll(/\('([a-z_]+)', '([a-z]+\.[a-z]+)'\)/g)].map((m) => `${m[1]}:${m[2]}`)))].sort();
  const { DEFAULT_ROLE_PERMISSIONS } = await import("../lib/roles-defaults");
  const tsPairs = Object.entries(DEFAULT_ROLE_PERMISSIONS).flatMap(([k, ps]) => ps.map((p) => `${k}:${p}`)).sort();
  ok("migration defaults match lib/roles-defaults.ts", JSON.stringify(sqlPairs) === JSON.stringify(tsPairs), `${sqlPairs.length} vs ${tsPairs.length}`);
}

/** can(), groupsWhere(), groupsHeldOn() and ensureDefaultRoles() on throwaway rows. */
async function canChecks() {
  const { can, groupsWhere, groupsHeldOn } = await import("../lib/rbac");
  const { ensureDefaultRoles } = await import("../lib/roles-defaults");
  const [{ org }] = await sql<{ org: string }[]>`select id as org from organization order by created_at limit 1`;
  const tag = `rbac-check ${Date.now()}`;
  const made = { people: [] as string[], groups: [] as string[], roles: [] as string[] };
  const person = async () => {
    const [p] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name) values (${org}, 'Check', ${tag}) returning id`;
    made.people.push(p.id);
    return p.id;
  };
  const group = async (name: string, kind: string, parent: string | null = null) => {
    const [g] = await sql<{ id: string }[]>`insert into person_group (organization_id, name, kind, parent_group_id)
      values (${org}, ${`${tag} ${name}`}, ${kind}::group_kind, ${parent}) returning id`;
    made.groups.push(g.id);
    return g.id;
  };
  const role = async (name: string, permissions: string[]) => {
    const [r] = await sql<{ id: string }[]>`insert into role_type (organization_id, key, name) values (${org}, ${`${tag}-${name}`}, ${name}) returning id`;
    for (const k of permissions) await sql`insert into role_permission (organization_id, role_type_id, permission) values (${org}, ${r.id}, ${k})`;
    made.roles.push(r.id);
    return r.id;
  };
  const assign = (p: string, r: string, g: string | null, starts = "2020-01-01", ends: string | null = null) =>
    sql`insert into role_assignment (organization_id, person_id, role_type_id, scope_group_id, starts_on, ends_on)
      values (${org}, ${p}, ${r}, ${g}, ${starts}::date, ${ends}::date)`;
  const day = async (n: number) => (await sql<{ d: string }[]>`select to_char(current_date + ${n}::int, 'YYYY-MM-DD') d`)[0].d;

  try {
    const D = await group("Division", "program");
    const T = await group("Team", "team", D);
    const board = await group("Board", "committee");
    const teamRole = await role("Coach", ["team.manage"]);
    const clubRole = await role("Office", ["club.view"]);

    const a = await person();
    await assign(a, teamRole, D);
    ok("role on a division covers its team", await can(a, "team.manage", T));
    const gw = await groupsWhere(a, "team.manage");
    ok("groupsWhere includes division and team", gw !== "club" && gw.includes(D) && gw.includes(T), JSON.stringify(gw));
    ok("no permission it doesn't grant", !(await can(a, "club.view")));

    const b = await person();
    await assign(b, teamRole, T);
    ok("role on a team doesn't cover its division", !(await can(b, "team.manage", D)));
    ok("role on a team covers that team", await can(b, "team.manage", T));

    const c = await person();
    await assign(c, teamRole, null);
    ok("club-wide scopable role: groupsWhere is club", (await groupsWhere(c, "team.manage")) === "club");
    ok("club-wide scopable role covers any team", await can(c, "team.manage", T));
    ok("groupsHeldOn ignores club-wide", (await groupsHeldOn(c, "team.manage")).length === 0);
    ok("groupsHeldOn lists group-held", (await groupsHeldOn(a, "team.manage")).includes(T));

    const d = await person();
    await assign(d, clubRole, T);
    ok("club-wide-only permission held on a team grants nothing", !(await can(d, "club.view")));
    const e = await person();
    await assign(e, clubRole, board);
    ok("club-wide-only permission held on a committee counts", await can(e, "club.view"));
    const f = await person();
    await assign(f, clubRole, null);
    ok("club-wide-only permission held club-wide counts", await can(f, "club.view"));
    const announcer = await role("Board announcer", ["messages.announce"]);
    const bd = await person();
    await assign(bd, announcer, board);
    ok("scopable permission held on a club body counts club-wide", (await groupsWhere(bd, "messages.announce")) === "club" && (await can(bd, "messages.announce", T)));

    const g = await person();
    await assign(g, clubRole, null, "2020-01-01", await day(-1));
    ok("ended yesterday grants nothing", !(await can(g, "club.view")));
    const h = await person();
    await assign(h, clubRole, null, "2020-01-01", await day(0));
    ok("ending today still grants", await can(h, "club.view"));
    const i = await person();
    await assign(i, clubRole, null, await day(1));
    ok("starting tomorrow grants nothing", !(await can(i, "club.view")));

    const retired = await role("Old office", ["club.view"]);
    await sql`update role_type set retired_at = now() where id = ${retired}`;
    const j = await person();
    await assign(j, retired, null);
    ok("retired role grants nothing", !(await can(j, "club.view")));

    const unknown = await role("Odd", ["no.such.thing"]);
    const k = await person();
    await assign(k, unknown, null);
    ok("unknown permission key is ignored", (await groupsWhere(k, "club.view" as never)) !== "club");

    // A loop in the group tree must not hang the check.
    await sql`update person_group set parent_group_id = ${T} where id = ${D}`;
    const t0 = Date.now();
    const looped = await can(a, "team.manage", T);
    ok("a loop in the group tree doesn't hang", Date.now() - t0 < 2000 && looped);
    await sql`update person_group set parent_group_id = null where id = ${D}`;

    // ensureDefaultRoles is idempotent and never undoes an admin's edit.
    const countRp = async () => (await sql<{ n: number }[]>`select count(*)::int n from role_permission`)[0].n;
    await ensureDefaultRoles(org);
    const n1 = await countRp();
    await ensureDefaultRoles(org);
    ok("ensureDefaultRoles is idempotent", (await countRp()) === n1);
    const [comm] = await sql<{ id: string }[]>`select id from role_type where organization_id = ${org} and key in ('commissioner', 'board_member') order by key limit 1`;
    if (comm) {
      await sql`delete from role_permission where role_type_id = ${comm.id} and permission = 'accounts.view'`;
      await ensureDefaultRoles(org);
      const [back] = await sql<{ n: number }[]>`select count(*)::int n from role_permission where role_type_id = ${comm.id} and permission = 'accounts.view'`;
      ok("ensureDefaultRoles doesn't undo an edit", back.n === 0);
      await sql`insert into role_permission (organization_id, role_type_id, permission) values (${org}, ${comm.id}, 'accounts.view')`;
    }
    // A default role an admin emptied on screen (so it has a change-log entry) stays empty.
    const emptied = await role("Emptied", []);
    await sql`update role_type set key = 'team_manager_x' where id = ${emptied}`;
    const { DEFAULT_ROLE_PERMISSIONS } = await import("../lib/roles-defaults");
    DEFAULT_ROLE_PERMISSIONS.team_manager_x = ["team.manage"];
    const [ev] = await sql<{ id: string }[]>`insert into audit_event (organization_id, action, entity, entity_id) values (${org}, 'role.permissions', 'role', ${emptied}) returning id`;
    await ensureDefaultRoles(org);
    const [still] = await sql<{ n: number }[]>`select count(*)::int n from role_permission where role_type_id = ${emptied}`;
    ok("an emptied role isn't refilled", still.n === 0, `got ${still.n}`);
    await sql`delete from audit_event where id = ${ev.id}`;
    await ensureDefaultRoles(org);
    const [filled] = await sql<{ n: number }[]>`select count(*)::int n from role_permission where role_type_id = ${emptied}`;
    ok("an untouched empty default role is filled", filled.n === 1, `got ${filled.n}`);
    delete DEFAULT_ROLE_PERMISSIONS.team_manager_x;
  } finally {
    await sql`delete from role_assignment where person_id = any(${made.people})`;
    await sql`delete from role_permission where role_type_id = any(${made.roles})`;
    await sql`delete from role_type where id = any(${made.roles})`;
    await sql`update person_group set parent_group_id = null where id = any(${made.groups})`;
    await sql`delete from person_group where id = any(${made.groups})`;
    await sql`delete from person where id = any(${made.people})`;
  }
}

/** Every persona sees what they saw before roles existed (snapshot from db/rbac-snapshot.ts), and no tier-name checks remain. */
async function tabsChecks() {
  const { execFileSync } = await import("node:child_process");
  const { readFileSync, writeFileSync } = await import("node:fs");
  const file = process.env.RINQ_TABS_SNAPSHOT;
  if (file) {
    const before = readFileSync(file, "utf8");
    const now = `${file}.now`;
    execFileSync("npx", ["tsx", "db/rbac-snapshot.ts"], { env: { ...process.env, RINQ_TABS_SNAPSHOT: now }, stdio: "pipe" });
    const after = readFileSync(now, "utf8");
    ok("every persona sees the same tabs, teams and calendar", before === after, "diff the snapshot files");
    writeFileSync(now, "");
  } else console.log("SKIP tab snapshot (set RINQ_TABS_SNAPSHOT)");
  let hits = "";
  try {
    hits = execFileSync("grep", ["-rnE", "tier === |seesClub|'team_manager', 'team_owner'|hats\\(", "app", "lib"], { encoding: "utf8" });
  } catch { /* grep exits 1 when nothing matches */ }
  ok("no tier-name or role-key access checks left", hits === "", hits.trim());
}

/** lib/roles-admin.ts: permission re-check, guardrails, and one audit row per change. Restores what it touches. */
async function adminChecks() {
  const A = await import("../lib/roles-admin");
  const { can } = await import("../lib/rbac");
  const [{ org }] = await sql<{ org: string }[]>`select id as org from organization order by created_at limit 1`;
  const [admin] = await sql<{ id: string }[]>`
    select ra.person_id as id from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.key = 'club_admin' and rt.organization_id = ${org} and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)
    order by ra.person_id limit 1`;
  const [clubAdmin] = await sql<{ id: string }[]>`select id from role_type where organization_id = ${org} and key = 'club_admin'`;
  const tag = `Check ${Date.now()}`;
  const [stranger] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name) values (${org}, 'Check', ${tag}) returning id`;
  const started = (await sql<{ t: string }[]>`select now()::text t`)[0].t;
  const madeRoles: string[] = [];
  const ended: string[] = [];
  const events = async () => (await sql<{ action: string }[]>`select action from audit_event where at >= ${started}::timestamptz order by at, action`).map((e) => e.action);
  try {
    ok("non-admin can't create a role", (await A.createRole(stranger.id, { name: `${tag} denied`, permissions: [] })) === "denied");
    const [none] = await sql<{ n: number }[]>`select count(*)::int n from role_type where name = ${`${tag} denied`}`;
    ok("denied create writes nothing", none.n === 0 && (await events()).length === 0);

    const made = await A.createRole(admin.id, { name: `${tag} Snack bar lead`, description: "Runs the snack bar", category: "staff", permissions: ["club.view", "no.such"] });
    ok("admin creates a role", typeof made === "object", String(made));
    if (typeof made !== "object") return;
    madeRoles.push(made.id);
    const permsOf = async (id: string) => (await sql<{ p: string }[]>`select permission p from role_permission where role_type_id = ${id} order by 1`).map((r) => r.p).join(",");
    ok("unknown permission keys are dropped", (await permsOf(made.id)) === "club.view", await permsOf(made.id));
    ok("create writes one audit row", JSON.stringify(await events()) === JSON.stringify(["role.create"]), JSON.stringify(await events()));
    ok("same name is a duplicate", (await A.createRole(admin.id, { name: `${tag} snack bar LEAD`, permissions: [] })) === "duplicate");
    ok("blank name is invalid", (await A.createRole(admin.id, { name: "   ", permissions: [] })) === "invalid");

    ok("rename a role", (await A.updateRole(admin.id, made.id, { name: `${tag} Snack bar boss`, description: "", category: "staff" })) === "ok");
    const [upd] = await sql<{ before: { name: string }; after: { name: string } }[]>`select before, after from audit_event where action = 'role.update' and entity_id = ${made.id}`;
    ok("update logs before and after", upd?.before?.name === `${tag} Snack bar lead` && upd?.after?.name === `${tag} Snack bar boss`, JSON.stringify(upd));
    ok("set permissions", (await A.setRolePermissions(admin.id, made.id, ["club.view", "people.search"])) === "ok" && (await permsOf(made.id)) === "club.view,people.search");

    ok("Club admin keeps roles.manage", (await A.setRolePermissions(admin.id, clubAdmin.id, ["club.view"])) === "system");
    ok("Club admin can't be retired", (await A.retireRole(admin.id, clubAdmin.id)) === "system");

    const assigned = await A.assignRole(admin.id, { roleId: made.id, personId: stranger.id, groupId: null });
    ok("assign a role", assigned === "ok", String(assigned));
    ok("assignment grants the permission", await can(stranger.id, "club.view"));
    ok("same assignment twice is a duplicate", (await A.assignRole(admin.id, { roleId: made.id, personId: stranger.id, groupId: null })) === "duplicate");
    const [asg] = await sql<{ id: string; by: string }[]>`select id, created_by_person_id as by from role_assignment where person_id = ${stranger.id}`;
    ok("assignment records who made it", asg.by === admin.id);
    ok("end the assignment", (await A.endAssignment(admin.id, asg.id)) === "ok");
    ok("ended assignment grants nothing", !(await can(stranger.id, "club.view")));
    ok("ending twice is invalid", (await A.endAssignment(admin.id, asg.id)) === "invalid");

    const copy = await A.copyRole(admin.id, made.id);
    ok("copy a role", typeof copy === "object");
    if (typeof copy === "object") {
      madeRoles.push(copy.id);
      ok("copy keeps permissions", (await permsOf(copy.id)) === "club.view,people.search");
    }
    ok("retire a role", (await A.retireRole(admin.id, made.id)) === "ok");
    ok("retired role can't be assigned", (await A.assignRole(admin.id, { roleId: made.id, personId: stranger.id, groupId: null })) === "invalid");

    ok("malformed id is not found", (await A.updateRole(admin.id, "not-a-uuid", { name: "x" })) === "notfound" && (await A.endAssignment(admin.id, "not-a-uuid")) === "notfound");
    ok("unknown id is not found", (await A.retireRole(admin.id, "00000000-0000-0000-0000-000000000000")) === "notfound");
    ok("bad start date is invalid", (await A.assignRole(admin.id, { roleId: clubAdmin.id, personId: stranger.id, groupId: null, startsOn: "2026-02-31" })) === "invalid");

    // A club-wide-only role can't be given for one team: it would grant nothing.
    const [team] = await sql<{ id: string }[]>`select id from person_group where organization_id = ${org} and kind = 'team' order by id limit 1`;
    if (typeof copy === "object") ok("a club-wide-only role for one team is refused", (await A.assignRole(admin.id, { roleId: copy.id, personId: stranger.id, groupId: team.id })) === "scope");
    // A future-dated assignment is scheduled, shows as upcoming, and can be cancelled.
    const later = (await sql<{ d: string }[]>`select to_char(current_date + 30, 'YYYY-MM-DD') d`)[0].d;
    const sched = typeof copy === "object" ? copy.id : made.id;
    ok("future start is scheduled", (await A.assignRole(admin.id, { roleId: sched, personId: stranger.id, groupId: null, startsOn: later })) === "scheduled");
    const up = (await A.roleDetail(org, sched))!.holders.find((h) => h.personId === stranger.id)!;
    ok("scheduled holder is upcoming and endable", up.upcoming && !up.active && up.canEnd, JSON.stringify(up));
    ok("cancel a scheduled assignment", (await A.endAssignment(admin.id, up.id)) === "ok");
    const gone = (await A.roleDetail(org, sched))!.holders.find((h) => h.id === up.id)!;
    ok("cancelled one is neither upcoming nor endable, and ends before it starts", !gone.upcoming && !gone.canEnd && gone.endsOn! < gone.startsOn, JSON.stringify(gone));
    // A Club admin held on a team grants nothing, so it doesn't count as another admin.
    await sql`insert into role_assignment (organization_id, person_id, role_type_id, scope_group_id, starts_on) values (${org}, ${stranger.id}, ${clubAdmin.id}, ${team.id}, '2020-01-01')`;

    // The last Club admin can't be ended: end everyone else's first.
    const admins = await sql<{ id: string; person: string }[]>`
      select ra.id, ra.person_id as person from role_assignment ra where ra.role_type_id = ${clubAdmin.id} and ra.scope_group_id is null
        and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)`;
    for (const x of admins.filter((x) => x.person !== admin.id)) {
      if ((await A.endAssignment(admin.id, x.id)) === "ok") ended.push(x.id);
    }
    const mine = admins.filter((x) => x.person === admin.id);
    for (const x of mine.slice(1)) if ((await A.endAssignment(admin.id, x.id)) === "ok") ended.push(x.id);
    ok("the last Club admin can't be ended", (await A.endAssignment(admin.id, mine[0].id)) === "lastadmin");

    const acts = await events();
    ok("every change logged", ["role.create", "role.update", "role.permissions", "assignment.create", "assignment.end", "role.copy", "role.retire"].every((a) => acts.includes(a)), JSON.stringify(acts));

    const log = await A.changeLog(org, 50);
    ok("change log reads back with sentences", log.length >= acts.length && log.every((e) => e.text.length > 0), String(log.length));
    const detail = await A.roleDetail(org, made.id);
    ok("role detail lists its holder", detail !== null && detail.holders.some((h) => h.personId === stranger.id && !h.active));
    const list = await A.roleList(org);
    ok("role list has Club admin first in governance", list.some((r) => r.key === "club_admin" && r.isSystem));
  } finally {
    if (ended.length) await sql`update role_assignment set ends_on = null, ended_by_person_id = null where id = any(${ended})`;
    await sql`delete from audit_event where at >= ${started}::timestamptz`;
    await sql`delete from role_assignment where person_id = ${stranger.id} or role_type_id = any(${madeRoles})`;
    await sql`delete from role_permission where role_type_id = any(${madeRoles})`;
    await sql`delete from role_type where id = any(${madeRoles})`;
    await sql`delete from person where id = ${stranger.id}`;
  }
}

/** "Reset the demo" (loadDemo) puts roles back the way they were before anyone edited them on screen. */
async function resetChecks() {
  const A = await import("../lib/roles-admin");
  const { loadDemo } = await import("../lib/demo-data");
  const state = async () => JSON.stringify(await sql`
    select rt.key, rt.name, rt.tier, rt.description, rt.retired_at is null as live,
      array(select permission from role_permission rp where rp.role_type_id = rt.id order by 1) as perms,
      (select count(*)::int from role_assignment ra where ra.role_type_id = rt.id and (ra.ends_on is null or ra.ends_on >= current_date)) as active
    from role_type rt order by rt.organization_id, rt.key`);
  // Billing standing changes RINQ makes during the reset stay: they explain why a persona is paused. So does the
  // demo's rink closure (logged as the club admin who closed it).
  const events = async () => (await sql<{ n: number }[]>`select count(*)::int n from audit_event where not (actor_person_id is null and action like 'billing.%')
    and not (action = 'facility.closure' and after->>'reason' = 'the ice resurfacer is being repaired')`)[0].n;
  await loadDemo();
  const before = await state();
  ok("loadDemo clears the change log", (await events()) === 0);

  const [{ org }] = await sql<{ org: string }[]>`select id as org from organization order by created_at limit 1`;
  const [admin] = await sql<{ id: string }[]>`select ra.person_id id from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.key = 'club_admin' and rt.organization_id = ${org} and (ra.ends_on is null or ra.ends_on >= current_date) order by 1 limit 1`;
  const role = async (key: string) => (await sql<{ id: string }[]>`select id from role_type where organization_id = ${org} and key = ${key}`)[0]?.id;
  const [someone] = await sql<{ id: string }[]>`select id from person where organization_id = ${org} order by id limit 1`;

  const made = await A.createRole(admin.id, { name: "Reset check role", permissions: ["club.view"] });
  if (typeof made === "object") {
    await A.assignRole(admin.id, { roleId: made.id, personId: someone.id, groupId: null });
    await A.copyRole(admin.id, made.id);
  }
  const edit = (await role("commissioner")) ?? (await role("board_member"));
  if (edit) {
    await A.setRolePermissions(admin.id, edit, ["club.view"]);
    await A.updateRole(admin.id, edit, { name: "Renamed by check", description: "x", category: "other" });
  }
  const staff = (await role("club_staff")) ?? (await role("front_desk"));
  if (staff) await A.setRolePermissions(admin.id, staff, []);
  const owner = (await role("team_owner")) ?? (await role("program_head"));
  if (owner) await A.retireRole(admin.id, owner);
  const [imported] = await sql<{ id: string }[]>`select ra.id from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.organization_id = ${org} and rt.key <> 'club_admin' and ra.created_by_person_id is null and ra.ends_on is null order by ra.id limit 1`;
  if (imported) await A.endAssignment(admin.id, imported.id);
  ok("the edits changed something", (await state()) !== before);

  await loadDemo();
  const after = await state();
  ok("loadDemo puts roles back as they were", after === before, "diff the role state");
  ok("and clears the change log again", (await events()) === 0);
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  if (run("can")) await canChecks();
  if (run("tabs")) await tabsChecks();
  if (run("admin")) await adminChecks();
  if (run("reset")) await resetChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
