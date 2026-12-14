/**
 * Waivers and medical forms. The club publishes versions of four documents; members sign
 * them each season (guardians for minors), and keep medical details and emergency contacts.
 * Missing forms never block anything: rosters and Home flag them.
 *
 * - Minor: an active guardianship, or born less than 18 years ago.
 * - Asked: on an active roster (team, program or level). Others may sign but aren't counted.
 * - Signs: an adult for themselves; for a minor, a guardian with can_sign_waivers.
 *   Medical edits use can_view_medical instead.
 * - Done for a season: the latest signature is on a version at or after the newest one that
 *   asked everyone to sign again (version 1 always does).
 * - Medical details: the person, guardians with can_view_medical, holders of medical.view
 *   (logged), and the player's coaches (team.manage held on their group or above, logged)
 *   only when the guardian shares. Coaches always see emergency contacts.
 */
import type postgres from "postgres";
import { sqlClient as sql } from "@/db/client";
import { can, groupsHeldOn } from "./rbac";

type Tx = postgres.TransactionSql<Record<string, never>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

export type Kind = "waiver" | "conduct" | "medical" | "photo";
export const KINDS: Kind[] = ["waiver", "conduct", "medical", "photo"];
export const REQUIRED: Kind[] = ["waiver", "conduct", "medical"];
const isKind = (k: unknown): k is Kind => typeof k === "string" && (KINDS as string[]).includes(k);
export type Code = "ok" | "notfound" | "denied" | "invalid" | "noseason";
export type Status = "done" | Kind;

export const SAMPLE_LINE = "Sample text, not the club's waiver. Counsel writes the real one.";
const TITLES: Record<Kind, string> = {
  waiver: "Liability waiver",
  conduct: "Code of conduct",
  medical: "Medical and emergency form",
  photo: "Photo release",
};
const SAMPLES: Record<Kind, string> = {
  waiver: `${SAMPLE_LINE}

Skating and hockey carry a risk of injury, including falls, collisions and contact with the ice, boards, pucks, sticks and blades.

By signing, I accept those risks for the person named, agree to follow the rink's rules and staff's instructions, and release the club, its volunteers and staff from claims arising from ordinary participation, to the extent the law allows.

This waiver covers the season shown and is signed again each season.`,
  conduct: `${SAMPLE_LINE}

Skaters, parents and guests treat each other, officials, coaches and staff with respect, on and off the ice.

No abusive language, harassment or bullying, in person or online. Coaches and volunteers who work with minors follow the club's safe-sport rules, and no adult is alone with a minor who isn't their own child.

Concerns go to a coach, the club office or any board member. The club may suspend anyone who breaks this code.`,
  medical: `${SAMPLE_LINE}

Tell us what a coach or the club office would need to know in an emergency: allergies, conditions, medications and the doctor to call, plus up to three emergency contacts.

You choose whether the player's coaches see these details. Emergency contacts are always visible to the player's coaches. Club staff with access can see the details, and every look is recorded.`,
  photo: `${SAMPLE_LINE}

The club takes photos and video at practices, games and shows for its website, newsletter and social media.

Choose yes to allow photos in which the person named can be recognised, or no to keep them out. You can change your answer at any time.`,
};

// ---------- basics ----------

async function orgOf(personId: string) {
  if (!isId(personId)) return null;
  const [p] = await sql<{ org: string }[]>`select organization_id as org from person where id = ${personId}`;
  return p?.org ?? null;
}

const NAME = sql`coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name`;
const MINOR = (id: postgres.Fragment | string) => sql`(exists (select 1 from guardianship g where g.minor_person_id = ${id} and g.ended_at is null)
  or coalesce((select p2.date_of_birth > current_date - interval '18 years' from person p2 where p2.id = ${id}), false))`;
const ASKED = (id: postgres.Fragment | string) => sql`exists (select 1 from group_member gm join person_group pg on pg.id = gm.group_id
  where gm.person_id = ${id} and pg.kind::text in ('team', 'program', 'level') and (gm.ends_on is null or gm.ends_on >= current_date))`;

async function isMinor(personId: string) {
  const [r] = await sql<{ m: boolean }[]>`select ${MINOR(personId)} as m`;
  return r.m;
}

