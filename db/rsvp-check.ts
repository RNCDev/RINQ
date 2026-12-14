/**
 * Checks for RSVP and attendance (lib/rsvp.ts): the new fields, shared-skate counts left as they
 * were, who answers for whom, coaches' views, the nudge, attendance sheets, season records, and
 * the demo reset. Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:rsvp:check [schema] [rules] [describe] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

/** The new columns exist, and answers on team sessions never count as sign-ups. */
async function schemaChecks() {
  const { teamWeek } = await import("../lib/schedule");
  const { mondayOf } = await import("../lib/cal");
  const cols = (await sql<{ c: string }[]>`select column_name c from information_schema.columns where table_name = 'session_participant'`).map((r) => r.c);
  const want = ["rsvp", "rsvp_note", "rsvp_at", "rsvp_by_person_id", "attendance", "attendance_at", "attendance_by_person_id", "rsvp_demo", "attendance_demo"];
  ok("session_participant has the answer and attendance fields", want.every((c) => cols.includes(c)), want.filter((c) => !cols.includes(c)).join(","));
  if (!want.every((c) => cols.includes(c))) return;

  const pick = async (kind: string) => (await sql<{ id: string; org: string; day: string; team: string }[]>`
    select s.id, s.organization_id org, to_char(s.starts_at at time zone 'America/New_York', 'YYYY-MM-DD') as day, e.group_id as team
    from scheduled_session s join allocation a on a.id = s.allocation_id join session_eligible_group e on e.session_id = s.id
    where a.kind = ${kind} and s.status <> 'cancelled' and s.starts_at > now() order by s.starts_at limit 1`)[0];
  const signups = async (s: { id: string; org: string; day: string; team: string }) =>
    (await teamWeek(s.org, mondayOf(s.day), s.team)).find((x) => x.id === s.id)?.signups ?? -1;
  const outsider = async (sessionId: string) => (await sql<{ id: string }[]>`select id from person p where not exists
    (select 1 from session_participant x where x.session_id = ${sessionId} and x.person_id = p.id) limit 1`)[0].id;

  const team = await pick("program");
  const tp = await outsider(team.id);
  const shared = await pick("shared");
  const sp = await outsider(shared.id);
  const sharedBefore = await signups(shared);
  try {
    await sql`insert into session_participant (organization_id, session_id, person_id, role, status, rsvp) values (${team.org}, ${team.id}, ${tp}, 'participant', 'signed_up', 'going')`;
    ok("an answer on a team session isn't a sign-up", (await signups(team)) === 0, String(await signups(team)));
    await sql`insert into session_participant (organization_id, session_id, person_id, role, status) values (${shared.org}, ${shared.id}, ${sp}, 'participant', 'signed_up')`;
    ok("a shared-skate sign-up still counts", (await signups(shared)) === sharedBefore + 1);
  } finally {
    await sql`delete from session_participant where (session_id = ${team.id} and person_id = ${tp}) or (session_id = ${shared.id} and person_id = ${sp})`;
  }
}

