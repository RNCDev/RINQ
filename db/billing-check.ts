/**
 * Checks for monthly invoices and the unpaid-balance rule (lib/billing.ts, lib/billing-data.ts):
 * the notice table, the pure rules (fixtures), catch-up against the database, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:billing:check [schema] [rules] [data] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";
import type * as B from "../lib/billing";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

/** The notice table exists with its unique index, and a standing change reads as a sentence. */
async function schemaChecks() {
  const cols = (await sql<{ c: string }[]>`select column_name c from information_schema.columns where table_name = 'billing_notice'`).map((r) => r.c);
  ok("billing_notice exists", ["billing_account_id", "kind", "day"].every((c) => cols.includes(c)), cols.join(","));
  const idx = await sql<{ d: string }[]>`select indexdef d from pg_indexes where tablename = 'billing_notice' and indexdef like '%UNIQUE%'`;
  ok("one notice per account, kind and day", idx.some((i) => /billing_account_id.*kind.*day/.test(i.d)), idx.map((i) => i.d).join(" | "));
  const { describe } = await import("../lib/roles-admin");
  ok("a standing change reads as a sentence", describe({ action: "billing.standing", before: null, after: { account: "Rivera house account", label: "Charging paused" } })
    === "Rivera house account: Charging paused");
}

