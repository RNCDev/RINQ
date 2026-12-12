/**
 * Acceptance: can the schema answer the questions the product depends on?
 * Runs against the seeded Alex case and fails loudly if an answer is wrong.
 *   1. My Week  – everything on Alex's plate this week, including Sam's.
 *   2. One bill – the Rivera house account for December, by person.
 *   3. Hats     – every role Alex holds, and where.
 */
import assert from "node:assert/strict";
import { sqlClient as sql } from "./client";

const WEEK_START = "2026-12-14T00:00:00-05:00";
const WEEK_END = "2026-12-21T00:00:00-05:00";

async function main() {
  const [alex] = await sql`select id from person where first_name = 'Alex' and last_name = 'Rivera'`;

  // 1. My Week: sessions where Alex, or a minor Alex is guardian of, is involved.
  //    Plus sessions open to Alex's groups that Alex has not joined.
  const myWeek = await sql`
    with me_and_mine as (
      select ${alex.id}::uuid as person_id, 'me' as whose
      union all
      select g.minor_person_id, 'dependent' from guardianship g
      where g.guardian_person_id = ${alex.id} and g.ended_at is null
    ),
    mine as (
      select ss.id, ss.title, ss.starts_at, ss.ends_at, ss.status, sp.name as space,
             p.first_name as who, sp2.role::text as role
      from session_participant sp2
      join me_and_mine m on m.person_id = sp2.person_id
      join person p on p.id = sp2.person_id
      join scheduled_session ss on ss.id = sp2.session_id
      join space sp on sp.id = ss.space_id
      where ss.starts_at >= ${WEEK_START} and ss.starts_at < ${WEEK_END}
        and sp2.status <> 'cancelled'
    ),
    open_to_me as (
      select distinct ss.id, ss.title, ss.starts_at, ss.ends_at, ss.status, sp.name as space,
             null::text as who, 'open' as role
      from scheduled_session ss
      join space sp on sp.id = ss.space_id
      join session_eligible_group eg on eg.session_id = ss.id
      join group_member gm on gm.group_id = eg.group_id and gm.person_id = ${alex.id}
      where ss.starts_at >= ${WEEK_START} and ss.starts_at < ${WEEK_END}
        and ss.id not in (select id from mine)
    )
    select * from mine union all select * from open_to_me
    order by starts_at, role`;

  console.log("\nMy Week — Alex Rivera, Dec 14–20 2026");
  for (const r of myWeek) {
    const t = new Date(r.starts_at).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" });
    console.log(`  ${t.padEnd(16)} ${r.title.padEnd(24)} ${String(r.who ?? "—").padEnd(6)} ${r.role.padEnd(12)} ${r.status}`);
  }
  const titles = myWeek.map((r) => `${r.title}|${r.who ?? ""}|${r.role}`);
  for (const want of ["Men's hockey|Alex|participant", "Old-Timers|Alex|participant", "Members' mixed skate|Alex|host",
    "Adult figure freestyle|Alex|participant", "Mites practice|Sam|participant"]) {
    assert.ok(titles.includes(want), `My Week is missing ${want}`);
  }
  assert.ok(!titles.some((t) => t.startsWith("Penn Charter")), "contract ice must not appear in Alex's week");

  // 2. One bill: December charges on the Rivera account, by person, plus the open balance.
  const bill = await sql`
    select coalesce(p.first_name || ' ' || p.last_name, '—') as for_person, c.description,
           c.quantity, c.amount_cents, c.channel, c.occurred_at
    from charge c
    join billing_account ba on ba.id = c.billing_account_id
    join household h on h.id = ba.household_id
    left join person p on p.id = c.person_id
    where h.name = 'Rivera household' and c.status = 'posted'
      and c.occurred_at >= '2026-12-01T00:00:00-05:00' and c.occurred_at < '2027-01-01T00:00:00-05:00'
    order by for_person, c.occurred_at`;
  const [bal] = await sql`
    select ba.name,
      (select coalesce(sum(amount_cents),0) from charge where billing_account_id = ba.id and status = 'posted')::int as charged,
      (select coalesce(sum(amount_cents),0) from payment where billing_account_id = ba.id and status = 'succeeded')::int as paid
    from billing_account ba join household h on h.id = ba.household_id where h.name = 'Rivera household'`;
  const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
  console.log(`\nOne bill — ${bal.name}, December 2026`);
  for (const r of bill) console.log(`  ${r.for_person.padEnd(16)} ${r.description.padEnd(34)} ${usd(r.amount_cents).padStart(9)}`);
  const decTotal = bill.reduce((n, r) => n + r.amount_cents, 0);
  console.log(`  ${"December total".padEnd(51)} ${usd(decTotal).padStart(9)}`);
  console.log(`  Balance owed (all time charged − paid): ${usd(bal.charged - bal.paid)}`);
  assert.equal(decTotal, 30000 + 1500 + 300 + 1200, "December total");
  assert.equal(bal.charged - bal.paid, decTotal, "November was paid in full, so balance = December");
  assert.ok(bill.some((r) => r.for_person === "Chris Lane"), "guest fee lands on the sponsor's bill");

  // Sam's Mites fee is split across both households' bills.
  const [split] = await sql`
    select count(distinct c.billing_account_id)::int as accounts, sum(c.amount_cents)::int as total
    from charge c join entitlement e on e.id = c.entitlement_id join offering o on o.id = e.offering_id
    where o.name = 'Mites 2026–27'`;
  assert.deepEqual(split, { accounts: 2, total: 60000 }, "Mites fee split across two households");
  const shares = await sql`
    select sum(billing_share_bp)::int as bp from household_member hm join person p on p.id = hm.person_id where p.first_name = 'Sam'`;
  assert.equal(shares[0].bp, 10000, "Sam's billing shares add to 100%");

  // 3. Hats: every role Alex holds.
  const hats = await sql`
    select rt.name as role, coalesce(g.name, 'Whole club') as scope
    from role_assignment ra join role_type rt on rt.id = ra.role_type_id left join person_group g on g.id = ra.scope_group_id
    where ra.person_id = ${alex.id} and (ra.ends_on is null or ra.ends_on >= current_date)
    order by rt.tier, rt.name`;
  console.log("\nAlex's hats");
  for (const h of hats) console.log(`  ${h.role.padEnd(14)} ${h.scope}`);
  assert.equal(hats.length, 7);

  console.log("\nAll acceptance checks passed.");
}

main().then(() => sql.end()).catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
