/**
 * Checks for the demo catalog loader (db/demo-commerce.ts) and registration rules (lib/commerce.ts).
 * Runs against rinq_dev; it reloads the demo data before and after, so it leaves things as `pnpm db:demo` would.
 *   pnpm db:demo:check
 */
import { execFileSync } from "node:child_process";
import { sqlClient as sql, assertDevDatabase } from "./client";
import { listPersonas } from "../lib/personas";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};
const load = () => execFileSync("pnpm", ["-s", "db:demo"], { stdio: "pipe" });
const counts = async () => {
  const [r] = await sql<{ o: number; p: number; c: number; pay: number; e: number; ba: number; realC: number }[]>`
    select (select count(*)::int from offering) o, (select count(*)::int from price) p, (select count(*)::int from charge) c,
      (select count(*)::int from payment) pay, (select count(*)::int from entitlement) e, (select count(*)::int from billing_account) ba,
      (select count(*)::int from charge where channel is distinct from 'demo') "realC"`;
  return r;
};

async function main() {
  await assertDevDatabase();
  load();
  const first = await counts();
  load();
  const second = await counts();
  ok("loader is idempotent", JSON.stringify(first) === JSON.stringify(second), `${JSON.stringify(first)} vs ${JSON.stringify(second)}`);

  const [demo] = await sql<{ n: number }[]>`select count(*)::int n from offering where details->>'demo' = 'true'`;
  ok("nine demo offerings", demo.n === 9, `got ${demo.n}`);

  const { personas } = await listPersonas();
  for (const p of personas.filter((x) => x.personId)) {
    const [acct] = await sql<{ n: number; bal: number }[]>`
      select count(*)::int n, coalesce(sum(
        (select coalesce(sum(amount_cents),0) from charge c where c.billing_account_id = ba.id and c.status = 'posted')
        - (select coalesce(sum(amount_cents),0) from payment y where y.billing_account_id = ba.id and y.status = 'succeeded')),0)::int bal
      from household_member hm join billing_account ba on ba.household_id = hm.household_id where hm.person_id = ${p.personId}`;
    ok(`${p.label}: has a house account`, acct.n >= 1);
    ok(`${p.label}: carries a balance`, acct.bal > 0, `balance ${acct.bal}`);
  }
  const [ltp] = await sql<{ cap: number; taken: number }[]>`
    select o.capacity cap, (select count(*)::int from entitlement e where e.offering_id = o.id and e.status in ('active','pending')) taken
    from offering o where o.name = 'Learn to Play Hockey' and o.details->>'demo' = 'true'`;
  ok("Learn to Play is one spot from full", ltp && ltp.taken === ltp.cap - 1, JSON.stringify(ltp));

  if (process.argv.includes("--register")) await registerChecks(personas);

  load();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

async function registerChecks(personas: Awaited<ReturnType<typeof listPersonas>>["personas"]) {
  const { registerPerson, eligiblePeople } = await import("../lib/commerce");
  const parent = personas.find((p) => p.label === "Parent")?.personId;
  if (!parent) return ok("parent persona present", false);
  const people = await eligiblePeople(parent);
  const kid = people.find((p) => p.id !== parent)!;
  const offer = async (name: string) => (await sql<{ id: string }[]>`select id from offering where name = ${name} and details->>'demo' = 'true'`)[0].id;
  const charges = async () => (await sql<{ n: number }[]>`select count(*)::int n from charge`)[0].n;

  const ybs = await offer("Youth Basic Skills");
  const before = await charges();
  ok("register a household kid", (await registerPerson(parent, kid.id, ybs)) === "ok");
  ok("registration adds one charge", (await charges()) === before + 1);
  ok("second registration is refused", (await registerPerson(parent, kid.id, ybs)) === "already");
  ok("refused registration adds no charge", (await charges()) === before + 1);

  const ltp = await offer("Learn to Play Hockey");
  ok("last spot can be taken", (await registerPerson(parent, kid.id, ltp)) === "ok");
  ok("full program is refused", (await registerPerson(parent, parent, ltp)) === "full");

  const [stranger] = await sql<{ id: string }[]>`
    select p.id from person p where not exists (select 1 from household_member a join household_member b on a.household_id = b.household_id
      where a.person_id = ${parent} and b.person_id = p.id) limit 1`;
  ok("person outside the household is refused", (await registerPerson(parent, stranger.id, ybs)) === "who");
  ok("unknown offering is refused", (await registerPerson(parent, kid.id, "00000000-0000-0000-0000-000000000000")) === "gone");
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
