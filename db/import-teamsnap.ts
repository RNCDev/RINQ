/**
 * Load a TeamSnap export into rinq_dev (local only).
 *
 *   pnpm db:import            reads data/private/teamsnap-roster.csv and teamsnap-members.csv
 *
 * The files hold real people's details, so they live in data/private/ (git-ignored)
 * and this script never prints names. It is deliberately not comprehensive: anything
 * duplicated or doubtful is skipped and counted, not guessed at.
 *
 * Wipes rinq_dev first, like db:seed.
 */
import { readFileSync } from "node:fs";
import { createClubBase, resetDatabase } from "./base";
import { generateSampleSchedule } from "./sample-schedule";
import { db, sqlClient } from "./client";
import * as s from "./schema";
import { ensureDefaultRoles } from "../lib/roles-defaults";
import { ensureForms } from "../lib/forms";

const DIR = "data/private";
const TODAY = new Date("2026-12-12");
const YOUTH_SEASON = /'26\s*-\s*'27/;

// ── CSV ────────────────────────────────────────────────────────────────────
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

// ── Normalising ───────────────────────────────────────────────────────────
const clean = (x: string) => x.replace(/\s+/g, " ").trim();
const cleanLast = (x: string) => clean(x).replace(/\s*(#\S+|\(G\))$/i, "");
const isCaps = (x: string) => x === x.toUpperCase() && /[A-Z]/.test(x);
const title = (x: string) => x.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
const nameKey = (f: string, l: string) => `${clean(f).toLowerCase()}|${cleanLast(l).toLowerCase()}`;
const emails = (x: string) => x.split(";").map((e) => e.trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
const phone = (x: string) => {
  const d = (x.split(";")[0] ?? "").replace(/\(.*?\)\s*$/, "").replace(/\D/g, "");
  const n = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  return n.length === 10 ? `+1${n}` : null;
};
const dob = (x: string) => {
  const m = x.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1]}-${m[2]}` : null;
};
const ageOn = (iso: string) => {
  const b = new Date(`${iso}T12:00:00Z`);
  let a = TODAY.getUTCFullYear() - b.getUTCFullYear();
  if (TODAY < new Date(Date.UTC(TODAY.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()))) a--;
  return a;
};
const divisionName = (d: string) => clean(d.replace(/^\d+\s*/, ""));
const isYouth = (division: string) => /^\d/.test(division.trim()) || /youth/i.test(division);
const position = (x: string) => {
  const v = x.toLowerCase();
  if (/^(g|goalie|goaltender)$/.test(v)) return "G";
  if (/^(d|defense)$/.test(v)) return "D";
  if (/^(f|forward|center|wing|rw|lw|c)$/.test(v)) return "F";
  return null;
};
const jersey = (x: string) => {
  const v = x.replace(/^#/, "").trim();
  return /^\d{1,2}$/.test(v) ? v : null;
};

// Same person, different spelling: "Tom"/"Thomas" with the same email and last name.
const NICKNAMES = [
  ["michael", "mike"], ["thomas", "tom", "tommy"], ["james", "jim", "jimmy"], ["joseph", "joe", "joey"],
  ["richard", "rich", "richie", "rick"], ["david", "dave"], ["william", "bill", "billy"], ["robert", "rob", "bob", "bobby"],
  ["stephen", "steven", "steve"], ["christopher", "chris"], ["matthew", "matt"], ["gregory", "greg"],
  ["patrick", "pat"], ["timothy", "tim"], ["andrew", "andy", "drew"], ["daniel", "dan", "danny"],
  ["edward", "ed"], ["kenneth", "ken"], ["gordon", "gordie"], ["jason", "jay"], ["anthony", "tony"],
];
const firstGroup = (f: string) => {
  const v = f.toLowerCase().replace(/[^a-z ]/g, "").split(" ").pop() ?? "";
  return NICKNAMES.find((g) => g.includes(v))?.[0] ?? v;
};
const alias = new Map<string, string>();
const canon = (key: string) => alias.get(key) ?? key;

// ── Model built in memory, then written ───────────────────────────────────
type P = {
  key: string; first: string; last: string; dob: string | null; dobs: Set<string>;
  emails: string[]; phone: string | null; minor: boolean; guardianOnly: boolean;
  guardians: Set<string>; youthPlayer: boolean; seniorPlayer: boolean;
};
const people = new Map<string, P>();
const skipped = new Map<string, number>();
const skip = (why: string) => skipped.set(why, (skipped.get(why) ?? 0) + 1);

function upsert(key: string, first: string, last: string): P {
  let p = people.get(key);
  if (!p) {
    p = { key, first, last, dob: null, dobs: new Set(), emails: [], phone: null, minor: false, guardianOnly: true,
      guardians: new Set(), youthPlayer: false, seniorPlayer: false };
    people.set(key, p);
  }
  // Prefer a spelling that isn't ALL CAPS.
  if (isCaps(p.first) && !isCaps(first)) { p.first = first; p.last = last; }
  return p;
}
const addEmail = (p: P, e: string | undefined) => { if (e && !p.emails.includes(e)) p.emails.push(e); };

async function main() {
  const roster = parseCsv(readFileSync(`${DIR}/teamsnap-roster.csv`, "utf8"));
  const members = parseCsv(readFileSync(`${DIR}/teamsnap-members.csv`, "utf8"));

  // Pass 0: find spelling variants of the same person and point them at one key.
  const buckets = new Map<string, Map<string, number>>();
  for (const r of roster) {
    const first = clean(r["First"]), last = cleanLast(r["Last"]), e = emails(r["Email"])[0];
    if (!e || !first || !last || /^guest/i.test(first)) continue;
    const b = buckets.get(`${e}|${last.toLowerCase()}`) ?? new Map<string, number>();
    const k = nameKey(first, last);
    b.set(k, (b.get(k) ?? 0) + 1);
    buckets.set(`${e}|${last.toLowerCase()}`, b);
  }
  for (const b of buckets.values()) {
    const byFirst = new Map<string, string[]>();
    for (const k of b.keys()) {
      const g = firstGroup(k.split("|")[0]);
      byFirst.set(g, [...(byFirst.get(g) ?? []), k]);
    }
    for (const ks of byFirst.values()) {
      if (ks.length < 2) continue;
      const main = ks.sort((a, c) => b.get(c)! - b.get(a)!)[0];
      for (const k of ks) if (k !== main && !alias.has(k)) { alias.set(k, main); skip("spelling variant merged"); }
    }
  }

  // Pass 1: roster rows → people and team memberships.
  type Row = { key: string; division: string; team: string; teamId: string; player: boolean; jersey: string | null; position: string | null; raw: Record<string, string> };
  const rows: Row[] = [];
  for (const r of roster) {
    const first = clean(r["First"]), last = cleanLast(r["Last"]);
    if (/^guest/i.test(first)) { skip("guest placeholder"); continue; }
    if (!first || !last) { skip("missing name"); continue; }
    if (emails(r["Email"]).some((e) => e.endsWith("@teamsnap.com"))) { skip("vendor account"); continue; }
    const key = canon(nameKey(first, last));
    const p = upsert(key, isCaps(first) ? title(first) : first, isCaps(last) ? title(last) : last);
    const player = r["Player / Non-Player"] === "Player";
    const d = dob(r["Birthdate"]);
    if (d) p.dobs.add(d);
    const youth = isYouth(r["Division"]);
    if (player && youth) p.youthPlayer = true;
    if (player && !youth) p.seniorPlayer = true;
    p.guardianOnly = false;
    rows.push({ key, division: r["Division"], team: clean(r["Team"]), teamId: r["Team ID"], player, jersey: jersey(r["Jersey Number"]), position: position(r["Position"]), raw: r });
  }

  // Decide who is doubtful, and who is a minor.
  const bad = new Set<string>();
  for (const p of people.values()) {
    if (p.dobs.size > 1) { bad.add(p.key); skip("conflicting birthdates"); continue; }
    p.dob = [...p.dobs][0] ?? null;
    const age = p.dob ? ageOn(p.dob) : null;
    if (age !== null && (age > 100 || age < 4)) { bad.add(p.key); skip("impossible age"); continue; }
    if (age !== null && p.youthPlayer && age >= 19) { bad.add(p.key); skip("adult on a youth roster"); continue; }
    if (age !== null && p.seniorPlayer && age < 15) { bad.add(p.key); skip("child on a senior roster"); continue; }
    p.minor = age !== null ? age < 18 : p.youthPlayer && !p.seniorPlayer;
  }

  // Contacts: adults use their own first email and phone.
  const adultByEmail = new Map<string, string>();
  for (const row of rows) {
    const p = people.get(row.key)!;
    if (bad.has(p.key) || p.minor) continue;
    const e = emails(row.raw["Email"])[0];
    addEmail(p, e);
    p.phone ??= phone(row.raw["Phone Number"]);
    if (e && !adultByEmail.has(e)) adultByEmail.set(e, p.key);
  }

  // Minors: guardians from contact columns, or adults whose email is on the minor's row.
  for (const row of rows) {
    const kid = people.get(row.key)!;
    if (bad.has(kid.key) || !kid.minor) continue;
    for (const n of [1, 2]) {
      const name = clean(row.raw[`Contact ${n} Name`]);
      if (!name || /emergenc/i.test(name)) continue;
      const cEmail = emails(row.raw[`Contact ${n} Email`])[0];
      const cPhone = phone(row.raw[`Contact ${n} Phone`]);
      const parts = name.split(" ");
      if (firstGroup(parts[0]) === firstGroup(kid.first)) {
        // The teen's own contact details.
        addEmail(kid, cEmail);
        kid.phone ??= cPhone;
        continue;
      }
      const gFirst = parts[0], gLast = parts.slice(1).join(" ") || kid.last;
      const gKey = (cEmail && adultByEmail.get(cEmail)) || canon(nameKey(gFirst, gLast));
      if (bad.has(gKey)) continue;
      const g = upsert(gKey, isCaps(gFirst) ? title(gFirst) : gFirst, isCaps(gLast) ? title(gLast) : gLast);
      if (g.minor) continue;
      addEmail(g, cEmail);
      g.phone ??= cPhone;
      if (cEmail && !adultByEmail.has(cEmail)) adultByEmail.set(cEmail, gKey);
      kid.guardians.add(gKey);
    }
    for (const e of emails(row.raw["Email"])) {
      const gKey = adultByEmail.get(e);
      if (gKey && gKey !== kid.key && !bad.has(gKey) && !people.get(gKey)!.minor) kid.guardians.add(gKey);
    }
  }

  // ── Write ────────────────────────────────────────────────────────────────
  const dbName = await resetDatabase();
  const { o, hockey, season } = await createClubBase();

  const personId = new Map<string, string>();
  const keep = [...people.values()].filter((p) => !bad.has(p.key));
  for (const p of keep) {
    const [row] = await db.insert(s.person).values({
      ...o, firstName: p.first, lastName: p.last, dateOfBirth: p.dob,
      lifecycleStage: p.guardianOnly ? "engaged" : "member",
    }).returning({ id: s.person.id });
    personId.set(p.key, row.id);
    const contacts = [
      ...p.emails.map((value, i) => ({ ...o, personId: row.id, kind: "email" as const, value, isPrimary: i === 0 })),
      ...(p.phone ? [{ ...o, personId: row.id, kind: "phone" as const, value: p.phone, isPrimary: true }] : []),
    ];
    if (contacts.length) await db.insert(s.contactPoint).values(contacts);
  }

  // Guardianship and households (union of each minor with their guardians).
  const parent = new Map<string, string>();
  const find = (k: string): string => { const p = parent.get(k) ?? k; if (p === k) return k; const r = find(p); parent.set(k, r); return r; };
  const union = (a: string, b: string) => parent.set(find(a), find(b));
  let guardianships = 0;
  for (const kid of keep.filter((p) => p.minor)) {
    for (const g of kid.guardians) {
      await db.insert(s.guardianship).values({ ...o, guardianPersonId: personId.get(g)!, minorPersonId: personId.get(kid.key)! }).onConflictDoNothing();
      guardianships++;
      union(kid.key, g);
    }
  }
  const families = new Map<string, string[]>();
  for (const p of keep) if (p.minor && p.guardians.size) {
    for (const k of [p.key, ...p.guardians]) {
      const root = find(k);
      const list = families.get(root) ?? [];
      if (!list.includes(k)) list.push(k);
      families.set(root, list);
    }
  }
  for (const keys of families.values()) {
    const adults = keys.filter((k) => !people.get(k)!.minor);
    const lastNames = adults.map((k) => people.get(k)!.last);
    const name = `${lastNames.sort((a, b) => lastNames.filter((x) => x === b).length - lastNames.filter((x) => x === a).length)[0]} household`;
    const [hh] = await db.insert(s.household).values({ ...o, name, primaryPersonId: personId.get(adults[0]) }).returning();
    await db.insert(s.householdMember).values(keys.map((k) => ({
      ...o, householdId: hh.id, personId: personId.get(k)!,
      relationship: people.get(k)!.minor ? "dependent" as const : "adult" as const,
      canCharge: !people.get(k)!.minor,
    })));
    await db.insert(s.billingAccount).values({ ...o, householdId: hh.id, name: `${name.replace(/ household$/, "")} house account`, policy: "credit" });
  }

  // Groups: programs → divisions → teams.
  const groupId = new Map<string, string>();
  const group = async (name: string, v: Omit<typeof s.personGroup.$inferInsert, "organizationId" | "name">) => {
    if (groupId.has(name)) return groupId.get(name)!;
    const [g] = await db.insert(s.personGroup).values({ ...o, name, ...v }).returning();
    groupId.set(name, g.id);
    return g.id;
  };
  const youth = await group("Youth Hockey", { kind: "program", sportId: hockey.id, seasonId: season.id });
  const senior = await group("Senior Hockey", { kind: "program", sportId: hockey.id });
  const teamOf = new Map<string, string>(); // team name → group id
  for (const row of rows) {
    if (!row.team || teamOf.has(row.team)) continue;
    const isY = isYouth(row.division);
    const parentId = isY ? await group(divisionName(row.division), { kind: "level", parentGroupId: youth, sportId: hockey.id, seasonId: season.id }) : senior;
    const kind = /clinic|mixed skate/i.test(row.team) ? "program" as const : "team" as const;
    const id = await group(row.team, { kind, parentGroupId: parentId, sportId: hockey.id, seasonId: isY && YOUTH_SEASON.test(row.team) ? season.id : null });
    teamOf.set(row.team, id);
    if (row.teamId) await db.insert(s.externalRef).values({ ...o, source: "teamsnap", externalId: row.teamId, entityTable: "person_group", entityId: id }).onConflictDoNothing();
  }

  let memberships = 0;
  for (const row of rows) {
    if (!row.team || !row.player || bad.has(row.key)) continue;
    const res = await db.insert(s.groupMember).values({
      ...o, groupId: teamOf.get(row.team)!, personId: personId.get(row.key)!, source: "roster",
      jerseyNumber: row.jersey, position: row.position,
    }).onConflictDoNothing().returning({ id: s.groupMember.id });
    memberships += res.length;
  }

  // Roles.
  const roleTypes = await db.insert(s.roleType).values([
    { ...o, key: "league_owner", name: "League owner", tier: "governance" },
    { ...o, key: "commissioner", name: "Commissioner", tier: "governance" },
    { ...o, key: "club_staff", name: "Club staff", tier: "staff" },
    { ...o, key: "team_owner", name: "Team owner", tier: "volunteer" },
    { ...o, key: "team_manager", name: "Team manager", tier: "volunteer" },
    { ...o, key: "player", name: "Player", tier: "participant" },
    { ...o, key: "non_player", name: "Non-player", tier: "participant" },
  ]).returning();
  const role = Object.fromEntries(roleTypes.map((r) => [r.key, r.id]));
  const assigned = new Set<string>();
  const assign = async (key: string, roleKey: string, scope: string | null) => {
    const pid = personId.get(key);
    const tag = `${key}|${roleKey}|${scope}`;
    if (!pid || assigned.has(tag)) return;
    assigned.add(tag);
    await db.insert(s.roleAssignment).values({ ...o, personId: pid, roleTypeId: role[roleKey], scopeGroupId: scope, startsOn: "2026-09-01" });
  };
  for (const row of rows) {
    if (bad.has(row.key) || !row.team) continue;
    await assign(row.key, row.player ? "player" : "non_player", teamOf.get(row.team)!);
  }
  for (const p of keep) if (p.emails.some((e) => e.endsWith("@wissskating.com"))) await assign(p.key, "club_staff", null);

  let rolesSkipped = 0;
  for (const m of members) {
    const key = canon(nameKey(m["First Name"], m["Last Name"]));
    if (!personId.has(key)) continue;
    const roles = m["Roles"].split(",").map((r) => r.trim());
    if (roles.includes("League Owner")) await assign(key, "league_owner", null);
    if (roles.includes("Commissioner")) await assign(key, "commissioner", null);
    const teams = [...m["Teams"].matchAll(/(?:^|, )(.*?) \([^()]*\)(?=, |$)/g)].map((x) => clean(x[1])).filter((t) => teamOf.has(t));
    for (const [label, roleKey] of [["Team Owner", "team_owner"], ["Manager", "team_manager"]] as const) {
      if (!roles.includes(label)) continue;
      // Only where the team is clear: one team, a team named for them, or one where they're a non-player.
      const last = people.get(key)!.last.toLowerCase();
      const nonPlayerTeams = rows.filter((r) => r.key === key && !r.player).map((r) => r.team);
      const clear = teams.length === 1 ? teams
        : teams.filter((t) => t.toLowerCase().includes(`(${last}`) || nonPlayerTeams.includes(t));
      if (!clear.length) { rolesSkipped++; continue; }
      for (const t of clear) await assign(key, roleKey, teamOf.get(t)!);
    }
  }
  // Permissions for the default roles, and a Club admin (lib/roles-defaults.ts).
  await ensureDefaultRoles(o.organizationId);
  await ensureForms(o.organizationId);

  const [{ n: hh }] = await sqlClient<{ n: number }[]>`select count(*)::int as n from household`;
  console.log(`Imported into ${dbName}:`);
  console.log(`  people        ${keep.length} (${keep.filter((p) => p.minor).length} minors, ${keep.filter((p) => p.guardianOnly).length} guardians not on a roster)`);
  console.log(`  households    ${hh}, guardianships ${guardianships}`);
  console.log(`  groups        ${groupId.size}, roster spots ${memberships}, role assignments ${assigned.size}`);
  console.log(`  skipped rows/people:`);
  for (const [why, n] of skipped) console.log(`    ${why.padEnd(26)} ${n}`);
  console.log(`    ${"unclear manager/owner role".padEnd(26)} ${rolesSkipped}`);

  // TeamSnap has no ice times: lay down a sample plan so the schedule pages have something to show.
  const plan = await generateSampleSchedule();
  console.log(`  SAMPLE ice plan (generated, not from TeamSnap): ${plan.allocations} weekly blocks, ${plan.sessions} dated sessions`);
}

main().then(() => sqlClient.end()).catch(async (e) => {
  console.error(e);
  await sqlClient.end();
  process.exit(1);
});
