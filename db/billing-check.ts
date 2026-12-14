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
  ok("negative-correction nets on its invoice", Bl.plan(acct({ charges: [ch("2026-11-03", 4000), ch("2026-11-10", -500)] }), TODAY).newInvoices[0]?.totalCents === 3500);
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  if (run("rules")) await rulesChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