/** The billing rules, from fixtures (no database). Billing day 1, half a season 91 days. */
async function rulesChecks() {
  const Bl = await import("../lib/billing");
  const ID = "3f2a9c1b-0000-4000-8000-000000000000";
  let n = 0;
  const ch = (day: string, cents: number, invoiceId: string | null = null): B.BillCharge => ({ id: `c${++n}`, day, at: new Date(`${day}T12:00:00Z`), cents, invoiceId });
  const acct = (o: Partial<B.AccountIn>): B.AccountIn => ({ id: ID, billingDay: 1, charges: [], payments: [], invoices: [], noticesSent: [], halfSeasonDays: 91, enforce: true, standing: "good", ...o });
  const TODAY = "2026-12-14";

  ok("billingDays", JSON.stringify(Bl.billingDays(1, "2026-10-15", "2026-12-14")) === JSON.stringify(["2026-11-01", "2026-12-01"]), JSON.stringify(Bl.billingDays(1, "2026-10-15", "2026-12-14")));
  {
    const a = ch("2026-11-03", 4000), b = ch("2026-11-20", 600), c = ch("2026-12-05", 300);
    const p = Bl.plan(acct({ charges: [a, b, c] }), TODAY);
    const inv = p.newInvoices[0];
    ok("invoice-period: one invoice for November", p.newInvoices.length === 1 && inv.number === "2026-12-3F2A9C1B" && inv.issuedOn === "2026-12-01" && inv.dueOn === "2026-12-15"
      && inv.periodStart === "2026-11-01" && inv.periodEnd === "2026-11-30" && inv.totalCents === 4600 && inv.chargeIds.join() === [a.id, b.id].join(), JSON.stringify(p.newInvoices));
    ok("invoice-period: this month's charge waits", !inv.chargeIds.includes(c.id));
    const again = Bl.plan(acct({
      charges: [a, b, c].map((x) => ({ ...x, invoiceId: inv.chargeIds.includes(x.id) ? "i1" : null })),
      invoices: [{ id: "i1", number: inv.number, issuedOn: inv.issuedOn, dueOn: inv.dueOn, totalCents: inv.totalCents }],
    }), TODAY);
    ok("idempotent: nothing new the second time", again.newInvoices.length === 0);
  }
  {
    const late = ch("2026-10-20", 1500);
    const p = Bl.plan(acct({
      charges: [ch("2026-10-05", 1000, "iNov"), ch("2026-11-05", 2000, "iDec"), late],
      invoices: [{ id: "iNov", number: "2026-11-3F2A9C1B", issuedOn: "2026-11-01", dueOn: "2026-11-15", totalCents: 1000 },
        { id: "iDec", number: "2026-12-3F2A9C1B", issuedOn: "2026-12-01", dueOn: "2026-12-15", totalCents: 2000 }],
      payments: [{ day: "2026-12-20", cents: 4500 }],
    }), "2027-01-05");
    ok("late-charge: goes on the next new invoice only", p.newInvoices.length === 1 && p.newInvoices[0].number === "2027-01-3F2A9C1B" && p.newInvoices[0].chargeIds.join() === late.id, JSON.stringify(p.newInvoices));
  }
  {
    const p = Bl.plan(acct({
      charges: [ch("2026-10-05", 4000, "i1"), ch("2026-11-05", 3000, "i2")],
      invoices: [{ id: "i1", number: "2026-11-3F2A9C1B", issuedOn: "2026-11-01", dueOn: "2026-11-15", totalCents: 4000 },
        { id: "i2", number: "2026-12-3F2A9C1B", issuedOn: "2026-12-01", dueOn: "2026-12-15", totalCents: 3000 }],
      payments: [{ day: "2026-12-02", cents: 5000 }],
    }), TODAY);
    const st = Object.fromEntries(p.statuses.map((x) => [x.number, `${x.status}:${x.paidCents}`]));
    ok("allocation: oldest invoice first", st["2026-11-3F2A9C1B"] === "paid:4000" && st["2026-12-3F2A9C1B"] === "partially_paid:1000", JSON.stringify(st));
  }
  ok("good: nothing overdue", Bl.plan(acct({ charges: [ch("2026-12-05", 600)] }), TODAY).standing === "good");
  {
    const p = Bl.plan(acct({ charges: [ch("2026-10-10", 1500)] }), TODAY);
    ok("reminded: an October charge unpaid in December", p.standing === "reminded" && p.standingSince === "2026-11-16", `${p.standing} since ${p.standingSince}`);
  }
  ok("paused: a charge 100 days old", Bl.plan(acct({ charges: [ch("2026-09-05", 12000)] }), TODAY).standing === "charging_blocked");
  ok("not-enforced: reminded instead", Bl.plan(acct({ charges: [ch("2026-09-05", 12000)], enforce: false }), TODAY).standing === "reminded");
  ok("pay-restores: paid in full is good", Bl.plan(acct({ charges: [ch("2026-09-05", 12000)], payments: [{ day: "2026-12-13", cents: 12000 }], standing: "charging_blocked" }), TODAY).standing === "good");
  ok("closed stays closed", Bl.plan(acct({ charges: [ch("2026-09-05", 12000)], standing: "closed" }), TODAY).standing === "closed");
  {
    const p = Bl.plan(acct({ charges: [ch("2026-09-05", 12000)] }), TODAY);
    const rem = p.notices.filter((x) => x.kind === "reminder").map((x) => x.day);
    const paused = p.notices.filter((x) => x.kind === "paused").map((x) => x.day);
    ok("replay: reminders on their own days", JSON.stringify(rem) === JSON.stringify(["2026-10-16", "2026-11-01", "2026-12-01"]), JSON.stringify(rem));
    ok("replay: the pause notice on the day it began", JSON.stringify(paused) === JSON.stringify(["2026-12-06"]) && p.standingSince === "2026-12-06", `${JSON.stringify(paused)} ${p.standingSince}`);
    const again = Bl.plan(acct({ charges: [ch("2026-09-05", 12000)], noticesSent: p.notices.map((x) => ({ kind: x.kind, day: x.day })) }), TODAY);
    ok("no-repeat: nothing sent twice", again.notices.length === 0);
    const first = p.notices.find((x) => x.day === "2026-10-16")!;
    ok("reminder-text names the invoice, amount and due date", first.text.includes("2026-10-3F2A9C1B") && first.text.includes("$120.00") && first.text.includes("Oct 15"), first.text);
    ok("pause text", p.notices.find((x) => x.kind === "paused")!.text.startsWith("Charging to your house account is paused: a charge from Sep 5 is still unpaid after half a season."),
      p.notices.find((x) => x.kind === "paused")!.text);
  }
  {
    const p = Bl.plan(acct({ charges: [ch("2026-12-01", 2000)], payments: [{ day: "2026-12-02", cents: 2000 }] }), "2027-01-20");
    ok("paid before the reminder: no reminder", p.notices.length === 0 && p.standing === "good");
  }
  {
    // Review 2: paid before the catch-up ran: the reminders are recorded but not sent.
    const p = Bl.plan(acct({
      charges: [ch("2026-08-20", 5000, "iSep")],
      invoices: [{ id: "iSep", number: "2026-09-3F2A9C1B", issuedOn: "2026-09-01", dueOn: "2026-09-15", totalCents: 5000 }],
      payments: [{ day: "2026-12-10", cents: 5000 }],
    }), TODAY);
    ok("paid-since: past reminders are recorded, not sent", p.standing === "good" && p.notices.length > 0 && p.notices.every((x) => !x.send), JSON.stringify(p.notices.map((x) => [x.day, x.send])));
    const owed = Bl.plan(acct({ charges: [ch("2026-10-10", 1500)] }), TODAY);
    ok("still owed: reminders are sent", owed.notices.length > 0 && owed.notices.every((x) => x.send));
  }
  {
    // Review 3: a charge back-dated into a month with no invoice waits for the next billing day.
    const p = Bl.plan(acct({
      charges: [ch("2026-11-10", 5000, "iDec"), ch("2026-10-05", 2000)],
      invoices: [{ id: "iDec", number: "2026-12-3F2A9C1B", issuedOn: "2026-12-01", dueOn: "2026-12-15", totalCents: 5000 }],
      payments: [{ day: "2026-12-10", cents: 5000 }],
    }), TODAY);
    ok("late-charge: no invoice issued back in time", p.newInvoices.length === 0 && p.notices.length === 0 && p.standing === "good", JSON.stringify(p.newInvoices));
  }
  {
    // Review 4: a credit invoice pays the older open one.
    const p = Bl.plan(acct({
      charges: [ch("2026-10-05", 10000, "iNov"), ch("2026-11-03", -10000, "iDec")],
      invoices: [{ id: "iNov", number: "2026-11-3F2A9C1B", issuedOn: "2026-11-01", dueOn: "2026-11-15", totalCents: 10000 },
        { id: "iDec", number: "2026-12-3F2A9C1B", issuedOn: "2026-12-01", dueOn: "2026-12-15", totalCents: -10000 }],
    }), TODAY);
    const st = Object.fromEntries(p.statuses.map((x) => [x.number, x.status]));
    ok("credit: a later credit clears the older invoice", st["2026-11-3F2A9C1B"] === "paid" && p.standing === "good", `${JSON.stringify(st)} ${p.standing}`);
  }
  {
    // Review 6: years of good history plan quickly.
    const charges = Array.from({ length: 1500 }, (_, i) => ch(Bl.billingDays(1, "2022-01-01", "2026-12-01")[i % 59].replace(/-01$/, "-05"), 500));
    const payments = charges.map((c) => ({ day: c.day.replace(/-05$/, "-06"), cents: 500 }));
    const t = Date.now();
    Bl.plan(acct({ charges, payments }), TODAY);
    ok("speed: five years of history in under 300 ms", Date.now() - t < 300, `${Date.now() - t} ms`);
  }
  ok("negative-correction nets on its invoice", Bl.plan(acct({ charges: [ch("2026-11-03", 4000), ch("2026-11-10", -500)] }), TODAY).newInvoices[0]?.totalCents === 3500);
}

