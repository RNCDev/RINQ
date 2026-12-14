/**
 * The accounting export: how RINQ's money posts to QuickBooks (docs/superpowers/specs/2026-12-14-accounting-export-design.md).
 * `post` is pure: charges, payments and ticket orders in, an accrual journal and a cash/accrual
 * detail out. Loading, files, the mapping and the export log are in lib/accounting-data.ts.
 * All amounts are integer cents.
 */

export type CategoryKey = "membership" | "season_pass" | "program_registration" | "punch_card" | "ticket" | "guest_pass" | "locker"
  | "ice_contract" | "product" | "service" | "snack_bar" | "pro_shop" | "other" | "admission" | "rental";
export type RoleKey = "ar" | "stripe" | "undeposited" | "desk_cash" | "deferred_tickets" | "customer_credits";
export type Key = CategoryKey | RoleKey;

/** Labels for the page and the detail file; default QuickBooks account names (flat, no colons). */
export const DEFAULTS: Record<Key, { label: string; account: string }> = {
  membership: { label: "Membership", account: "Membership dues" },
  season_pass: { label: "Season pass", account: "Season pass sales" },
  program_registration: { label: "Programs", account: "Program fees" },
  punch_card: { label: "Punch cards", account: "Punch card sales" },
  ticket: { label: "Tickets (catalog)", account: "Ticket sales" },
  guest_pass: { label: "Guest passes", account: "Guest fees" },
  locker: { label: "Lockers", account: "Locker rentals" },
  ice_contract: { label: "Ice contracts", account: "Ice rental income" },
  product: { label: "Products", account: "Merchandise sales" },
  service: { label: "Services", account: "Service income" },
  snack_bar: { label: "Snack bar", account: "Snack bar sales" },
  pro_shop: { label: "Pro shop", account: "Pro shop sales" },
  other: { label: "Other charges", account: "Other income" },
  admission: { label: "Public skating admission", account: "Public skating admission" },
  rental: { label: "Skate rental", account: "Skate rental" },
  ar: { label: "Accounts receivable", account: "Accounts Receivable (A/R)" },
  stripe: { label: "Stripe clearing", account: "Stripe clearing" },
  undeposited: { label: "Cash and checks to deposit", account: "Undeposited Funds" },
  desk_cash: { label: "Front desk cash", account: "Front desk cash" },
  deferred_tickets: { label: "Tickets sold ahead", account: "Deferred ticket revenue" },
  customer_credits: { label: "Customer credits", account: "Customer credits" },
};
export const KEYS = Object.keys(DEFAULTS) as Key[];
export const UNAPPLIED = "Unapplied";

export type ChargeRec = {
  id: string; account: string; customer: string; day: string; at: Date; cents: number;
  status: "pending" | "posted" | "voided"; description: string; offeringKind: string | null;
  /** Where it was charged: "snack_bar", "pro_shop", "online", "demo", … */
  channel?: string | null; demo: boolean;
};
export type PaymentRec = {
  id: string; account: string; customer: string; day: string | null; at: Date | null; cents: number;
  method: "card" | "ach" | "cash" | "check" | "account_credit"; status: "pending" | "succeeded" | "failed" | "refunded"; demo: boolean;
};
export type OrderRec = {
  code: string; channel: "online" | "door"; status: "valid" | "checked_in" | "void"; saleDay: string; sessionDay: string;
  sessionCancelled: boolean; voidDay: string | null; admissionCents: number; rentalCents: number; demo: boolean;
};
export type JournalLine = { no: string; day: string; account: string; debit: number; credit: number; description: string; name: string; demo: boolean };
export type DetailRow = {
  day: string; basis: "Accrual" | "Cash" | "Both"; type: "charge" | "payment" | "credit applied" | "ticket sale" | "ticket recognised" | "ticket void";
  ref: string; customer: string; category: string; account: string; cents: number; method: string; description: string; sessionDay: string; demo: boolean;
};
export type Posted = {
  journal: JournalLine[];
  rows: DetailRow[];
  customers: string[];
  skipped: {
    voidedCharges: number; pendingCharges: number; pendingPayments: number; failedPayments: number; refundedPayments: number;
    freeOrders: number; undatedPayments: number; cancelledDeferred: { code: string; sessionDay: string; cents: number }[];
  };
  totals: { debit: number; credit: number; unbalanced: string[] };
  byCategory: { label: string; account: string; accrual: number; cash: number }[];
  demo: boolean;
};

