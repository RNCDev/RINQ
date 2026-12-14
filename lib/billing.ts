/**
 * Monthly invoices and the unpaid-balance rule (docs/superpowers/specs/2026-12-14-monthly-invoices-design.md).
 * Pure: one house account's charges, payments, invoices and sent notices in; what catch-up must
 * do out. lib/billing-data.ts loads and applies it. Integer cents; days are "YYYY-MM-DD" in the
 * club's time zone.
 */
import { addDays, monthDay } from "./cal";

export type Standing = "good" | "reminded" | "charging_blocked" | "closed";
export type BillCharge = { id: string; day: string; at: Date; cents: number; invoiceId: string | null };
export type BillPayment = { day: string; cents: number };
export type BillInvoice = { id: string; number: string; issuedOn: string; dueOn: string; totalCents: number };
export type AccountIn = {
  id: string; billingDay: number; charges: BillCharge[]; payments: BillPayment[]; invoices: BillInvoice[];
  noticesSent: { kind: "reminder" | "paused"; day: string }[]; halfSeasonDays: number; enforce: boolean; standing: Standing;
};
export type NewInvoice = { number: string; issuedOn: string; dueOn: string; periodStart: string; periodEnd: string; chargeIds: string[]; totalCents: number };
export type Plan = {
  newInvoices: NewInvoice[];
  statuses: { number: string; paidCents: number; status: "issued" | "partially_paid" | "paid" }[];
  standing: Standing;
  standingSince: string;
  /** send: false for a past reminder whose money has since been paid (recorded so it is never sent later). */
  notices: { kind: "reminder" | "paused"; day: string; text: string; send: boolean }[];
};

export const DUE_DAYS = 14;
const DAY = 86400000;
const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const clampDay = (d: number) => Math.min(28, Math.max(1, Math.trunc(d) || 1));
const onDay = (month: string, d: number) => `${month}-${String(clampDay(d)).padStart(2, "0")}`;
const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
const prevMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};
export const money = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Every billing day from `from` to `to`, inclusive. */
export function billingDays(billingDay: number, from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = nextMonth(m)) {
    const d = onDay(m, billingDay);
    if (d >= from && d <= to) out.push(d);
  }
  return out;
}