/** Catch-up against the database. Throwaway household, accounts and offerings, cleaned up. */
async function dataChecks() {
  const D = await import("../lib/billing-data");
  const { payBalanceFor, registerPerson } = await import("../lib/commerce");
  const { listPersonas } = await import("../lib/personas");
  const { can } = await import("../lib/rbac");
  const [{ org }] = await sql<{ org: string }[]>`select id org from organization order by created_at limit 1`;
  const TAG = "Billing Check";
  const cleanup = async () => {
    const accts = (await sql<{ id: string }[]>`select id from billing_account where name like ${TAG + "%"}`).map((r) => r.id);
    const people = (await sql<{ id: string }[]>`select id from person where last_name = ${TAG}`).map((r) => r.id);
    const offers = (await sql<{ id: string }[]>`select id from offering where name like ${TAG + "%"}`).map((r) => r.id);
    await sql`delete from message where conversation_id in (select id from conversation where person_id = any(${people}::uuid[]))`;
    await sql`delete from conversation_read where person_id = any(${people}::uuid[])`;
    await sql`delete from conversation where person_id = any(${people}::uuid[])`;
    await sql`delete from billing_notice where billing_account_id = any(${accts}::uuid[])`;
    await sql`update charge set invoice_id = null where billing_account_id = any(${accts}::uuid[])`;
    await sql`update payment set invoice_id = null where billing_account_id = any(${accts}::uuid[])`;
    await sql`delete from invoice where billing_account_id = any(${accts}::uuid[])`;
    await sql`delete from charge where billing_account_id = any(${accts}::uuid[]) or offering_id = any(${offers}::uuid[])`;
    await sql`delete from payment where billing_account_id = any(${accts}::uuid[])`;
    await sql`delete from entitlement where offering_id = any(${offers}::uuid[]) or holder_person_id = any(${people}::uuid[])`;
    await sql`delete from price where offering_id = any(${offers}::uuid[])`;
    await sql`delete from offering where id = any(${offers}::uuid[])`;
    await sql`delete from audit_event where action = 'billing.standing' and after->>'account' like ${TAG + "%"}`;
    const hh = (await sql<{ id: string }[]>`select household_id id from billing_account where id = any(${accts}::uuid[]) and household_id is not null
      union select id from household where primary_person_id = any(${people}::uuid[]) or name like ${TAG + "%"}`).map((r) => r.id);
    const ext = (await sql<{ id: string }[]>`select external_org_id id from billing_account where id = any(${accts}::uuid[]) and external_org_id is not null`).map((r) => r.id);
    await sql`delete from billing_account where id = any(${accts}::uuid[])`;
    await sql`delete from household_member where household_id = any(${hh}::uuid[])`;
    await sql`delete from household where id = any(${hh}::uuid[])`;
    await sql`delete from external_org where id = any(${ext}::uuid[])`;
    await sql`delete from person where id = any(${people}::uuid[])`;
  };
  await cleanup();
  try {
    const [me] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name, date_of_birth) values (${org}, 'Pat', ${TAG}, '1980-01-01') returning id`;
    const [kid] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name, date_of_birth) values (${org}, 'Kit', ${TAG}, '2015-01-01') returning id`;
    const [hh] = await sql<{ id: string }[]>`insert into household (organization_id, name, primary_person_id) values (${org}, ${TAG + " household"}, ${me.id}) returning id`;
    await sql`insert into household_member (organization_id, household_id, person_id, relationship, can_charge) values (${org}, ${hh.id}, ${me.id}, 'adult', true), (${org}, ${hh.id}, ${kid.id}, 'dependent', false)`;
    const [acct] = await sql<{ id: string }[]>`insert into billing_account (organization_id, household_id, name) values (${org}, ${hh.id}, ${TAG + " house account"}) returning id`;
    const [ext] = await sql<{ id: string }[]>`insert into external_org (organization_id, name) values (${org}, ${TAG + " school"}) returning id`;
    const [outside] = await sql<{ id: string }[]>`insert into billing_account (organization_id, external_org_id, name) values (${org}, ${ext.id}, ${TAG + " contract"}) returning id`;
    const charge = (a: string, daysAgo: number, cents: number, what: string) => sql`insert into charge (organization_id, billing_account_id, description, unit_amount_cents, amount_cents, occurred_at)
      values (${org}, ${a}, ${what}, ${cents}, ${cents}, now() - make_interval(days => ${daysAgo}))`;
    await charge(acct.id, 100, 12000, "Pro shop: skates");
    await charge(acct.id, 5, 600, "Snack bar: hot chocolate");
    await charge(outside.id, 70, 50000, "Ice: Tuesday 4–5");

    const counts = async () => JSON.stringify((await sql`select
      (select count(*) from invoice where billing_account_id in (${acct.id}, ${outside.id}))::int i,
      (select count(*) from billing_notice where billing_account_id in (${acct.id}, ${outside.id}))::int n,
      (select count(*) from message m join conversation c on c.id = m.conversation_id where c.person_id = ${me.id})::int m`)[0]);
    await D.catchUp(org);
    const first = await counts();
    const linked = await sql<{ n: number; twice: number }[]>`select count(*) filter (where invoice_id is null and occurred_at < date_trunc('month', now()))::int n, 0 as twice from charge where billing_account_id = ${acct.id}`;
    ok("every charge before this month's billing day is on an invoice", linked[0].n === 0);
    await D.catchUp(org);
    ok("idempotent: a second catch-up adds nothing", (await counts()) === first, `${first} vs ${await counts()}`);
    await Promise.all([D.catchUp(org), D.catchUp(org)]);
    ok("concurrent: two at once add nothing", (await counts()) === first);
    const many = await Promise.race([Promise.all(Array.from({ length: 8 }, () => D.catchUp(org))).then(() => "done"), new Promise((r) => setTimeout(() => r("hung"), 15000))]);
    ok("concurrent: eight at once finish (more than the pool)", many === "done", String(many));
    const [{ future: futureMsgs }] = await sql<{ future: number }[]>`select count(*)::int future from message where created_at > now()`;
    ok("no message is stamped later than now", futureMsgs === 0, String(futureMsgs));

    const [st] = await sql<{ s: string; o: string }[]>`select standing::text s, (select standing::text from billing_account where id = ${outside.id}) o from billing_account where id = ${acct.id}`;
    ok("a 100-day charge pauses charging", st.s === "charging_blocked", st.s);
    ok("no-recipient: the outside org's account is billed and reminded", st.o === "reminded" && (await sql`select 1 from invoice where billing_account_id = ${outside.id}`).length > 0, st.o);
    const msgs = await sql<{ body: string; at: Date }[]>`select m.body, m.created_at at from message m join conversation c on c.id = m.conversation_id where c.person_id = ${me.id} order by m.created_at`;
    ok("reminders are back-dated in the office thread", msgs.filter((m) => m.body.startsWith("Your house account has")).length >= 2 && new Date(msgs[0].at).getTime() < Date.now() - 20 * 86400000, `${msgs.length}`);
    ok("one pause message", msgs.filter((m) => m.body.startsWith("Charging to your house account is paused")).length === 1);
    const [{ kidMsgs }] = await sql<{ kidMsgs: number }[]>`select count(*)::int "kidMsgs" from conversation where person_id = ${kid.id}`;
    ok("the child who can't charge gets nothing", kidMsgs === 0);
    const [{ audits }] = await sql<{ audits: number }[]>`select count(*)::int audits from audit_event where action = 'billing.standing' and after->>'account' = ${TAG + " house account"}`;
    ok("the standing change is logged", audits >= 1);

    const view = await D.accountBilling(me.id);
    ok("accountBilling: paused with a reason", view?.standing === "charging_blocked" && view.reason.includes("still unpaid after half a season") && view.lastReminder !== null && view.invoices.length >= 1, JSON.stringify(view && { s: view.standing, r: view.reason }));
    const inv = view!.invoices[0];
    const detail = await D.invoiceFor(me.id, inv.number);
    ok("invoiceFor: lines and total", detail !== null && detail.lines.length >= 1 && detail.invoice.totalCents === inv.totalCents);
    const { personas } = await listPersonas();
    const stranger = personas.find((p) => p.personId)!.personId!;
    ok("invoiceFor: another household's invoice is refused", (await D.invoiceFor(stranger, inv.number)) === null);

    const [paid] = await sql<{ id: string }[]>`insert into offering (organization_id, kind, name, details) values (${org}, 'program_registration', ${TAG + " clinic"}, '{"demo": true, "closesDays": 10}'::jsonb) returning id`;
    await sql`insert into price (organization_id, offering_id, label, amount_cents) values (${org}, ${paid.id}, 'Season', 5000)`;
    const [free] = await sql<{ id: string }[]>`insert into offering (organization_id, kind, name, details) values (${org}, 'program_registration', ${TAG + " open house"}, '{"demo": true, "closesDays": 10}'::jsonb) returning id`;
    await sql`insert into price (organization_id, offering_id, label, amount_cents) values (${org}, ${free.id}, 'Free', 0)`;
    ok("registering for a paid program while paused is refused", (await registerPerson(me.id, me.id, paid.id)) === "paused");
    ok("a free one still works", (await registerPerson(me.id, me.id, free.id)) === "ok");

    await payBalanceFor(me.id);
    const after = await D.accountBilling(me.id);
    ok("pay-restores: good standing straight away", after?.standing === "good" && after.invoices.every((i) => i.status === "paid"), JSON.stringify(after?.invoices.map((i) => i.status)));
    const [{ future }] = await sql<{ future: number }[]>`select count(*)::int future from billing_notice where billing_account_id = ${acct.id} and day > current_date`;
    ok("pay-restores: no notice dated after today", future === 0);
    ok("registering works again", (await registerPerson(me.id, me.id, paid.id)) === "ok");

    const admin = (await sql<{ admin: string }[]>`select ra.person_id admin from role_assignment ra join role_type rt on rt.id = ra.role_type_id
      where rt.key = 'club_admin' and ra.scope_group_id is null limit 1`)[0].admin;
    let other: string | null = null;
    for (const p of personas) if (p.personId && !(await can(p.personId, "accounts.view"))) { other = p.personId; break; }
    ok("aging: null without See house accounts", other !== null && (await D.aging(other)) === null);
    const ag = await D.aging(admin);
    const row = ag?.rows.find((r) => r.account === TAG + " contract");
    ok("aging: the outside org's 70-day charge is past due", row !== undefined && row.balanceCents === 50000 && row.d31_60 + row.d1_30 + row.d61_90 === 50000, JSON.stringify(row));

    ok("halfOf: in season", D.halfOf([{ startsOn: "2026-10-01", endsOn: "2027-03-31" }], "2026-12-14") === 91);
    ok("halfOf: summer uses the latest season", D.halfOf([{ startsOn: "2026-10-01", endsOn: "2027-03-31" }, { startsOn: "2025-10-01", endsOn: "2026-03-31" }], "2027-07-10") === 91);
    ok("halfOf: a short spring season", D.halfOf([{ startsOn: "2027-04-01", endsOn: "2027-06-30" }], "2027-05-01") === 45);
    ok("halfOf: no seasons", D.halfOf([], "2026-12-14") === 91);
  } finally {
    await cleanup();
  }
}