export async function currentSeason(orgId: string) {
  const [s] = await sql<{ id: string; name: string }[]>`select id, name from season
    where organization_id = ${orgId} and current_date between starts_on and ends_on order by starts_on desc limit 1`;
  return s ?? null;
}

/** What the viewer may do for the subject: "self" (an adult), "guardian" with its switches, or null. */
async function relation(viewerId: string, subjectId: string) {
  if (!isId(viewerId) || !isId(subjectId)) return null;
  const org = await orgOf(viewerId);
  if (!org || org !== (await orgOf(subjectId))) return null;
  if (viewerId === subjectId) return { org, self: true, minor: await isMinor(subjectId), sign: false, medical: false };
  const [g] = await sql<{ sign: boolean; medical: boolean }[]>`select can_sign_waivers as sign, can_view_medical as medical from guardianship
    where guardian_person_id = ${viewerId} and minor_person_id = ${subjectId} and ended_at is null`;
  return g ? { org, self: false, minor: true, sign: g.sign, medical: g.medical } : null;
}
const maySign = (r: Awaited<ReturnType<typeof relation>>) => Boolean(r && (r.self ? !r.minor : r.sign));
const mayEditMedical = (r: Awaited<ReturnType<typeof relation>>) => Boolean(r && (r.self ? !r.minor : r.medical));

type DocState = { kind: Kind; title: string; version: number; done: boolean; signedAt: string | null; choice: boolean | null };

/** Each person's state on each document for the season. */
async function states(org: string, seasonId: string | null, personIds: string[]): Promise<Map<string, DocState[]>> {
  const rows = await sql<(DocState & { person: string })[]>`
    with docs as (
      select d.id, d.kind::text as kind, d.title,
        (select max(v.version) from form_version v where v.document_id = d.id) as cur,
        (select max(v.version) from form_version v where v.document_id = d.id and v.resign) as need
      from form_document d where d.organization_id = ${org}
    )
    select p.id as person, docs.kind, docs.title, docs.cur as version,
      coalesce(s.version >= coalesce(docs.need, 1), false) as done, s.signed_at::text as "signedAt", s.choice
    from unnest(${personIds}::uuid[]) as p(id) cross join docs
    left join lateral (
      select v.version, f.signed_at, f.choice from form_signature f join form_version v on v.id = f.version_id
      where f.subject_person_id = p.id and v.document_id = docs.id and f.season_id = ${seasonId}
      order by f.signed_at desc, v.version desc limit 1
    ) s on true`;
  const out = new Map<string, DocState[]>();
  for (const r of rows) {
    const { person, ...d } = r;
    out.set(person, [...(out.get(person) ?? []), d]);
  }
  for (const v of out.values()) v.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  return out;
}
const statusOf = (docs: DocState[] | undefined): Status => {
  for (const k of REQUIRED) if (!docs?.find((d) => d.kind === k)?.done) return k;
  return "done";
};

// ---------- members ----------

export type FormPerson = { id: string; name: string; minor: boolean; asked: boolean; canSign: boolean; canEditMedical: boolean; status: Status; docs: DocState[] };

/** The viewer, then each minor they're an active guardian of. */
export async function myForms(viewerId: string): Promise<{ season: { id: string; name: string } | null; people: FormPerson[] }> {
  const org = await orgOf(viewerId);
  if (!org) return { season: null, people: [] };
  await ensureForms(org);
  const season = await currentSeason(org);
  const people = await sql<{ id: string; name: string; minor: boolean; asked: boolean; sign: boolean; medical: boolean; self: boolean }[]>`
    select p.id, ${NAME} as name, ${MINOR(sql`p.id`)} as minor, ${ASKED(sql`p.id`)} as asked, true as sign, true as medical, true as self
    from person p where p.id = ${viewerId}
    union all
    select p.id, ${NAME}, true, ${ASKED(sql`p.id`)}, g.can_sign_waivers, g.can_view_medical, false
    from guardianship g join person p on p.id = g.minor_person_id
    where g.guardian_person_id = ${viewerId} and g.ended_at is null and p.id <> ${viewerId}`;
  const st = await states(org, season?.id ?? null, people.map((p) => p.id));
  return {
    season,
    people: people.map((p) => ({
      id: p.id, name: p.name, minor: p.minor, asked: p.asked,
      canSign: p.self ? !p.minor : p.sign, canEditMedical: p.self ? !p.minor : p.medical,
      status: statusOf(st.get(p.id)), docs: st.get(p.id) ?? [],
    })).sort((a, b) => (a.id === viewerId ? -1 : b.id === viewerId ? 1 : a.name.localeCompare(b.name))),
  };
}