export const invoiceNumber = (issuedOn: string, accountId: string) => `${issuedOn.slice(0, 7)}-${accountId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

const byTime = (a: BillCharge, b: BillCharge) => a.day.localeCompare(b.day) || a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id);
const byIssue = (a: BillInvoice, b: BillInvoice) => a.issuedOn.localeCompare(b.issuedOn) || a.number.localeCompare(b.number);

/** Paid amount per invoice, oldest first, from a total paid. A credit invoice (total below zero) pays the others too. */
export function allocate(invoices: BillInvoice[], paid: number) {
  let left = paid + invoices.reduce((s, i) => s + Math.max(0, -i.totalCents), 0);
  return invoices.map((i) => {
    const owed = Math.max(0, i.totalCents);
    const p = Math.min(owed, left);
    left -= p;
    return { invoice: i, paidCents: p, leftCents: owed - p };
  });
}

type Ctx = AccountIn & { allInvoices: BillInvoice[] };
const paidBy = (a: AccountIn, day: string) => a.payments.filter((p) => p.day <= day).reduce((s, p) => s + p.cents, 0);

/** Invoices past due on `day` with money still left on them. */
function overdueOn(a: Ctx, day: string) {
  const issued = a.allInvoices.filter((i) => i.issuedOn <= day);
  return allocate(issued, paidBy(a, day)).filter((x) => x.invoice.dueOn < day && x.leftCents > 0);
}

/** Charges payments haven't covered by `day`, oldest first, with what's left on each. */
export function unpaidCharges(a: Pick<AccountIn, "charges" | "payments">, day: string): { charge: BillCharge; leftCents: number }[] {
  const charges = a.charges.filter((c) => c.day <= day).sort(byTime);
  let covered = a.payments.filter((p) => p.day <= day).reduce((s, p) => s + p.cents, 0) + charges.filter((c) => c.cents < 0).reduce((s, c) => s - c.cents, 0);
  const out: { charge: BillCharge; leftCents: number }[] = [];
  for (const c of charges) {
    if (c.cents <= 0) continue;
    const take = Math.min(covered, c.cents);
    covered -= take;
    if (take < c.cents) out.push({ charge: c, leftCents: c.cents - take });
  }
  return out;
}

/** The oldest charge payments haven't covered by `day`, if any. */
export const oldestUnpaid = (a: Pick<AccountIn, "charges" | "payments">, day: string): BillCharge | null => unpaidCharges(a, day)[0]?.charge ?? null;

export function standingOn(a: Ctx, day: string): "good" | "reminded" | "charging_blocked" {
  const unpaid = oldestUnpaid(a, day);
  if (unpaid && a.enforce && between(unpaid.day, day) > a.halfSeasonDays) return "charging_blocked";
  if (overdueOn(a, day).length) return "reminded";
  return "good";
}

export function plan(a: AccountIn, today: string): Plan {
  // Invoices: one per billing day for the uninvoiced charges dated before it.
  const existing = new Set(a.invoices.map((i) => i.number));
  // Never issue back in time: a charge dated into a month already past the latest invoice waits for the next billing day.
  const lastIssued = a.invoices.reduce((m, i) => (i.issuedOn > m ? i.issuedOn : m), "");
  const waiting = a.charges.filter((c) => c.invoiceId === null && c.day < today).sort(byTime);
  const taken = new Set<string>();
  const newInvoices: NewInvoice[] = [];
  if (waiting.length) {
    for (const d of billingDays(a.billingDay, `${waiting[0].day.slice(0, 7)}-01`, today)) {
      const number = invoiceNumber(d, a.id);
      if (existing.has(number) || d <= lastIssued) continue;
      const lines = waiting.filter((c) => !taken.has(c.id) && c.day < d);
      if (!lines.length) continue;
      lines.forEach((c) => taken.add(c.id));
      newInvoices.push({
        number, issuedOn: d, dueOn: addDays(d, DUE_DAYS), periodStart: onDay(prevMonth(d.slice(0, 7)), a.billingDay), periodEnd: addDays(d, -1),
        chargeIds: lines.map((c) => c.id), totalCents: lines.reduce((s, c) => s + c.cents, 0),
      });
    }
  }
  const allInvoices = [...a.invoices, ...newInvoices.map((n) => ({ id: n.number, number: n.number, issuedOn: n.issuedOn, dueOn: n.dueOn, totalCents: n.totalCents }))]
    .filter((i) => i.issuedOn <= today).sort(byIssue);
  const ctx: Ctx = { ...a, allInvoices };

  const statuses = allocate(allInvoices, paidBy(a, today)).map((x) => ({
    number: x.invoice.number,
    paidCents: x.paidCents,
    status: (x.invoice.totalCents <= 0 || x.leftCents === 0 ? "paid" : x.paidCents > 0 ? "partially_paid" : "issued") as Plan["statuses"][number]["status"],
  }));

  // Standing today, and the day the current stretch began.
  const first = a.charges.length ? a.charges.map((c) => c.day).sort()[0] : today;
  let standing: Standing = a.standing;
  let standingSince = today;
  if (a.standing !== "closed") {
    const now = standingOn(ctx, today);
    standing = now;
    // When it began matters only for a change (the log) or a pause (its notice); skip the walk otherwise.
    if (now !== a.standing || now === "charging_blocked") for (let d = addDays(today, -1); d >= first && standingOn(ctx, d) === now; d = addDays(d, -1)) standingSince = d;
  }

  // Notices: a reminder on each due date + 1 and each billing day with something overdue; a pause notice once.
  const sent = new Set(a.noticesSent.map((n) => `${n.kind}:${n.day}`));
  const candidates = [...new Set([...allInvoices.map((i) => addDays(i.dueOn, 1)), ...billingDays(a.billingDay, first, today)])]
    .filter((d) => d <= today && d >= first).sort();
  const notices: Plan["notices"] = [];
  // A reminder for a day already past is recorded either way, but only sent if money is still overdue today.
  const owedToday = overdueOn(ctx, today).length > 0;
  for (const d of candidates) {
    const over = overdueOn(ctx, d);
    if (!over.length || sent.has(`reminder:${d}`)) continue;
    const amount = over.reduce((s, x) => s + x.leftCents, 0);
    const numbers = over.map((x) => x.invoice.number);
    const due = monthDay(over[0].invoice.dueOn);
    notices.push({
      kind: "reminder", day: d, send: owedToday,
      text: numbers.length === 1
        ? `Your house account has ${money(amount)} overdue: invoice ${numbers[0]} was due ${due}. Pay it on the Account tab.`
        : `Your house account has ${money(amount)} overdue: invoices ${list(numbers)}, the oldest due ${due}. Pay it on the Account tab.`,
    });
  }
  if (standing === "charging_blocked" && !sent.has(`paused:${standingSince}`)) {
    const unpaid = oldestUnpaid(a, standingSince)!;
    notices.push({
      kind: "paused", day: standingSince, send: true,
      text: `Charging to your house account is paused: a charge from ${monthDay(unpaid.day)} is still unpaid after half a season. Pay the balance on the Account tab and you can charge again straight away.`,
    });
  }
  return { newInvoices, statuses, standing, standingSince, notices };
}