async function rulesChecks() {
  const R = await import("../lib/rsvp");
  const [{ org }] = await sql<{ org: string }[]>`select id as org from organization order by created_at limit 1`;
  const tag = `rsvp-check ${Date.now()}`;
  const made = { people: [] as string[], groups: [] as string[], roles: [] as string[], sessions: [] as string[] };
  const started = (await sql<{ t: string }[]>`select now()::text t`)[0].t;
  const person = async (first: string, dob: string | null = "1980-01-01") => {
    const [p] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name, date_of_birth) values (${org}, ${first}, ${tag}, ${dob}::date) returning id`;
    made.people.push(p.id);
    return p.id;
  };
  const group = async (name: string, kind: string, parent: string | null = null) => {
    const [g] = await sql<{ id: string }[]>`insert into person_group (organization_id, name, kind, parent_group_id) values (${org}, ${`${tag} ${name}`}, ${kind}::group_kind, ${parent}) returning id`;
    made.groups.push(g.id);
    return g.id;
  };
  const role = async (permissions: string[]) => {
    const [r] = await sql<{ id: string }[]>`insert into role_type (organization_id, key, name) values (${org}, ${`${tag}-${made.roles.length}`}, 'Coach') returning id`;
    for (const k of permissions) await sql`insert into role_permission (organization_id, role_type_id, permission) values (${org}, ${r.id}, ${k})`;
    made.roles.push(r.id);
    return r.id;
  };
  const assign = (p: string, r: string, g: string | null) =>
    sql`insert into role_assignment (organization_id, person_id, role_type_id, scope_group_id, starts_on) values (${org}, ${p}, ${r}, ${g}, '2020-01-01')`;
  const [prog] = await sql<{ id: string; space: string }[]>`select id, space_id as space from allocation where kind = 'program' and organization_id = ${org} limit 1`;
  const [shr] = await sql<{ id: string; space: string }[]>`select id, space_id as space from allocation where kind = 'shared' and organization_id = ${org} limit 1`;
  const session = async (alloc: { id: string; space: string }, startOffset: string, group: string | null, title = "Practice") => {
    const [s] = await sql<{ id: string }[]>`insert into scheduled_session (organization_id, allocation_id, space_id, title, starts_at, ends_at)
      values (${org}, ${alloc.id}, ${alloc.space}, ${`${tag} ${title}`}, now() + ${startOffset}::interval, now() + ${startOffset}::interval + interval '1 hour') returning id`;
    made.sessions.push(s.id);
    if (group) await sql`insert into session_eligible_group (organization_id, session_id, group_id) values (${org}, ${s.id}, ${group})`;
    return s.id;
  };
  const row = async (session: string, personId: string) => (await sql<{ rsvp: string | null; note: string | null; attendance: string | null; rd: boolean; ad: boolean }[]>`
    select rsvp::text, rsvp_note note, attendance::text, rsvp_demo rd, attendance_demo ad from session_participant where session_id = ${session} and person_id = ${personId} and role = 'participant'`)[0];

  try {
    const D = await group("Division", "program");
    const T = await group("Team", "team", D);
    const T2 = await group("Other team", "team", D);
    const kid = await person("Kid", "2015-05-05");
    const adult = await person("Adult");
    const g = await person("Guardian");
    const gEnded = await person("GuardianEnded");
    const outsider = await person("Outsider");
    const coach = await person("Coach");
    const divCoach = await person("DivCoach");
    const clubCoach = await person("ClubCoach");
    const otherCoach = await person("OtherCoach");
    for (const p of [kid, adult]) await sql`insert into group_member (organization_id, group_id, person_id) values (${org}, ${T}, ${p})`;
    await sql`insert into guardianship (organization_id, guardian_person_id, minor_person_id) values (${org}, ${g}, ${kid})`;
    await sql`insert into guardianship (organization_id, guardian_person_id, minor_person_id, ended_at) values (${org}, ${gEnded}, ${kid}, now())`;
    const mgr = await role(["team.manage"]);
    await assign(coach, mgr, T); await assign(divCoach, mgr, D); await assign(clubCoach, mgr, null); await assign(otherCoach, mgr, T2);

    const next = await session(prog, "1 day", T);
    const soon = await session(prog, "10 minutes", T);
    const recent = await session(prog, "-2 days", T);
    const old = await session(prog, "-10 days", T);
    const skate = await session(shr, "1 day", null, "Shared skate");

    // Answering.
    ok("a guardian answers for their kid", (await R.answer(g, next, kid, "going")) === "ok" && (await row(next, kid))?.rsvp === "going");
    ok("a kid answers for themselves", (await R.answer(kid, next, kid, "maybe", "late, dentist")) === "ok" && (await row(next, kid))?.note === "late, dentist");
    ok("an adult answers for themselves", (await R.answer(adult, next, adult, "not_going", "away")) === "ok");
    ok("an ended guardian can't", (await R.answer(gEnded, next, kid, "going")) === "notfound");
    ok("an outsider can't", (await R.answer(outsider, next, kid, "going")) === "notfound");
    ok("someone not on the roster can't answer for themselves", (await R.answer(outsider, next, outsider, "going")) === "notfound");
    ok("answers close at the start", (await R.answer(g, recent, kid, "going")) === "closed");
    ok("a 141-character note is refused", (await R.answer(g, next, kid, "going", "x".repeat(141))) === "invalid");
    ok("an unknown answer is refused", (await R.answer(g, next, kid, "__proto__" as never)) === "invalid");
    ok("shared skates take no answers", (await R.answer(adult, skate, adult, "going")) === "notfound");
    ok("malformed ids", (await R.answer(g, "not-a-uuid", kid, "going")) === "notfound" && (await R.answer(g, next, "x", "going")) === "notfound");
    await sql`update session_participant set rsvp_demo = true where session_id = ${next} and person_id = ${kid}`;
    await R.answer(g, next, kid, "maybe", "late, dentist");
    ok("a real answer clears the demo label", (await row(next, kid))?.rd === false);
    const mine = await R.myAnswers(g);
    ok("the guardian sees the kid's next session", mine.some((s) => s.id === next && s.people.some((p) => p.id === kid && p.answer === "maybe")));
    ok("but not the adult player's", !mine.some((s) => s.people.some((p) => p.id === adult)));

    // Coaches.
    const up = await R.teamUpcoming(coach, T);
    const n = up?.find((s) => s.id === next);
    ok("the coach sees counts", n?.counts.maybe === 1 && n?.counts.not_going === 1 && n?.counts.going === 0 && n?.counts.none === 0, JSON.stringify(n?.counts));
    ok("and notes", n?.people.find((p) => p.id === kid)?.note === "late, dentist");
    ok("a past session waiting for attendance is listed", Boolean(up?.find((s) => s.id === recent && s.open && !s.taken)));
    ok("a division coach counts", (await R.teamUpcoming(divCoach, T)) !== null);
    ok("a club-wide holder doesn't", (await R.teamUpcoming(clubCoach, T)) === null);
    ok("another team's coach doesn't", (await R.teamUpcoming(otherCoach, T)) === null);
    ok("a parent doesn't", (await R.teamUpcoming(g, T)) === null);

    // Nudge.
    ok("nobody left to nudge on the next session", (await R.nudge(coach, next)) === "none");
    ok("nudge for the soon session", (await R.nudge(coach, soon)) === "ok");
    const [msg] = await sql<{ body: string }[]>`select m.body from message m join conversation c on c.id = m.conversation_id where c.group_id = ${T} order by m.created_at desc limit 1`;
    ok("the nudge names the no-replies", Boolean(msg?.body.includes("Kid") && msg.body.includes("Adult")), msg?.body);
    ok("an outsider can't nudge", (await R.nudge(outsider, soon)) === "notfound");

    // Attendance.
    await sql`update scheduled_session set starts_at = now() + interval '1 day', ends_at = now() + interval '1 day 1 hour' where id = ${recent}`;
    await R.answer(g, recent, kid, "going");
    await R.answer(adult, recent, adult, "not_going");
    await sql`update scheduled_session set starts_at = now() - interval '2 days', ends_at = now() - interval '2 days' + interval '1 hour' where id = ${recent}`;
    const sh = await R.sheet(coach, recent);
    ok("the sheet suggests from the answers", sh?.rows.find((r) => r.id === kid)?.suggested === "present" && sh?.rows.find((r) => r.id === adult)?.suggested === "excused" && sh.open);
    ok("a parent gets no sheet", (await R.sheet(g, recent)) === null);
    ok("a save missing a player is refused", (await R.takeAttendance(coach, recent, { [kid]: "present" })) === "invalid" && (await row(recent, kid))?.attendance === null);
    ok("a save with an extra person is refused", (await R.takeAttendance(coach, recent, { [kid]: "present", [adult]: "excused", [outsider]: "present" })) === "invalid");
    ok("an unknown mark is refused", (await R.takeAttendance(coach, recent, { [kid]: "__proto__" as never, [adult]: "excused" })) === "invalid");
    ok("out of the window is closed", (await R.takeAttendance(coach, old, { [kid]: "present", [adult]: "present" })) === "closed");
    ok("a parent can't take attendance", (await R.takeAttendance(g, recent, { [kid]: "present", [adult]: "excused" })) === "notfound");
    await sql`update session_participant set attendance_demo = true where session_id = ${recent}`;
    ok("a full save works", (await R.takeAttendance(coach, recent, { [kid]: "absent", [adult]: "excused" })) === "ok");
    const k = await row(recent, kid);
    ok("the mark is saved and the answer kept", k?.attendance === "absent" && k?.rsvp === "going" && k?.ad === false);
    const [log] = await sql<{ n: number }[]>`select count(*)::int n from audit_event where actor_person_id = ${coach} and action = 'attendance.take'`;
    ok("taking attendance is logged", log.n === 1);
    ok("the sheet now shows it taken", (await R.sheet(coach, recent))?.taken === true);
    const rec = await R.seasonRecord(T);
    ok("season record", rec.get(kid)?.absent === 1 && rec.get(kid)?.present === 0 && rec.get(adult)?.excused === 1);
    const fam = await R.myAnswers(g);
    ok("the family sees the mark", fam.some((s) => s.id === recent && s.people.some((p) => p.id === kid && p.attendance === "absent")));
  } finally {
    await sql`delete from audit_event where actor_person_id = any(${made.people}) and at >= ${started}::timestamptz`;
    const convs = (await sql<{ id: string }[]>`select id from conversation where group_id = any(${made.groups}) or person_id = any(${made.people})`).map((c) => c.id);
    await sql`delete from conversation_read where conversation_id = any(${convs}) or person_id = any(${made.people})`;
    await sql`delete from message where conversation_id = any(${convs})`;
    await sql`delete from conversation where id = any(${convs})`;
    await sql`delete from session_participant where session_id = any(${made.sessions}) or person_id = any(${made.people})`;
    await sql`delete from session_eligible_group where session_id = any(${made.sessions})`;
    await sql`delete from scheduled_session where id = any(${made.sessions})`;
    await sql`delete from role_assignment where person_id = any(${made.people})`;
    await sql`delete from role_permission where role_type_id = any(${made.roles})`;
    await sql`delete from role_type where id = any(${made.roles})`;
    await sql`delete from guardianship where guardian_person_id = any(${made.people})`;
    await sql`delete from group_member where group_id = any(${made.groups})`;
    await sql`update person_group set parent_group_id = null where id = any(${made.groups})`;
    await sql`delete from person_group where id = any(${made.groups})`;
    await sql`delete from person where id = any(${made.people})`;
  }
}

async function describeChecks() {
  const { describe } = await import("../lib/roles-admin");
  ok("attendance reads as a sentence", describe({ action: "attendance.take", before: null, after: { title: "18U AA practice", day: "Sat, Dec 13", present: 15, absent: 2, excused: 1 } })
    === "took attendance for “18U AA practice” on Sat, Dec 13 (15 present, 2 absent, 1 excused)");
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  if (run("rules")) await rulesChecks();
  if (run("describe")) await describeChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