/** A document's current text and the subject's state on it, for someone who may act for them. */
export async function readDocument(viewerId: string, subjectId: string, kind: Kind) {
  if (!isKind(kind)) return null;
  const r = await relation(viewerId, subjectId);
  if (!r) return null;
  await ensureForms(r.org);
  const [d] = await sql<{ title: string; version: number; body: string }[]>`
    select d.title, v.version, v.body from form_document d join form_version v on v.document_id = d.id
    where d.organization_id = ${r.org} and d.kind = ${kind}::form_kind order by v.version desc limit 1`;
  if (!d) return null;
  const season = await currentSeason(r.org);
  const st = (await states(r.org, season?.id ?? null, [subjectId])).get(subjectId)?.find((x) => x.kind === kind);
  const [{ name }] = await sql<{ name: string }[]>`select ${NAME} as name from person p where p.id = ${subjectId}`;
  return { ...d, done: Boolean(st?.done), choice: st?.choice ?? null, canSign: kind === "medical" ? mayEditMedical(r) : maySign(r), subjectName: name, season: season?.name ?? null, minor: r.minor };
}

async function insertSignature(q: Tx | typeof sql, org: string, kind: Kind, subjectId: string, signerId: string | null, seasonId: string, signedName: string, choice: boolean | null) {
  await q`insert into form_signature (organization_id, version_id, subject_person_id, signer_person_id, season_id, signed_name, choice)
    select ${org}, v.id, ${subjectId}, ${signerId}, ${seasonId}, ${signedName}, ${choice}
    from form_document d join form_version v on v.document_id = d.id
    where d.organization_id = ${org} and d.kind = ${kind}::form_kind order by v.version desc limit 1`;
}

export async function sign(viewerId: string, subjectId: string, kind: Kind, opts: { signedName: string; choice?: boolean }): Promise<Code> {
  if (!isKind(kind)) return "notfound";
  const r = await relation(viewerId, subjectId);
  if (!r || !maySign(r)) return "notfound";
  if (kind === "medical") return "invalid";
  const name = typeof opts.signedName === "string" ? opts.signedName.trim() : "";
  if (!name || name.length > 100 || name.includes("\u0000")) return "invalid";
  if (kind === "photo" && typeof opts.choice !== "boolean") return "invalid";
  const season = await currentSeason(r.org);
  if (!season) return "noseason";
  await insertSignature(sql, r.org, kind, subjectId, viewerId, season.id, name, kind === "photo" ? opts.choice! : null);
  return "ok";
}

// ---------- medical ----------

export type Details = { allergies: string; conditions: string; medications: string; doctorName: string; doctorPhone: string };
export type Contact = { name: string; relationship: string; phone: string };
const FIELDS: (keyof Details)[] = ["allergies", "conditions", "medications", "doctorName", "doctorPhone"];

/** Is the viewer one of the player's coaches: team.manage held on a group the player is rostered in, or one above it? */
async function coachOf(viewerId: string, subjectId: string) {
  const held = await groupsHeldOn(viewerId, "team.manage");
  if (!held.length) return false;
  const [r] = await sql<{ n: number }[]>`select count(*)::int n from group_member where person_id = ${subjectId}
    and group_id = any(${held}::uuid[]) and (ends_on is null or ends_on >= current_date)`;
  return r.n > 0;
}

async function logView(org: string, viewerId: string, subjectId: string, name: string) {
  await sql`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
    values (${org}, ${viewerId}, 'medical.view', 'person', ${subjectId}, null, ${JSON.stringify({ name })}::jsonb)`;
}

export type MedicalView = { name: string; canEdit: boolean; share: boolean; details: Details | null; hidden: boolean; contacts: Contact[] };

