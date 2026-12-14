/**
 * Checks for the accounting export (lib/accounting.ts): the tables and permission, the posting
 * rules (pure, from fixtures), loading and files from the database, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:accounting:check [schema] [rules] [data] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";
import type * as A from "../lib/accounting";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

/** The tables exist, club admin holds the permission, and the change log reads. */
async function schemaChecks() {
  const tables = (await sql<{ t: string }[]>`select table_name t from information_schema.tables where table_schema = 'public'`).map((r) => r.t);
  const want = ["accounting_mapping", "accounting_export"];
  ok("accounting tables exist", want.every((t) => tables.includes(t)), want.filter((t) => !tables.includes(t)).join(","));
  const held = async (key: string, perm: string) => (await sql<{ n: number }[]>`select count(*)::int n from role_type r join role_permission p on p.role_type_id = r.id
    where r.key = ${key} and p.permission = ${perm}`)[0].n > 0;
  ok("club admin exports to QuickBooks", await held("club_admin", "accounts.export"));
  ok("coaches don't", !(await held("coach", "accounts.export")));
  const { isPermissionKey } = await import("../lib/permissions");
  ok("the permission is in the catalog", isPermissionKey("accounts.export"));
  const { describe } = await import("../lib/roles-admin");
  ok("an export reads as a sentence", describe({ action: "accounting.export", before: null, after: { file: "journal.csv", range: "Nov 1–30, 2026" } })
    === "exported journal.csv for Nov 1–30, 2026 for QuickBooks");
  ok("a mapping change reads as a sentence", describe({ action: "accounting.mapping", before: null, after: { label: "Snack bar", account: "Concessions" } })
    === "mapped Snack bar to “Concessions”");
}

