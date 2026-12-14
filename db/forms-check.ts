/**
 * Checks for waivers and medical forms (lib/forms.ts): who is asked, who signs for whom,
 * season status, versions, who sees medical details and what gets logged, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:forms:check [rules] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

async function rulesChecks() {
  const F = await import("../lib/forms");
  const [{ org }] = await sql<{ org: string }[]>`select id as org from organization order by created_at limit 1`;
  await F.ensureForms(org);
  const tag = `forms-check ${Date.now()}`;
  const made = { people: [] as string[], groups: [] as string[], roles: [] as string[] };
  const started = (await sql<{ t: string }[]>`select now()::text t`)[0].t;
  const versionsBefore = (await sql<{ id: string }[]>`select v.id from form_version v join form_document d on d.id = v.document_id where d.organization_id = ${org}`).map((r) => r.id);
  const person = async (first: string, dob: string | null = null) => {
    const [p] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name, date_of_birth) values (${org}, ${first}, ${tag}, ${dob}::date) returning id`;
    made.people.push(p.id);
    return p.id;
  };
  const group = async (name: string, kind: string, parent: string | null = null) => {
    const [g] = await sql<{ id: string }[]>`insert into person_group (organization_id, name, kind, parent_group_id) values (${org}, ${`${tag} ${name}`}, ${kind}::group_kind, ${parent}) returning id`;
    made.groups.push(g.id);
    return g.id;
  };
  const role = async (name: string, permissions: string[]) => {
    const [r] = await sql<{ id: string }[]>`insert into role_type (organization_id, key, name) values (${org}, ${`${tag}-${name}`}, ${name}) returning id`;
    for (const k of permissions) await sql`insert into role_permission (organization_id, role_type_id, permission) values (${org}, ${r.id}, ${k})`;
    made.roles.push(r.id);
    return r.id;
  };
  const assign = (p: string, r: string, g: string | null) =>
    sql`insert into role_assignment (organization_id, person_id, role_type_id, scope_group_id, starts_on) values (${org}, ${p}, ${r}, ${g}, '2020-01-01')`;
  const guard = (g: string, k: string, o: { sign?: boolean; medical?: boolean; ended?: boolean } = {}) =>
    sql`insert into guardianship (organization_id, guardian_person_id, minor_person_id, can_sign_waivers, can_view_medical, ended_at)
      values (${org}, ${g}, ${k}, ${o.sign ?? true}, ${o.medical ?? true}, ${o.ended ? sql`now()` : null})`;
  const views = async (actor: string) => (await sql<{ n: number }[]>`select count(*)::int n from audit_event where actor_person_id = ${actor} and action = 'medical.view'`)[0].n;
  const statusOf = async (viewer: string, subject: string) => (await F.myForms(viewer)).people.find((p) => p.id === subject)?.status;
  const details = { allergies: "Peanuts", conditions: "", medications: "", doctorName: "", doctorPhone: "", contacts: [{ name: "Aunt Test", relationship: "Aunt", phone: "215-555-0100" }] };

  try {
    const D = await group("Division", "program");
    const T = await group("Team", "team", D);
    const kid = await person("Kid", "2015-05-05");
    const teen = await person("Teen", "2010-05-05");
    const adult = await person("Adult", "1980-01-01");
    const loner = await person("Loner", "1980-01-01");
    const nodob = await person("NoDobKid");
    const g = await person("Guardian", "1980-01-01");
    const gEnded = await person("GuardianEnded", "1980-01-01");
    const gNoSign = await person("GuardianNoSign", "1980-01-01");
    const gNoMed = await person("GuardianNoMed", "1980-01-01");
    const outsider = await person("Outsider", "1980-01-01");
    const coach = await person("Coach", "1980-01-01");
    const divCoach = await person("DivCoach", "1980-01-01");
    const clubCoach = await person("ClubCoach", "1980-01-01");
    const nurse = await person("Nurse", "1980-01-01");
    const admin = await person("FormsAdmin", "1980-01-01");
    for (const p of [kid, teen, adult, nodob]) await sql`insert into group_member (organization_id, group_id, person_id) values (${org}, ${T}, ${p})`;
    await guard(g, kid); await guard(g, nodob);
    await guard(gEnded, kid, { ended: true });
    await guard(gNoSign, kid, { sign: false });
    await guard(gNoMed, kid, { medical: false });
    await guard(g, teen);
    const mgr = await role("Mgr", ["team.manage"]);
    await assign(coach, mgr, T);
    await assign(divCoach, mgr, D);
    await assign(clubCoach, mgr, null);
    await assign(nurse, await role("Nurse", ["medical.view"]), null);
    await assign(admin, await role("Forms", ["forms.manage"]), null);

    // Who is asked, and who counts as a minor.
    const mine = await F.myForms(adult);
    ok("an adult sees their own forms", mine.people.length === 1 && mine.people[0].id === adult && mine.people[0].canSign);
    ok("a rostered adult is asked", mine.people[0].asked === true);
    ok("an unrostered adult isn't asked", (await F.myForms(loner)).people[0].asked === false);
    const gForms = await F.myForms(g);
    ok("a guardian sees each minor they guard", [kid, nodob, teen].every((k) => gForms.people.some((p) => p.id === k)));
    ok("a player with no birth date but a guardian is a minor", gForms.people.find((p) => p.id === nodob)?.minor === true);
    ok("a minor starts owing the waiver", gForms.people.find((p) => p.id === kid)?.status === "waiver");

    // Who signs.
    ok("a guardian signs the waiver", (await F.sign(g, kid, "waiver", { signedName: "Guardian Test" })) === "ok");
    ok("then owes the code of conduct", (await statusOf(g, kid)) === "conduct");
    ok("code of conduct", (await F.sign(g, kid, "conduct", { signedName: "Guardian Test" })) === "ok");
    ok("then owes the medical review", (await statusOf(g, kid)) === "medical");
    ok("medical can't be signed without the form", (await F.sign(g, kid, "medical", { signedName: "Guardian Test" })) === "invalid");
    ok("saving medical signs it", (await F.saveMedical(g, kid, details)) === "ok");
    ok("then done", (await statusOf(g, kid)) === "done");
    ok("photo needs a choice", (await F.sign(g, kid, "photo", { signedName: "Guardian Test" })) === "invalid");
    ok("photo with a choice", (await F.sign(g, kid, "photo", { signedName: "Guardian Test", choice: false })) === "ok");
    ok("photo doesn't change status", (await statusOf(g, kid)) === "done");
    ok("ended guardian can't sign", (await F.sign(gEnded, kid, "waiver", { signedName: "X" })) === "notfound");
    ok("guardian without can-sign can't sign", (await F.sign(gNoSign, kid, "waiver", { signedName: "X" })) === "notfound");
    ok("guardian without can-see-medical can't save medical", (await F.saveMedical(gNoMed, kid, details)) === "notfound");
    ok("guardian without can-see-medical can't read it", (await F.medicalFor(gNoMed, kid)) === null);
    ok("a teen can't sign for themselves", (await F.sign(teen, teen, "waiver", { signedName: "Teen" })) === "notfound");
    ok("a teen sees their own status", (await F.myForms(teen)).people[0]?.canSign === false);
    ok("outsider can't sign", (await F.sign(outsider, kid, "waiver", { signedName: "X" })) === "notfound");
    ok("outsider can't read medical", (await F.medicalFor(outsider, kid)) === null);
    ok("outsider can't read the document", (await F.readDocument(outsider, kid, "waiver")) === null);
    ok("empty name refused", (await F.sign(adult, adult, "waiver", { signedName: "  " })) === "invalid");
    ok("over-long name refused", (await F.sign(adult, adult, "waiver", { signedName: "x".repeat(101) })) === "invalid");
    ok("malformed id", (await F.sign(adult, "not-a-uuid", "waiver", { signedName: "A" })) === "notfound");
    ok("unknown kind", (await F.sign(adult, adult, "__proto__" as never, { signedName: "A" })) === "notfound" && (await F.readDocument(adult, adult, "constructor" as never)) === null);
    const doc = await F.readDocument(g, kid, "waiver");
    ok("the document shows the sample line", Boolean(doc?.body.includes("Sample text, not the club's waiver. Counsel writes the real one.")));

    // Who sees medical details.
    const cView = await F.medicalFor(coach, kid);
    ok("the team's coach sees contacts", cView?.contacts.length === 1);
    ok("but not unshared details", cView?.hidden === true && cView.details === null);
    ok("and no view is logged for a hidden record", (await views(coach)) === 0);
    ok("only an editor may change sharing", (await F.setShare(coach, kid, true)) === "notfound");
    ok("guardian shares with coaches", (await F.setShare(g, kid, true)) === "ok");
    const shared = await F.medicalFor(coach, kid);
    ok("coach sees shared details", shared?.details?.allergies === "Peanuts");
    ok("and the look is logged", (await views(coach)) === 1);
    ok("a division coach counts as the player's coach", (await F.medicalFor(divCoach, kid))?.details?.allergies === "Peanuts");
    ok("a club-wide team.manage holder sees nothing", (await F.medicalFor(clubCoach, kid)) === null && (await views(clubCoach)) === 0);
    ok("the edit page (editors only) shows staff nothing and logs nothing", (await F.medicalFor(nurse, kid, { editorsOnly: true })) === null && (await views(nurse)) === 0);
    ok("a medical.view holder sees details", (await F.medicalFor(nurse, kid))?.details?.allergies === "Peanuts" && (await views(nurse)) === 1);
    ok("a guardian's own look isn't logged", (await F.medicalFor(g, kid))?.canEdit === true && (await views(g)) === 0);
    const [share] = await sql<{ n: number }[]>`select count(*)::int n from audit_event where actor_person_id = ${g} and action = 'medical.share'`;
    ok("sharing is logged", share.n === 1);
    const roster = await F.rosterForms(coach, T);
    ok("roster: kid done and shared, adult owes the waiver", roster.get(kid)?.status === "done" && roster.get(kid)?.medical === "shared" && roster.get(adult)?.status === "waiver" && roster.get(kid)?.contacts === true);
    ok("roster: club-wide holder can't open contacts", (await F.rosterForms(clubCoach, T)).get(kid)?.contacts === false);
    ok("owing counts the team's players not done", (await F.owing([T])) === 3, String(await F.owing([T])));

    // Versions.
    ok("publish needs Manage forms", (await F.publish(coach, "waiver", "New text", true)) === "denied");
    ok("publish a correction", (await F.publish(admin, "waiver", "Corrected text", false)) === "ok");
    ok("a correction keeps earlier signatures", (await statusOf(g, kid)) === "done");
    ok("publish asking everyone to sign again", (await F.publish(admin, "waiver", "New terms", true)) === "ok");
    ok("then the waiver is owed again", (await statusOf(g, kid)) === "waiver");
    ok("empty body refused", (await F.publish(admin, "waiver", " ", true)) === "invalid");
    const overview = await F.formsOverview(admin);
    ok("overview for Manage forms", overview !== null && overview.docs.length === 4 && (await F.formsOverview(coach)) === null);

    // No season open.
    const [season] = await sql<{ id: string; ends: string }[]>`select id, ends_on::text ends from season where organization_id = ${org} and current_date between starts_on and ends_on limit 1`;
    await sql`update season set ends_on = current_date - 1 where id = ${season.id}`;
    try {
      ok("no season: signing says so", (await F.sign(adult, adult, "waiver", { signedName: "Adult Test" })) === "noseason");
    } finally {
      await sql`update season set ends_on = ${season.ends}::date where id = ${season.id}`;
    }
  } finally {
    await sql`delete from form_signature where subject_person_id = any(${made.people})`;
    await sql`delete from form_version v using form_document d where d.id = v.document_id and d.organization_id = ${org} and not (v.id = any(${versionsBefore}::uuid[]))`;
    await sql`delete from emergency_contact where person_id = any(${made.people})`;
    await sql`delete from medical_record where person_id = any(${made.people})`;
    await sql`delete from audit_event where actor_person_id = any(${made.people}) and at >= ${started}::timestamptz`;
    await sql`delete from role_assignment where person_id = any(${made.people})`;
    await sql`delete from role_permission where role_type_id = any(${made.roles})`;
    await sql`delete from role_type where id = any(${made.roles})`;
    await sql`delete from guardianship where guardian_person_id = any(${made.people})`;
    await sql`delete from group_member where group_id = any(${made.groups})`;
    await sql`delete from conversation where group_id = any(${made.groups}) or person_id = any(${made.people})`;
    await sql`update person_group set parent_group_id = null where id = any(${made.groups})`;
    await sql`delete from person_group where id = any(${made.groups})`;
    await sql`delete from person where id = any(${made.people})`;
  }
}

/** Change-log sentences for forms events. */
async function describeChecks() {
  const { describe } = await import("../lib/roles-admin");
  ok("publish with resign reads as a sentence", describe({ action: "forms.publish", before: { title: "Liability waiver", version: 1 }, after: { title: "Liability waiver", version: 2, resign: true } })
    === "published version 2 of “Liability waiver” and asked everyone to sign again");
  ok("publish as a correction", describe({ action: "forms.publish", before: null, after: { title: "Code of conduct", version: 3, resign: false } })
    === "published version 3 of “Code of conduct” as a correction");
  ok("a medical look", describe({ action: "medical.view", before: null, after: { name: "Sam Test" } }) === "looked at Sam Test's medical details");
  ok("sharing on", describe({ action: "medical.share", before: { name: "Sam Test", share: false }, after: { name: "Sam Test", share: true } }) === "shared Sam Test's medical details with coaches");
  ok("sharing off", describe({ action: "medical.share", before: { name: "Sam Test", share: true }, after: { name: "Sam Test", share: false } }) === "stopped sharing Sam Test's medical details with coaches");
}