/** Medical details and contacts as this viewer may see them, or null. Looks by others than the person and their guardians are logged. */
export async function medicalFor(viewerId: string, subjectId: string, opts: { editorsOnly?: boolean } = {}): Promise<MedicalView | null> {
  if (!isId(viewerId) || !isId(subjectId)) return null;
  const org = await orgOf(viewerId);
  if (!org || org !== (await orgOf(subjectId))) return null;
  const r = await relation(viewerId, subjectId);
  const own = mayEditMedical(r);
  if (opts.editorsOnly && !own) return null;
  const staff = !own && (await can(viewerId, "medical.view"));
  const coach = !own && !staff && (await coachOf(viewerId, subjectId));
  if (!own && !staff && !coach) return null;
  const [p] = await sql<{ name: string }[]>`select ${NAME} as name from person p where p.id = ${subjectId}`;
  const [rec] = await sql<(Details & { share: boolean })[]>`select coalesce(allergies, '') allergies, coalesce(conditions, '') conditions,
    coalesce(medications, '') medications, coalesce(doctor_name, '') "doctorName", coalesce(doctor_phone, '') "doctorPhone", share_with_coaches share
    from medical_record where person_id = ${subjectId}`;
  const contacts = await sql<Contact[]>`select name, coalesce(relationship, '') relationship, phone from emergency_contact where person_id = ${subjectId} order by position`;
  const has = Boolean(rec && FIELDS.some((f) => rec[f]));
  const sees = own || staff || (coach && Boolean(rec?.share));
  // Staff looks are logged whenever there is anything to see; coaches' only when they see details.
  if (staff ? Boolean(rec) || contacts.length > 0 : has && sees && coach) await logView(org, viewerId, subjectId, p.name);
  const details = rec && sees ? { allergies: rec.allergies, conditions: rec.conditions, medications: rec.medications, doctorName: rec.doctorName, doctorPhone: rec.doctorPhone } : null;
  return { name: p.name, canEdit: own, share: Boolean(rec?.share), details: own && !rec ? { allergies: "", conditions: "", medications: "", doctorName: "", doctorPhone: "" } : details, hidden: has && !sees, contacts: [...contacts] };
}

/** Saves details and contacts, and signs the medical review for the season. */
export async function saveMedical(viewerId: string, subjectId: string, input: Details & { contacts: Contact[] }): Promise<Code> {
  const r = await relation(viewerId, subjectId);
  if (!r || !mayEditMedical(r)) return "notfound";
  const clean = (x: unknown) => (typeof x === "string" ? x.trim() : "");
  const d = Object.fromEntries(FIELDS.map((f) => [f, clean(input?.[f])])) as Details;
  if (FIELDS.some((f) => d[f].length > 500 || d[f].includes("\u0000"))) return "invalid";
  const contacts = (Array.isArray(input?.contacts) ? input.contacts : [])
    .map((c) => ({ name: clean(c?.name), relationship: clean(c?.relationship), phone: clean(c?.phone) }))
    .filter((c) => c.name || c.relationship || c.phone);
  if (contacts.length > 3 || contacts.some((c) => !c.name || !c.phone || [c.name, c.relationship, c.phone].some((x) => x.length > 500 || x.includes("\u0000")))) return "invalid";
  const season = await currentSeason(r.org);
  if (!season) return "noseason";
  const [{ name }] = await sql<{ name: string }[]>`select ${NAME} as name from person p where p.id = ${viewerId}`;
  await sql.begin(async (tx) => {
    await tx`insert into medical_record (person_id, organization_id, allergies, conditions, medications, doctor_name, doctor_phone, updated_at, updated_by_person_id)
      values (${subjectId}, ${r.org}, ${d.allergies || null}, ${d.conditions || null}, ${d.medications || null}, ${d.doctorName || null}, ${d.doctorPhone || null}, now(), ${viewerId})
      on conflict (person_id) do update set allergies = excluded.allergies, conditions = excluded.conditions, medications = excluded.medications,
        doctor_name = excluded.doctor_name, doctor_phone = excluded.doctor_phone, updated_at = now(), updated_by_person_id = ${viewerId}`;
    await tx`delete from emergency_contact where person_id = ${subjectId}`;
    for (const [i, c] of contacts.entries()) {
      await tx`insert into emergency_contact (organization_id, person_id, position, name, relationship, phone)
        values (${r.org}, ${subjectId}, ${i + 1}, ${c.name}, ${c.relationship || null}, ${c.phone})`;
    }
    await insertSignature(tx, r.org, "medical", subjectId, viewerId, season.id, name, null);
  });
  return "ok";
}