const OFFERING_KINDS: CategoryKey[] = ["membership", "season_pass", "program_registration", "punch_card", "ticket", "guest_pass", "locker", "ice_contract", "product", "service"];

/** Snack bar and pro shop are told by the channel or the description; then the offering kind; then other. */
export function categoryOf(c: Pick<ChargeRec, "description" | "offeringKind" | "channel">): CategoryKey {
  const d = c.description.trim().toLowerCase();
  const ch = (c.channel ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  if (ch === "snack_bar" || d.startsWith("snack bar")) return "snack_bar";
  if (ch === "pro_shop" || d.startsWith("pro shop")) return "pro_shop";
  if (c.offeringKind && (OFFERING_KINDS as string[]).includes(c.offeringKind)) return c.offeringKind as CategoryKey;
  return "other";
}

/** 12 hex characters of a record's id: unique enough for any file, and "DEMO-CA-" plus it fits QuickBooks' 21-character Journal No. */
const idRef = (id: string) => id.replace(/-/g, "").slice(0, 12);

const PAYMENT_ACCOUNT: Record<PaymentRec["method"], RoleKey> = { card: "stripe", ach: "stripe", cash: "undeposited", check: "undeposited", account_credit: "customer_credits" };

export function post(input: { charges: ChargeRec[]; payments: PaymentRec[]; orders: OrderRec[] }, range: { from: string; to: string }, accounts: Record<Key, string>): Posted {
  const inRange = (day: string | null) => day !== null && day >= range.from && day <= range.to;
  const journal: JournalLine[] = [];
  const rows: DetailRow[] = [];
  const skipped: Posted["skipped"] = { voidedCharges: 0, pendingCharges: 0, pendingPayments: 0, failedPayments: 0, refundedPayments: 0, freeOrders: 0, undatedPayments: 0, cancelledDeferred: [] };
  const no = (ref: string, demo: boolean) => (demo ? `DEMO-${ref}` : ref);
  /** One balanced entry: [key, cents] pairs, debits then credits. Zero amounts are dropped. */
  const entry = (ref: string, day: string, demo: boolean, name: string, description: string, debits: [Key, number][], credits: [Key, number][]) => {
    for (const [k, c] of debits) if (c) journal.push({ no: no(ref, demo), day, account: accounts[k], debit: c, credit: 0, description, name, demo });
    for (const [k, c] of credits) if (c) journal.push({ no: no(ref, demo), day, account: accounts[k], debit: 0, credit: c, description, name, demo });
  };
  const row = (r: Omit<DetailRow, "account" | "category"> & { key: Key | typeof UNAPPLIED }) => {
    const { key, ...rest } = r;
    const unapplied = key === UNAPPLIED;
    rows.push({ ...rest, category: unapplied ? UNAPPLIED : DEFAULTS[key].label, account: unapplied ? accounts.customer_credits : accounts[key] });
  };

  // House accounts: walk each account's posted charges and succeeded payments in time order.
  for (const c of input.charges) {
    if (!inRange(c.day)) continue;
    if (c.status === "voided") skipped.voidedCharges++;
    if (c.status === "pending") skipped.pendingCharges++;
  }
  for (const p of input.payments) {
    if (p.day !== null && !inRange(p.day)) continue;
    if (p.status === "pending") skipped.pendingPayments++;
    if (p.status === "failed") skipped.failedPayments++;
    if (p.status === "refunded") skipped.refundedPayments++;
    if (p.status === "succeeded" && (p.day === null || p.at === null)) skipped.undatedPayments++;
  }
  type Ev = { at: number; order: number; charge?: ChargeRec; payment?: PaymentRec };
  // Demo and real money on one account are kept apart, so a real payment never pays a demo charge.
  const byAccount = new Map<string, Ev[]>();
  const add = (acct: string, demo: boolean, e: Ev) => { const k = `${acct}|${demo}`; (byAccount.get(k) ?? byAccount.set(k, []).get(k)!).push(e); };
  for (const c of input.charges) if (c.status === "posted") add(c.account, c.demo, { at: c.at.getTime(), order: 0, charge: c });
  for (const p of input.payments) if (p.status === "succeeded" && p.at && p.day) add(p.account, p.demo, { at: p.at.getTime(), order: 1, payment: p });
  for (const events of byAccount.values()) {
    events.sort((a, b) => a.at - b.at || a.order - b.order);
    const open: { cents: number; key: CategoryKey }[] = [];
    /** Money paid beyond what was owed, waiting for the next charge (as RINQ's balance nets it). */
    let credit = 0;
    for (const e of events) {
      if (e.charge) {
        const c = e.charge;
        const key = categoryOf(c);
        if (c.cents < 0) {
          // A correction: lowers what's owed (oldest charges first), any rest becomes credit; posts as a reversal.
          let back = -c.cents;
          while (back > 0 && open.length) {
            const take = Math.min(back, open[0].cents);
            open[0].cents -= take;
            back -= take;
            if (open[0].cents === 0) open.shift();
          }
          credit += back;
          if (!inRange(c.day)) continue;
          const ref = `C-${idRef(c.id)}`;
          entry(ref, c.day, c.demo, c.customer, c.description, [[key, -c.cents]], [["ar", -c.cents]]);
          row({ day: c.day, basis: "Accrual", type: "charge", ref: no(ref, c.demo), customer: c.customer, key, cents: c.cents, method: "", description: c.description, sessionDay: "", demo: c.demo });
          continue;
        }
        const use = Math.min(credit, c.cents);
        credit -= use;
        if (c.cents > use) open.push({ cents: c.cents - use, key });
        if (!inRange(c.day)) continue;
        const ref = `C-${idRef(c.id)}`;
        entry(ref, c.day, c.demo, c.customer, c.description, [["ar", c.cents]], [[key, c.cents]]);
        row({ day: c.day, basis: "Accrual", type: "charge", ref: no(ref, c.demo), customer: c.customer, key, cents: c.cents, method: "", description: c.description, sessionDay: "", demo: c.demo });
        if (use > 0) {
          const cref = `CA-${idRef(c.id)}`;
          const d = `Credit on account applied to ${c.description}`;
          entry(cref, c.day, c.demo, c.customer, d, [["customer_credits", use]], [["ar", use]]);
          const base = { day: c.day, basis: "Cash" as const, type: "credit applied" as const, ref: no(cref, c.demo), customer: c.customer, method: "", description: d, sessionDay: "", demo: c.demo };
          row({ ...base, key: UNAPPLIED, cents: -use });
          row({ ...base, key, cents: use });
        }
        continue;
      }
      const p = e.payment!;
      let left = p.cents;
      const applied = new Map<CategoryKey, number>();
      while (left > 0 && open.length) {
        const take = Math.min(left, open[0].cents);
        applied.set(open[0].key, (applied.get(open[0].key) ?? 0) + take);
        open[0].cents -= take;
        left -= take;
        if (open[0].cents === 0) open.shift();
      }
      if (p.method !== "account_credit") credit += left;
      if (!inRange(p.day)) continue;
      const ref = `P-${idRef(p.id)}`;
      const description = `Payment · ${p.method === "account_credit" ? "account credit" : p.method}`;
      entry(ref, p.day!, p.demo, p.customer, description, [[PAYMENT_ACCOUNT[p.method], p.cents]], [["ar", p.cents - left], ["customer_credits", left]]);
      if (p.method === "account_credit") continue; // no cash moves
      const base = { day: p.day!, basis: "Cash" as const, type: "payment" as const, ref: no(ref, p.demo), customer: p.customer, method: p.method, description, sessionDay: "", demo: p.demo };
      for (const [key, cents] of applied) row({ ...base, key, cents });
      if (left > 0) row({ ...base, key: UNAPPLIED, cents: left });
    }
  }

  // Tickets: sold ahead → deferred until the skate day; same day → income at once.
  for (const o of input.orders) {
    const cash: RoleKey = o.channel === "online" ? "stripe" : "desk_cash";
    const method = o.channel === "online" ? "card" : "cash";
    const total = o.admissionCents + o.rentalCents;
    const income: [Key, number][] = [["admission", o.admissionCents], ["rental", o.rentalCents]];
    const ahead = o.saleDay < o.sessionDay;
    const isVoid = o.status === "void" && o.voidDay !== null;
    const recognises = ahead && !o.sessionCancelled && !(isVoid && o.voidDay! < o.sessionDay);
    const base = { customer: "", sessionDay: o.sessionDay, method, demo: o.demo };
    const perKind = (day: string, basis: DetailRow["basis"], type: DetailRow["type"], ref: string, sign: 1 | -1, description: string) => {
      for (const [key, cents] of income) if (cents) row({ ...base, day, basis, type, ref: no(ref, o.demo), key, cents: sign * cents, description });
    };
    if (total === 0) {
      if (inRange(o.saleDay)) {
        skipped.freeOrders++;
        row({ ...base, day: o.saleDay, basis: "Both", type: "ticket sale", ref: no(`T-${o.code}`, o.demo), key: "admission", cents: 0, description: `Tickets ${o.code}, no charge` });
      }
      continue;
    }
    if (inRange(o.saleDay)) {
      const d = `Public skating tickets ${o.code} for ${o.sessionDay}`;
      if (ahead) entry(`T-${o.code}`, o.saleDay, o.demo, "", d, [[cash, total]], [["deferred_tickets", total]]);
      else entry(`T-${o.code}`, o.saleDay, o.demo, "", d, [[cash, total]], income);
      perKind(o.saleDay, ahead ? "Cash" : "Both", "ticket sale", `T-${o.code}`, 1, d);
    }
    if (recognises && inRange(o.sessionDay)) {
      const d = `Public skating tickets ${o.code} used`;
      entry(`TR-${o.code}`, o.sessionDay, o.demo, "", d, [["deferred_tickets", total]], income);
      perKind(o.sessionDay, "Accrual", "ticket recognised", `TR-${o.code}`, 1, d);
    }
    if (ahead && o.sessionCancelled && !isVoid && o.saleDay <= range.to) skipped.cancelledDeferred.push({ code: o.code, sessionDay: o.sessionDay, cents: total });
    if (isVoid && inRange(o.voidDay)) {
      const d = `Public skating tickets ${o.code} voided and refunded`;
      const fromDeferred = ahead && !recognises;
      entry(`TV-${o.code}`, o.voidDay!, o.demo, "", d, fromDeferred ? [["deferred_tickets", total]] : income, [[cash, total]]);
      perKind(o.voidDay!, fromDeferred ? "Cash" : "Both", "ticket void", `TV-${o.code}`, -1, d);
    }
  }

  const sums = new Map<string, number>();
  for (const l of journal) sums.set(l.no, (sums.get(l.no) ?? 0) + l.debit - l.credit);
  const cats = new Map<string, Posted["byCategory"][number]>();
  for (const r of rows) {
    const c = cats.get(r.category) ?? cats.set(r.category, { label: r.category, account: r.account, accrual: 0, cash: 0 }).get(r.category)!;
    if (r.basis !== "Cash") c.accrual += r.cents;
    if (r.basis !== "Accrual") c.cash += r.cents;
  }
  return {
    journal,
    rows,
    customers: [...new Set(journal.map((l) => l.name).filter(Boolean))].sort(),
    skipped,
    totals: {
      debit: journal.reduce((s, l) => s + l.debit, 0),
      credit: journal.reduce((s, l) => s + l.credit, 0),
      unbalanced: [...sums].filter(([, v]) => v !== 0).map(([k]) => k),
    },
    byCategory: [...cats.values()],
    demo: journal.some((l) => l.demo) || rows.some((r) => r.demo),
  };
}