/** loadDemo() seeds version 1 of each document and demo signatures, never medical details, and resets to that state. */
async function resetChecks() {
  const F = await import("../lib/forms");
  const { loadDemo } = await import("../lib/demo-data");
  const { listPersonas } = await import("../lib/personas");
  const ids = (await listPersonas()).personas.map((p) => p.personId).filter((x): x is string => Boolean(x));
  const family = sql`select unnest(${ids}::uuid[]) union select minor_person_id from guardianship where guardian_person_id = any(${ids}::uuid[])
    union select hm2.person_id from household_member hm join household_member hm2 on hm2.household_id = hm.household_id where hm.person_id = any(${ids}::uuid[])`;
  const counts = async () => JSON.stringify(await sql`select (select count(*)::int from form_document) d, (select count(*)::int from form_version) v,
    (select count(*)::int from form_signature) s, (select count(*)::int from form_signature where demo) demo,
    (select count(*)::int from medical_record) m, (select count(*)::int from emergency_contact) c`);
  await loadDemo();
  const [docs] = await sql<{ orgs: number; d: number; v: number; sample: number }[]>`select (select count(*)::int from organization) orgs,
    (select count(*)::int from form_document) d, (select count(*)::int from form_version where version = 1) v,
    (select count(*)::int from form_version where body like ${`${F.SAMPLE_LINE}%`}) sample`;
  ok("version 1 of all four documents per club, each with the sample line", docs.d === 4 * docs.orgs && docs.v === docs.d && docs.sample === docs.d, JSON.stringify(docs));
  const [share] = await sql<{ asked: number; done: number }[]>`
    with asked as (select distinct gm.person_id id from group_member gm join person_group pg on pg.id = gm.group_id
      where pg.kind::text in ('team', 'program', 'level') and (gm.ends_on is null or gm.ends_on >= current_date))
    select (select count(*)::int from asked) asked,
      (select count(*)::int from asked a where (select count(distinct v.document_id) from form_signature f join form_version v on v.id = f.version_id
        where f.subject_person_id = a.id and f.demo) = 3) done`;
  const pct = share.done / share.asked;
  ok("about 85% of asked players have demo signatures on all three", pct > 0.75 && pct < 0.92, `${share.done}/${share.asked}`);
  const [fam] = await sql<{ n: number }[]>`select count(*)::int n from form_signature where subject_person_id in (${family})`;
  ok("nothing is seeded for the personas' households", fam.n === 0, String(fam.n));
  const [med] = await sql<{ n: number }[]>`select (select count(*)::int from medical_record) + (select count(*)::int from emergency_contact) n`;
  ok("no medical details or contacts are seeded", med.n === 0);
  const [bad] = await sql<{ n: number }[]>`select count(*)::int n from form_signature where demo and (signer_person_id is not null or version_id not in (select id from form_version where version = 1))`;
  ok("demo signatures have no signer", bad.n === 0);
  const [bare] = await sql<{ n: number }[]>`
    select count(*)::int n from person_group pg where pg.kind::text in ('team', 'program', 'level')
      and (select count(*) from group_member gm where gm.group_id = pg.id and (gm.ends_on is null or gm.ends_on >= current_date)) >= 10
      and not exists (select 1 from group_member gm where gm.group_id = pg.id and (gm.ends_on is null or gm.ends_on >= current_date)
        and (select count(distinct v.document_id) from form_signature f join form_version v on v.id = f.version_id where f.subject_person_id = gm.person_id) < 3)`;
  ok("every group of 10 or more has someone who still owes forms", bare.n === 0, String(bare.n));
  const before = await counts();
  const same = await counts();
  await loadDemo();
  ok("the seed is stable across resets", (await counts()) === same);

  // Change things, then reset.
  const [{ admin }] = await sql<{ admin: string }[]>`select ra.person_id admin from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.key = 'club_admin' and ra.scope_group_id is null and (ra.ends_on is null or ra.ends_on >= current_date) limit 1`;
  const [pair] = await sql<{ g: string; k: string }[]>`select guardian_person_id g, minor_person_id k from guardianship where guardian_person_id = any(${ids}::uuid[]) and ended_at is null and can_sign_waivers and can_view_medical limit 1`;
  if (pair) {
    await F.sign(pair.g, pair.k, "waiver", { signedName: "Reset Check" });
    await F.saveMedical(pair.g, pair.k, { allergies: "Reset check", conditions: "", medications: "", doctorName: "", doctorPhone: "", contacts: [{ name: "Reset Check", relationship: "", phone: "1" }] });
  }
  await F.publish(admin, "waiver", "Reset check version", true);
  ok("changes were made", (await counts()) !== before);
  await loadDemo();
  ok("loadDemo resets forms", (await counts()) === before, `${before} vs ${await counts()}`);
}