async function resetChecks() {
  const { loadDemo } = await import("../lib/demo-data");
  const { listPersonas } = await import("../lib/personas");
  const state = async () => {
    const { personas } = await listPersonas();
    const ids = personas.map((p) => p.personId).filter((x): x is string => Boolean(x));
    const rows = [];
    for (const pid of ids) {
      const [a] = await sql<{ id: string; standing: string; balance: number }[]>`
        select ba.id, ba.standing::text standing,
          ((select coalesce(sum(amount_cents), 0) from charge where billing_account_id = ba.id and status = 'posted')
           - (select coalesce(sum(amount_cents), 0) from payment where billing_account_id = ba.id and status = 'succeeded'))::int balance
        from household_member hm join billing_account ba on ba.household_id = hm.household_id where hm.person_id = ${pid} order by ba.created_at limit 1`;
      rows.push({ pid, ...a });
    }
    const [c] = await sql<{ i: number; n: number; m: number; loose: number }[]>`select
      (select count(*) from invoice)::int i, (select count(*) from billing_notice)::int n, (select count(*) from message)::int m,
      (select count(*) from charge c join billing_account ba on ba.id = c.billing_account_id and ba.policy = 'credit'
        where c.status = 'posted' and c.invoice_id is null and c.occurred_at < date_trunc('month', now()))::int loose`;
    return { rows, c };
  };
  await loadDemo();
  const one = await state();
  const want = ["good", "reminded", "charging_blocked"];
  ok("personas cycle good, reminded, paused", one.rows.every((r, i) => r.standing === want[i % 3]), JSON.stringify(one.rows.map((r) => r.standing)));
  ok("every persona owes something", one.rows.every((r) => r.balance > 0), JSON.stringify(one.rows.map((r) => r.balance)));
  ok("invoices exist and every charge before this month is on one", one.c.i > 0 && one.c.loose === 0, JSON.stringify(one.c));
  const paused = one.rows[2];
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int n from message m join conversation c on c.id = m.conversation_id
    where c.person_id = ${paused.pid} and m.body like 'Charging to your house account is paused%'`;
  ok("the paused persona has the pause message", n === 1, String(n));
  await loadDemo();
  const two = await state();
  ok("a second reset gives the same counts", JSON.stringify(two.c) === JSON.stringify(one.c) && JSON.stringify(two.rows.map((r) => r.standing)) === JSON.stringify(one.rows.map((r) => r.standing)), `${JSON.stringify(one.c)} vs ${JSON.stringify(two.c)}`);
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  if (run("rules")) await rulesChecks();
  if (run("data")) await dataChecks();
  if (run("reset")) await resetChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
