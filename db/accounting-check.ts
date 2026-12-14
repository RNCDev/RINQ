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
    cents: 4000, status: "posted", description: "Individual membership 2026–27 · online", offeringKind: "membership", channel: "online", demo: false, ...o });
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
  ok("snack bar by channel beats the offering kind", Acc.categoryOf({ description: "Hot chocolate", offeringKind: "product", channel: "snack_bar" }) === "snack_bar");
  ok("pro shop by channel", Acc.categoryOf({ description: "Skate sharpening", offeringKind: null, channel: "pro_shop" }) === "pro_shop");
  ok("anything else is other", Acc.categoryOf({ description: "Lost key", offeringKind: null }) === "other");

  {
    const c = charge({ id: "1a2b3c4d-0000-4000-8000-000000000000" });
    const p = run({ charges: [c] });
    ok("charge-posts", lines(p, "C-1a2b3c4d0000") === "Accounts Receivable (A/R) Dr 4000; Membership dues Cr 4000", lines(p, "C-1a2b3c4d0000"));
    ok("charge row is Accrual", p.rows.length === 1 && p.rows[0].basis === "Accrual" && p.rows[0].type === "charge" && p.rows[0].ref === "C-1a2b3c4d0000");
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
    const p = run({ charges: [charge({ cents: 5000, day: "2026-12-01", at: at("2026-12-01") }), charge({ id: "c2c2c2c2-0000-4000-8000-000000000000", cents: 2000, description: "Snack bar: pretzel", offeringKind: null, day: "2026-12-03", at: at("2026-12-03") })],
      payments: [payment({ cents: 6000, day: "2026-12-02", at: at("2026-12-02") }), payment({ cents: 1000, day: "2026-12-04", at: at("2026-12-04") })] });
    const net = (acct: string) => p.journal.filter((l) => l.account === acct).reduce((s, l) => s + l.debit - l.credit, 0);
    ok("credit-used: a later charge uses the credit", lines(p, "CA-c2c2c2c20000") === "Accounts Receivable (A/R) Cr 1000; Customer credits Dr 1000", lines(p, "CA-c2c2c2c20000"));
    ok("credit-used: A/R and Customer credits both end at zero", net("Accounts Receivable (A/R)") === 0 && net("Customer credits") === 0, `${net("Accounts Receivable (A/R)")}/${net("Customer credits")}`);
    ok("credit-used: Unapplied cash moves to the charge's category", cashBy(p, "Unapplied") === 0 && cashBy(p, "Snack bar") === 2000 && cashBy(p, "Membership") === 5000,
      `${cashBy(p, "Unapplied")}/${cashBy(p, "Snack bar")}/${cashBy(p, "Membership")}`);
    ok("credit-used balances", balanced(p));
  }
  {
    const p = run({ charges: [charge({ id: "1a2b3c4d-5e6f-4000-8000-000000000000" })] });
    ok("journal numbers use 12 characters of the id", p.journal.every((l) => l.no === "C-1a2b3c4d5e6f"), p.journal[0]?.no);
  }
  {
    const p = run({ charges: [charge({ cents: 3000, day: "2026-12-01", at: at("2026-12-01") }), charge({ cents: 2000, description: "Snack bar: pretzel", offeringKind: null, demo: true, day: "2026-12-02", at: at("2026-12-02") })],
      payments: [payment({ cents: 2000, demo: true })] });
    ok("demo money pays demo charges, not real ones", cashBy(p, "Snack bar") === 2000 && cashBy(p, "Membership") === 0, `${cashBy(p, "Snack bar")}/${cashBy(p, "Membership")}`);
  }
  {
    const p = run({ payments: [payment({ status: "succeeded", day: null, at: null })] });
    ok("a succeeded payment with no date is counted as left out", p.skipped.undatedPayments === 1 && p.journal.length === 0, JSON.stringify(p.skipped));
  }
  {
    const p = run({ charges: [charge({ cents: 4000, day: "2026-12-01", at: at("2026-12-01") }), charge({ id: "dddddddd-0000-4000-8000-000000000000", cents: -500, description: "Correction: overcharge", day: "2026-12-02", at: at("2026-12-02") })],
      payments: [payment({ cents: 3500 })] });
    ok("a negative charge posts as a reversal", lines(p, "C-dddddddd0000") === "Accounts Receivable (A/R) Cr 500; Membership dues Dr 500", lines(p, "C-dddddddd0000"));
    ok("no negative debits or credits", p.journal.every((l) => l.debit >= 0 && l.credit >= 0));
    ok("a negative charge lowers accrual revenue and what's owed", accrualBy(p, "Membership") === 3500 && cashBy(p, "Membership") === 3500 && cashBy(p, "Unapplied") === 0,
      `${accrualBy(p, "Membership")}/${cashBy(p, "Membership")}/${cashBy(p, "Unapplied")}`);
    ok("negative charge balances", balanced(p));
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
    ok("demo: Journal Nos start DEMO-", p.journal.some((l) => l.no === "DEMO-C-1a2b3c4d0000") && p.journal.some((l) => l.no === "DEMO-T-ACD3479KQX") && p.journal.every((l) => l.demo));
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

/** Someone holding accounts.export club-wide, and a persona who doesn't. */
async function people() {
  const { can } = await import("../lib/rbac");
  const { listPersonas } = await import("../lib/personas");
  const [{ admin }] = await sql<{ admin: string }[]>`select ra.person_id admin from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.key = 'club_admin' and ra.scope_group_id is null and (ra.ends_on is null or ra.ends_on >= current_date) limit 1`;
  let other: string | null = null;
  for (const p of (await listPersonas()).personas) if (p.personId && !(await can(p.personId, "accounts.export"))) { other = p.personId; break; }
  return { admin, other: other! };
}

/** Loading from the database, the files, the mapping and the export log. Throwaway rows in June 2025, cleaned up. */
async function dataChecks() {
  const D = await import("../lib/accounting-data");
  const { admin, other } = await people();
  ok("there's an admin and a persona without the permission", Boolean(admin && other));
  const [{ org }] = await sql<{ org: string }[]>`select organization_id org from person where id = ${admin}`;
  const NAME = "Accounting Check house account";
  const JUNE = { from: "2025-06-01", to: "2025-06-30" };
  const cleanup = async () => {
    await sql`delete from charge where billing_account_id in (select id from billing_account where name = ${NAME})`;
    await sql`delete from payment where billing_account_id in (select id from billing_account where name = ${NAME})`;
    const hh = await sql<{ id: string }[]>`select household_id id from billing_account where name = ${NAME}`;
    await sql`delete from billing_account where name = ${NAME}`;
    if (hh.length) await sql`delete from household where id = any(${hh.map((h) => h.id)}::uuid[])`;
    await sql`delete from accounting_export where from_day <= '2025-12-31'`;
    await sql`delete from accounting_mapping where key = 'snack_bar'`;
    await sql`delete from audit_event where action like 'accounting.%' and at > now() - interval '1 hour'`;
  };
  await cleanup();
  try {
    const [hh] = await sql<{ id: string }[]>`insert into household (organization_id, name) values (${org}, 'Accounting Check household') returning id`;
    const [acct] = await sql<{ id: string }[]>`insert into billing_account (organization_id, household_id, name) values (${org}, ${hh.id}, ${NAME}) returning id`;
    await sql`insert into charge (organization_id, billing_account_id, description, unit_amount_cents, amount_cents, occurred_at) values
      (${org}, ${acct.id}, 'Snack bar: hot chocolate', 600, 600, '2025-06-10T16:00:00Z'),
      (${org}, ${acct.id}, 'Lost key', 1000, 1000, '2025-07-01T03:30:00Z')`;
    await sql`insert into payment (organization_id, billing_account_id, amount_cents, method, status, received_at) values (${org}, ${acct.id}, 600, 'cash', 'succeeded', '2025-06-20T16:00:00Z')`;

    const r = await D.loadRecords(org, "2025-06-30");
    const mine = r.charges.filter((c) => c.customer === NAME);
    ok("tz-sql: 11:30 pm New York on Jun 30 is Jun 30", mine.some((c) => c.description === "Lost key" && c.day === "2025-06-30"), JSON.stringify(mine.map((c) => c.day)));
    ok("loaded charges are not demo", mine.every((c) => !c.demo) && mine.length === 2);

    ok("parseRange: junk → the 30 days before today", JSON.stringify(D.parseRange("__proto__", "2026-13-40", "2026-12-14")) === JSON.stringify({ from: "2026-11-14", to: "2026-12-13" }));
    ok("parseRange: reversed → default", D.parseRange("2026-12-10", "2026-12-01", "2026-12-14").from === "2026-11-14");
    ok("parseRange: over a year → default", D.parseRange("2025-01-01", "2026-12-01", "2026-12-14").from === "2026-11-14");
    ok("parseRange: arrays → default", D.parseRange(["2026-12-01"], "2026-12-05", "2026-12-14").from === "2026-11-14");
    ok("parseRange: never reaches today", JSON.stringify(D.parseRange("2026-12-01", "2026-12-31", "2026-12-14")) === JSON.stringify({ from: "2026-12-01", to: "2026-12-13" }));
    ok("parseRange: a range starting today or later → default", D.parseRange("2026-12-14", "2026-12-20", "2026-12-14").from === "2026-11-14");
    ok("parseRange: a good range stays", JSON.stringify(D.parseRange("2026-11-01", "2026-11-30", "2026-12-14")) === JSON.stringify({ from: "2026-11-01", to: "2026-11-30" }));
    ok("rangeLabel", D.rangeLabel({ from: "2026-11-01", to: "2026-11-30" }) === "Nov 1–30, 2026" && D.rangeLabel({ from: "2026-11-15", to: "2026-12-14" }) === "Nov 15 – Dec 14, 2026"
      && D.rangeLabel({ from: "2026-12-15", to: "2027-01-13" }) === "Dec 15, 2026 – Jan 13, 2027", D.rangeLabel({ from: "2026-11-15", to: "2026-12-14" }));

    ok("csv quoting, formulas and numbers", D.csv([["a,b", 'he said "hi"', "=SUM(1)", "-x", "+1", "@me", -12.5, "plain"]]) === `"a,b","he said ""hi""",'=SUM(1),'-x,'+1,'@me,-12.50,plain\r\n`,
      JSON.stringify(D.csv([["a,b", 'he said "hi"', "=SUM(1)", "-x", "+1", "@me", -12.5, "plain"]])));
    ok("csv quotes newlines", D.csv([["a\nb"]]) === `"a\nb"\r\n`);
    ok("csv escapes a leading tab or carriage return", D.csv([["\tcmd", "\rx"]]) === `'\tcmd,"'\rx"\r\n`, JSON.stringify(D.csv([["\tcmd", "\rx"]])));
    ok("todayIn uses the time zone", D.todayIn("America/New_York", new Date("2026-12-15T03:00:00Z")) === "2026-12-14" && D.todayIn("Pacific/Auckland", new Date("2026-12-15T03:00:00Z")) === "2026-12-15");
    ok("askedRange: nothing asked is not a change", D.askedRange(undefined, undefined, "2026-12-14").changed === "");
    ok("askedRange: junk is reported", D.askedRange("2026-02-30", "2026-03-01", "2026-12-14").changed === "invalid");
    ok("askedRange: a range past yesterday is reported as capped", JSON.stringify(D.askedRange("2026-12-01", "2026-12-31", "2026-12-14")) === JSON.stringify({ range: { from: "2026-12-01", to: "2026-12-13" }, changed: "capped" }));
    ok("askedRange: a good range is unchanged", D.askedRange("2026-11-01", "2026-11-30", "2026-12-14").changed === "");

    const view = await D.accountingView(admin, JUNE);
    ok("view for the admin", view !== null && view.journal.some((l) => l.account === "Snack bar sales") && view.totals.unbalanced.length === 0);
    const files = D.files(view!);
    const jl = files.journal.split("\r\n");
    ok("journal headers", jl[0] === "Journal No,Journal Date,Account Name,Debits,Credits,Description,Name", jl[0]);
    ok("journal dates MM/DD/YYYY and dollars", jl.some((l) => /^C-[0-9a-f]{12},06\/10\/2025,Snack bar sales,,6\.00,/.test(l)), jl.slice(1, 4).join(" | "));
    ok("transactions starts with a byte-order mark for Excel; the journal doesn't", files.transactions.startsWith("\uFEFFDate,") && files.journal.startsWith("Journal No,"));
    ok("transactions headers", files.transactions.replace(/^\uFEFF/, "").startsWith("Date,Basis,Type,Ref,Customer,Category,QBO account,Amount,Method,Description,Session date,Demo\r\n"));
    ok("customers list", files.customers.split("\r\n")[0] === "Name" && files.customers.includes(NAME));

    ok("no permission: view null", (await D.accountingView(other, JUNE)) === null);
    ok("no permission: download null", (await D.download(other, "journal", JUNE)) === null);
    ok("no permission: mapping refused", (await D.setMapping(other, "snack_bar", "Concessions")) === "notfound");

    const dl = await D.download(admin, "journal", JUNE);
    ok("download names the file with its dates", dl?.name === "journal-2025-06-01-to-2025-06-30.csv" && dl.body.startsWith("Journal No,"), dl?.name);
    const [{ n: exports }] = await sql<{ n: number }[]>`select count(*)::int n from accounting_export where from_day = '2025-06-01' and file = 'journal'`;
    const [{ n: audits }] = await sql<{ n: number }[]>`select count(*)::int n from audit_event where action = 'accounting.export' and after->>'range' = 'Jun 1–30, 2025'`;
    ok("download is logged", exports === 1 && audits === 1, `${exports}/${audits}`);
    const later = await D.accountingView(admin, { from: "2025-06-15", to: "2025-07-15" });
    ok("overlap: a later range names the earlier export", later!.overlaps.length === 1 && later!.overlaps[0].from === "2025-06-01" && later!.exports.length >= 1);
    await sql`insert into accounting_export (organization_id, actor_person_id, from_day, to_day, file, created_at)
      select ${org}, ${admin}, '2025-01-01', '2025-01-02', 'transactions', now() + make_interval(secs => g) from generate_series(1, 205) g`;
    ok("overlap: found past the newest 200 exports", (await D.accountingView(admin, { from: "2025-06-15", to: "2025-07-15" }))!.overlaps.length === 1);
    ok("overlap: a range after it doesn't", (await D.accountingView(admin, { from: "2025-07-01", to: "2025-07-31" }))!.overlaps.length === 0);
    await D.download(admin, "transactions", { from: "2025-08-01", to: "2025-08-31" });
    ok("overlap: only journals count", (await D.accountingView(admin, { from: "2025-08-01", to: "2025-08-31" }))!.overlaps.length === 0);

    ok("mapping refuses a colon", (await D.setMapping(admin, "snack_bar", "Sales:Snack bar")) === "invalid");
    ok("mapping refuses blank", (await D.setMapping(admin, "snack_bar", "  ")) === "invalid");
    ok("mapping refuses 101 characters", (await D.setMapping(admin, "snack_bar", "x".repeat(101))) === "invalid");
    ok("mapping refuses control characters", (await D.setMapping(admin, "snack_bar", "Snack\u0007bar")) === "invalid");
    ok("mapping refuses a leading = + - @", (await Promise.all(["=Income", "+Income", "-Income", "@Income"].map((a) => D.setMapping(admin, "snack_bar", a)))).every((r) => r === "invalid"));
    ok("mapping refuses an unknown key", (await D.setMapping(admin, "__proto__", "Concessions")) === "invalid");
    ok("mapping saves", (await D.setMapping(admin, "snack_bar", " Concessions ")) === "ok");
    const mapped = await D.accountingView(admin, JUNE);
    ok("the journal follows the mapping", mapped!.journal.some((l) => l.account === "Concessions") && mapped!.mapping.find((m) => m.key === "snack_bar")!.changed);
    const [{ n: mapAudit }] = await sql<{ n: number }[]>`select count(*)::int n from audit_event where action = 'accounting.mapping' and after->>'account' = 'Concessions'`;
    ok("a mapping change is logged", mapAudit === 1);
    await D.setMapping(admin, "snack_bar", "Snack bar sales");
    const [{ n: rows }] = await sql<{ n: number }[]>`select count(*)::int n from accounting_mapping where key = 'snack_bar'`;
    ok("mapping back to the default removes the row", rows === 0);
  } finally {
    await cleanup();
  }
}

/** Reset the demo clears the mapping and the export log, and leaves the default range something to show. */
async function resetChecks() {
  const D = await import("../lib/accounting-data");
  const { loadDemo } = await import("../lib/demo-data");
  const { nowLocal } = await import("../lib/cal");
  const { admin } = await people();
  await D.setMapping(admin, "snack_bar", "Concessions");
  const range = D.parseRange(null, null, nowLocal().today);
  await D.download(admin, "journal", range);
  const count = async () => (await sql<{ n: number }[]>`select (select count(*) from accounting_mapping) + (select count(*) from accounting_export) as n`)[0].n;
  ok("changes were made", Number(await count()) >= 2);
  await loadDemo();
  ok("reset clears the mapping and export log", Number(await count()) === 0, String(await count()));
  const v = await D.accountingView(admin, range);
  const types = new Set(v!.rows.map((r) => r.type));
  ok("the default range has charges, payments and ticket sales", types.has("charge") && types.has("payment") && types.has("ticket sale"), [...types].join(","));
  ok("it balances and is marked demo", v!.totals.unbalanced.length === 0 && v!.totals.debit === v!.totals.credit && v!.demo);
  ok("no overlap after reset", v!.overlaps.length === 0);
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