/** Findings from the final review. Throwaway club and people; cleans up. */
async function reviewChecks() {
  const F = await import("../lib/forms");
  const tag = `forms-review ${Date.now()}`;
  const [o] = await sql<{ id: string }[]>`insert into organization (name, slug) values (${tag}, ${tag.replace(/\W+/g, "-")}) returning id`;
  const people: string[] = [];
  try {
    await sql`insert into season (organization_id, name, starts_on, ends_on) values (${o.id}, 'Now', current_date - 30, current_date + 30)`;
    const [p] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name, date_of_birth) values (${o.id}, 'New', ${tag}, '1980-01-01') returning id`;
    const [nurse] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name, date_of_birth) values (${o.id}, 'Nurse', ${tag}, '1980-01-01') returning id`;
    people.push(p.id, nurse.id);
    const [g] = await sql<{ id: string }[]>`insert into person_group (organization_id, name, kind) values (${o.id}, 'Team', 'team') returning id`;
    await sql`insert into group_member (organization_id, group_id, person_id) values (${o.id}, ${g.id}, ${p.id})`;

    // A club that was migrated but never reset still has its four forms to sign.
    const mine = await F.myForms(p.id);
    ok("a club with no forms yet gets them on first visit", mine.people[0]?.docs.length === 4, String(mine.people[0]?.docs.length));
    ok("and the waiver can be opened to sign", (await F.readDocument(p.id, p.id, "waiver"))?.canSign === true);

    // A staff lookup of a record with only emergency contacts is still logged.
    ok("contacts only", (await F.saveMedical(p.id, p.id, { allergies: "", conditions: "", medications: "", doctorName: "", doctorPhone: "", contacts: [{ name: "Contact", relationship: "", phone: "1" }] })) === "ok");
    const [r] = await sql<{ id: string }[]>`insert into role_type (organization_id, key, name) values (${o.id}, 'nurse', 'Nurse') returning id`;
    await sql`insert into role_permission (organization_id, role_type_id, permission) values (${o.id}, ${r.id}, 'medical.view')`;
    await sql`insert into role_assignment (organization_id, person_id, role_type_id, starts_on) values (${o.id}, ${nurse.id}, ${r.id}, '2020-01-01')`;
    await F.medicalFor(nurse.id, p.id);
    const [v] = await sql<{ n: number }[]>`select count(*)::int n from audit_event where actor_person_id = ${nurse.id} and action = 'medical.view'`;
    ok("a staff look at contacts only is logged", v.n === 1, String(v.n));
  } finally {
    await sql`delete from audit_event where organization_id = ${o.id}`;
    await sql`delete from form_signature where organization_id = ${o.id}`;
    await sql`delete from form_version where document_id in (select id from form_document where organization_id = ${o.id})`;
    await sql`delete from form_document where organization_id = ${o.id}`;
    await sql`delete from emergency_contact where organization_id = ${o.id}`;
    await sql`delete from medical_record where organization_id = ${o.id}`;
    await sql`delete from role_assignment where organization_id = ${o.id}`;
    await sql`delete from role_permission where organization_id = ${o.id}`;
    await sql`delete from role_type where organization_id = ${o.id}`;
    await sql`delete from group_member where organization_id = ${o.id}`;
    await sql`delete from conversation where organization_id = ${o.id}`;
    await sql`delete from person_group where organization_id = ${o.id}`;
    await sql`delete from person where organization_id = ${o.id}`;
    await sql`delete from season where organization_id = ${o.id}`;
    await sql`delete from organization where id = ${o.id}`;
  }
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("rules")) await rulesChecks();
  if (run("describe")) await describeChecks();
  if (run("review")) await reviewChecks();
  if (run("reset")) await resetChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
