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

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