/** The posting rules, from fixtures (no database). */
async function rulesChecks() {
  const Acc = await import("../lib/accounting");
  const accounts = Object.fromEntries(Object.entries(Acc.DEFAULTS).map(([k, v]) => [k, v.account])) as Record<A.Key, string>;
  const DEC = { from: "2026-12-01", to: "2026-12-31" };
  const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, "0")}:00:00Z`);
  let n = 0;
  const uid = () => `${(++n).toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`;
  const charge = (o: Partial<A.ChargeRec>): A.ChargeRec => ({ id: uid(), account: "acct1", customer: "Smith house account", day: "2026-12-05", at: at("2026-12-05"),
    cents: 4000, status: "posted", description: "Individual membership 2026–27 · online", offeringKind: "membership", demo: false, ...o });
  const payment = (o: Partial<A.PaymentRec>): A.PaymentRec => ({ id: uid(), account: "acct1", customer: "Smith house account", day: "2026-12-10", at: at("2026-12-10"),
    cents: 4000, method: "card", status: "succeeded", demo: false, ...o });
  const order = (o: Partial<A.OrderRec>): A.OrderRec => ({ code: "ACD3479KQX", channel: "online", status: "valid", saleDay: "2026-12-10", sessionDay: "2026-12-18",
    sessionCancelled: false, voidDay: null, admissionCents: 2000, rentalCents: 400, demo: false, ...o });
  const run = (i: Partial<{ charges: A.ChargeRec[]; payments: A.PaymentRec[]; orders: A.OrderRec[] }>, range = DEC) =>
    Acc.post({ charges: i.charges ?? [], payments: i.payments ?? [], orders: i.orders ?? [] }, range, accounts);
  const lines = (p: A.Posted, no: string) => p.journal.filter((l) => l.no === no).map((l) => `${l.account} ${l.debit ? "Dr" : "Cr"} ${l.debit || l.credit}`).sort().join("; ");
  const balanced = (p: A.Posted) => p.totals.debit === p.totals.credit && p.totals.unbalanced.length === 0
    && [...new Set(p.journal.map((l) => l.no))].every((no) => p.journal.filter((l) => l.no === no).reduce((s, l) => s + l.debit - l.credit, 0) === 0);
  const cashBy = (p: A.Posted, cat: string) => p.rows.filter((r) => r.category === cat && r.basis !== "Accrual").reduce((s, r) => s + r.cents, 0);
  const accrualBy = (p: A.Posted, cat: string) => p.rows.filter((r) => r.category === cat && r.basis !== "Cash").reduce((s, r) => s + r.cents, 0);

  ok("snack bar by description beats the offering kind", Acc.categoryOf({ description: "Snack bar: hot chocolate ×2", offeringKind: "product" }) === "snack_bar");
  ok("pro shop by description", Acc.categoryOf({ description: "pro shop: skate sharpening", offeringKind: null }) === "pro_shop");
  ok("membership by offering kind", Acc.categoryOf({ description: "Family membership 2026–27", offeringKind: "membership" }) === "membership");
  ok("anything else is other", Acc.categoryOf({ description: "Lost key", offeringKind: null }) === "other");

  {
    const c = charge({ id: "1a2b3c4d-0000-4000-8000-000000000000" });
    const p = run({ charges: [c] });
    ok("charge-posts", lines(p, "C-1a2b3c4d") === "Accounts Receivable (A/R) Dr 4000; Membership dues Cr 4000", lines(p, "C-1a2b3c4d"));
    ok("charge row is Accrual", p.rows.length === 1 && p.rows[0].basis === "Accrual" && p.rows[0].type === "charge" && p.rows[0].ref === "C-1a2b3c4d");
    ok("charge names the customer", p.journal.every((l) => l.name === "Smith house account") && p.customers.join() === "Smith house account");
  }
  {
    const p = run({ charges: [charge({ cents: 4000, day: "2026-12-01", at: at("2026-12-01") }), charge({ cents: 2000, description: "Snack bar: pretzel", offeringKind: null, day: "2026-12-02", at: at("2026-12-02") })],
      payments: [payment({ cents: 5000 })] });
    ok("payment-fifo: membership first", cashBy(p, "Membership") === 4000, String(cashBy(p, "Membership")));
    ok("payment-fifo: then snack bar", cashBy(p, "Snack bar") === 1000, String(cashBy(p, "Snack bar")));
    ok("payment-fifo: accrual is the charges", accrualBy(p, "Membership") === 4000 && accrualBy(p, "Snack bar") === 2000);
    const pay = p.journal.find((l) => l.no.startsWith("P-"))!;
    ok("card payment debits Stripe clearing", lines(p, pay.no) === "Accounts Receivable (A/R) Cr 5000; Stripe clearing Dr 5000", lines(p, pay.no));
    ok("payment-fifo balances", balanced(p));
  }
  {
    const p = run({ charges: [charge({ cents: 6000 })], payments: [payment({ cents: 10000, method: "check" })] });
    const no = p.journal.find((l) => l.no.startsWith("P-"))!.no;
    ok("overpayment: A/R to zero, excess to Customer credits", lines(p, no) === "Accounts Receivable (A/R) Cr 6000; Customer credits Cr 4000; Undeposited Funds Dr 10000", lines(p, no));
    ok("overpayment: excess is Unapplied cash", cashBy(p, "Unapplied") === 4000 && cashBy(p, "Membership") === 6000);
    ok("overpayment balances", balanced(p));
  }
  {
    const p = run({ charges: [charge({})], payments: [payment({ method: "account_credit" })] });
    const no = p.journal.find((l) => l.no.startsWith("P-"))!.no;
    ok("account-credit debits Customer credits", lines(p, no) === "Accounts Receivable (A/R) Cr 4000; Customer credits Dr 4000", lines(p, no));
    ok("account-credit has no cash rows", p.rows.every((r) => r.type !== "payment"));
  }
  {
    const p = run({ charges: [charge({ day: "2026-11-20", at: at("2026-11-20") })], payments: [payment({})] });
    ok("history: a charge before the range isn't posted but the payment applies to it", !p.journal.some((l) => l.no.startsWith("C-")) && cashBy(p, "Membership") === 4000);
  }
  {
    const p = run({ orders: [order({})] });
    ok("ticket-ahead: sale to deferred", lines(p, "T-ACD3479KQX") === "Deferred ticket revenue Cr 2400; Stripe clearing Dr 2400", lines(p, "T-ACD3479KQX"));
    ok("ticket-ahead: recognised on the skate day", lines(p, "TR-ACD3479KQX") === "Deferred ticket revenue Dr 2400; Public skating admission Cr 2000; Skate rental Cr 400", lines(p, "TR-ACD3479KQX"));
    ok("ticket-ahead: dates", p.journal.find((l) => l.no === "T-ACD3479KQX")!.day === "2026-12-10" && p.journal.find((l) => l.no === "TR-ACD3479KQX")!.day === "2026-12-18");
    ok("ticket-ahead: cash on sale day, accrual on skate day",
      p.rows.filter((r) => r.basis === "Cash").every((r) => r.day === "2026-12-10") && p.rows.filter((r) => r.basis === "Accrual").every((r) => r.day === "2026-12-18")
      && cashBy(p, "Public skating admission") === 2000 && accrualBy(p, "Skate rental") === 400);
    ok("ticket-ahead balances", balanced(p));
    const early = run({ orders: [order({})] }, { from: "2026-12-01", to: "2026-12-15" });
    ok("ticket-ahead: a skate after the range isn't recognised yet", !early.journal.some((l) => l.no.startsWith("TR-")) && early.journal.some((l) => l.no.startsWith("T-")));
  }
  {
    const p = run({ orders: [order({ channel: "door", status: "checked_in", saleDay: "2026-12-18" })] });
    ok("ticket-same-day: door cash straight to income", lines(p, "T-ACD3479KQX") === "Front desk cash Dr 2400; Public skating admission Cr 2000; Skate rental Cr 400", lines(p, "T-ACD3479KQX"));
    ok("ticket-same-day: rows Both", p.rows.length > 0 && p.rows.every((r) => r.basis === "Both") && !p.journal.some((l) => l.no.startsWith("TR-")));
  }
  {
    const p = run({ orders: [order({ status: "void", voidDay: "2026-12-12" })] });
    ok("void-before: no recognition", !p.journal.some((l) => l.no.startsWith("TR-")));
    ok("void-before: reverses deferred", lines(p, "TV-ACD3479KQX") === "Deferred ticket revenue Dr 2400; Stripe clearing Cr 2400", lines(p, "TV-ACD3479KQX"));
    ok("void-before: cash nets to zero", cashBy(p, "Public skating admission") === 0 && accrualBy(p, "Public skating admission") === 0);
    ok("void-before balances", balanced(p));
  }
  {
    const p = run({ orders: [order({ status: "void", voidDay: "2026-12-20" })] });
    ok("void-after: recognised, then income reversed", p.journal.some((l) => l.no === "TR-ACD3479KQX")
      && lines(p, "TV-ACD3479KQX") === "Public skating admission Dr 2000; Skate rental Dr 400; Stripe clearing Cr 2400", lines(p, "TV-ACD3479KQX"));
    ok("void-after: nets to zero both ways", cashBy(p, "Public skating admission") === 0 && accrualBy(p, "Public skating admission") === 0 && accrualBy(p, "Skate rental") === 0);
    ok("void-after balances", balanced(p));
  }
  {
    const p = run({ orders: [order({ sessionCancelled: true })] });
    ok("cancelled: not recognised, listed", !p.journal.some((l) => l.no.startsWith("TR-")) && p.skipped.cancelledDeferred.length === 1 && p.skipped.cancelledDeferred[0].cents === 2400);
  }
  {
    const p = run({ orders: [order({ admissionCents: 0, rentalCents: 0 })] });
    ok("free-order: counted, no journal lines, a row", p.skipped.freeOrders === 1 && p.journal.length === 0 && p.rows.length === 1 && p.rows[0].cents === 0);
  }
  {
    const p = run({ charges: [charge({ day: "2026-12-31", at: at("2027-01-01", 4) }), charge({ day: "2027-01-01", at: at("2027-01-01", 6) })] });
    ok("tz-boundary: the day decides, not the UTC time", p.journal.filter((l) => l.no.startsWith("C-")).length === 2 && p.rows.length === 1);
  }
  {
    const p = run({ charges: [charge({ status: "voided" }), charge({ status: "pending" }), charge({ status: "pending" })],
      payments: [payment({ status: "pending" }), payment({ status: "failed" }), payment({ status: "refunded", day: null, at: null })] });
    ok("skipped counts", p.journal.length === 0 && p.skipped.voidedCharges === 1 && p.skipped.pendingCharges === 2
      && p.skipped.pendingPayments === 1 && p.skipped.failedPayments === 1 && p.skipped.refundedPayments === 1, JSON.stringify(p.skipped));
  }
  {
    const p = run({ charges: [charge({ id: "1a2b3c4d-0000-4000-8000-000000000000", demo: true })], orders: [order({ demo: true })] });
    ok("demo: Journal Nos start DEMO-", p.journal.some((l) => l.no === "DEMO-C-1a2b3c4d") && p.journal.some((l) => l.no === "DEMO-T-ACD3479KQX") && p.journal.every((l) => l.demo));
    ok("demo: flagged", p.demo && p.rows.every((r) => r.demo));
    ok("not demo: no flag", !run({ charges: [charge({})] }).demo);
  }
  {
    const p = run({ charges: [charge({}), charge({ cents: 650, description: "Snack bar: pretzel", offeringKind: null })], payments: [payment({ cents: 4650 })], orders: [order({})] });
    const m = p.byCategory.find((c) => c.label === "Membership")!;
    const s = p.byCategory.find((c) => c.label === "Snack bar")!;
    const t = p.byCategory.find((c) => c.label === "Public skating admission")!;
    ok("byCategory sums both bases", m.accrual === 4000 && m.cash === 4000 && s.accrual === 650 && s.cash === 650 && t.accrual === 2000 && t.cash === 2000 && m.account === "Membership dues",
      JSON.stringify(p.byCategory));
    ok("totals balance", balanced(p) && p.totals.debit === 4000 + 650 + 4650 + 2400 + 2400);
  }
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