export async function setShare(viewerId: string, subjectId: string, share: boolean): Promise<Code> {
  const r = await relation(viewerId, subjectId);
  if (!r || !mayEditMedical(r)) return "notfound";
  if (typeof share !== "boolean") return "invalid";
  const [{ name }] = await sql<{ name: string }[]>`select ${NAME} as name from person p where p.id = ${subjectId}`;
  await sql.begin(async (tx) => {
    const [before] = await tx<{ share: boolean }[]>`select share_with_coaches share from medical_record where person_id = ${subjectId}`;
    await tx`insert into medical_record (person_id, organization_id, share_with_coaches, updated_at, updated_by_person_id) values (${subjectId}, ${r.org}, ${share}, now(), ${viewerId})
      on conflict (person_id) do update set share_with_coaches = ${share}, updated_at = now(), updated_by_person_id = ${viewerId}`;
    if ((before?.share ?? false) !== share) {
      await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
        values (${r.org}, ${viewerId}, 'medical.share', 'person', ${subjectId}, ${JSON.stringify({ name, share: before?.share ?? false })}::jsonb, ${JSON.stringify({ name, share })}::jsonb)`;
    }
  });
  return "ok";
}

// ---------- coaches ----------

export type RosterForm = { status: Status; medical: "none" | "shared" | "private"; contacts: boolean };

/** Forms status and medical marker for each active member of a group. With no season open, nobody is flagged. */
export async function rosterForms(viewerId: string, groupId: string): Promise<Map<string, RosterForm>> {
  const out = new Map<string, RosterForm>();
  if (!isId(groupId)) return out;
  const org = await orgOf(viewerId);
  if (!org) return out;
  const players = await sql<{ id: string; has: boolean; share: boolean }[]>`
    select gm.person_id id, coalesce(m.allergies, m.conditions, m.medications, m.doctor_name, m.doctor_phone) is not null has, coalesce(m.share_with_coaches, false) share
    from group_member gm left join medical_record m on m.person_id = gm.person_id
    where gm.group_id = ${groupId} and gm.organization_id = ${org} and (gm.ends_on is null or gm.ends_on >= current_date)`;
  await ensureForms(org);
  const season = await currentSeason(org);
  const st = await states(org, season?.id ?? null, players.map((p) => p.id));
  const staff = await can(viewerId, "medical.view");
  const held = new Set(await groupsHeldOn(viewerId, "team.manage"));
  for (const p of players) {
    out.set(p.id, {
      status: season ? statusOf(st.get(p.id)) : "done",
      medical: !p.has ? "none" : p.share ? "shared" : "private",
      contacts: staff || held.has(groupId),
    });
  }
  return out;
}

/** Asked players in these groups who still owe a form this season. */
export async function owing(groupIds: string[]): Promise<number> {
  const ids = groupIds.filter(isId);
  if (!ids.length) return 0;
  const people = await sql<{ id: string; org: string }[]>`select distinct gm.person_id id, gm.organization_id org from group_member gm
    where gm.group_id = any(${ids}::uuid[]) and (gm.ends_on is null or gm.ends_on >= current_date)`;
  if (!people.length) return 0;
  const org = people[0].org;
  await ensureForms(org);
  const season = await currentSeason(org);
  if (!season) return 0;
  const st = await states(org, season.id, people.map((p) => p.id));
  return people.filter((p) => statusOf(st.get(p.id)) !== "done").length;
}

// ---------- admin ----------

export async function publish(adminId: string, kind: Kind, body: string, resign: boolean): Promise<Code> {
  if (!isKind(kind)) return "notfound";
  const org = await orgOf(adminId);
  if (!org) return "notfound";
  if (!(await can(adminId, "forms.manage"))) return "denied";
  const text = typeof body === "string" ? body.replace(/\r\n/g, "\n").trim() : "";
  if (!text || text.length > 20000 || text.includes("\u0000")) return "invalid";
  await ensureForms(org);
  return sql.begin(async (tx) => {
    const [d] = await tx<{ id: string; title: string; version: number }[]>`select d.id, d.title,
      (select coalesce(max(v.version), 0)::int from form_version v where v.document_id = d.id) version
      from form_document d where d.organization_id = ${org} and d.kind = ${kind}::form_kind for update`;
    const version = d.version + 1;
    await tx`insert into form_version (document_id, version, body, resign, published_by_person_id) values (${d.id}, ${version}, ${text}, ${Boolean(resign)}, ${adminId})`;
    await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
      values (${org}, ${adminId}, 'forms.publish', 'form_document', ${d.id}, ${JSON.stringify({ title: d.title, version: d.version })}::jsonb, ${JSON.stringify({ title: d.title, version, resign: Boolean(resign) })}::jsonb)`;
    return "ok" as const;
  });
}

export type Overview = {
  season: { id: string; name: string } | null;
  docs: { kind: Kind; title: string; version: number; body: string; publishedAt: string; done: number; asked: number }[];
  owing: { teamId: string; team: string; names: string[] }[];
};

export async function formsOverview(adminId: string): Promise<Overview | null> {
  const org = await orgOf(adminId);
  if (!org || !(await can(adminId, "forms.manage"))) return null;
  await ensureForms(org);
  const season = await currentSeason(org);
  const docs = await sql<{ kind: Kind; title: string; version: number; body: string; publishedAt: string }[]>`
    select distinct on (d.kind) d.kind::text kind, d.title, v.version, v.body, v.published_at::text "publishedAt"
    from form_document d join form_version v on v.document_id = d.id where d.organization_id = ${org} order by d.kind, v.version desc`;
  const asked = await sql<{ id: string; name: string; teamId: string; team: string }[]>`
    select p.id, ${NAME} as name, pg.id "teamId", pg.name team from group_member gm join person p on p.id = gm.person_id join person_group pg on pg.id = gm.group_id
    where pg.organization_id = ${org} and pg.kind::text in ('team', 'program', 'level') and (gm.ends_on is null or gm.ends_on >= current_date)
    order by pg.name, p.last_name, p.first_name`;
  const ids = [...new Set(asked.map((a) => a.id))];
  const st = await states(org, season?.id ?? null, ids);
  const byTeam = new Map<string, { teamId: string; team: string; names: string[] }>();
  for (const a of asked) {
    if (!season || statusOf(st.get(a.id)) === "done") continue;
    const t = byTeam.get(a.teamId) ?? { teamId: a.teamId, team: a.team, names: [] };
    t.names.push(a.name);
    byTeam.set(a.teamId, t);
  }
  return {
    season,
    docs: KINDS.map((k) => docs.find((d) => d.kind === k)!).filter(Boolean).map((d) => ({
      ...d, asked: ids.length,
      done: season ? ids.filter((id) => st.get(id)?.find((x) => x.kind === d.kind)?.[d.kind === "photo" ? "signedAt" : "done"]).length : 0,
    })),
    owing: [...byTeam.values()],
  };
}

/** Makes sure the club has its four documents, each with at least version 1 (sample text). Idempotent. */
export async function ensureForms(orgId: string, q: Tx | typeof sql = sql) {
  const [have] = await q<{ n: number }[]>`select count(*)::int n from form_document d where d.organization_id = ${orgId}
    and exists (select 1 from form_version v where v.document_id = d.id)`;
  if (have.n === KINDS.length) return;
  for (const kind of KINDS) {
    await q`insert into form_document (organization_id, kind, title) values (${orgId}, ${kind}::form_kind, ${TITLES[kind]}) on conflict do nothing`;
    await q`insert into form_version (document_id, version, body, resign)
      select d.id, 1, ${SAMPLES[kind]}, true from form_document d
      where d.organization_id = ${orgId} and d.kind = ${kind}::form_kind and not exists (select 1 from form_version v where v.document_id = d.id)
      on conflict do nothing`;
  }
}
