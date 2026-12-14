/**
 * The accounting export around lib/accounting.ts's pure rules: loading records (dates in the
 * club's time zone), the mapping to QuickBooks account names, the three CSV files, and the
 * export log that warns about overlapping journals. Everything needs `accounts.export`.
 */
import { sqlClient as sql } from "@/db/client";
import { addDays, monthDay } from "./cal";
import { DEFAULTS, KEYS, post, type ChargeRec, type Key, type OrderRec, type PaymentRec, type Posted } from "./accounting";
import { can } from "./rbac";

export type Range = { from: string; to: string };
export type FileKey = "journal" | "transactions" | "customers";
export const FILE_KEYS: FileKey[] = ["journal", "transactions", "customers"];

const ymd = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s)
  && !isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const days = (r: Range) => (Date.parse(r.to) - Date.parse(r.from)) / 86400000;

/**
 * A range from query values, ending yesterday at the latest: today isn't over, and a journal
 * must not post what hasn't happened yet (a skate recognised before a later void). Anything
 * wrong gives the 30 days before today.
 */
export function parseRange(from: unknown, to: unknown, today: string): Range {
  const yesterday = addDays(today, -1);
  if (ymd(from) && ymd(to) && from <= to && from <= yesterday && days({ from, to }) <= 366) return { from, to: to < yesterday ? to : yesterday };
  return { from: addDays(today, -30), to: yesterday };
}

/** What was asked, what is used, and whether (and why) they differ: "" when nothing was asked or nothing changed. */
export function askedRange(from: unknown, to: unknown, today: string): { range: Range; changed: "" | "invalid" | "capped" } {
  const range = parseRange(from, to, today);
  const blank = (x: unknown) => x === undefined || x === null || x === "";
  if (blank(from) && blank(to)) return { range, changed: "" };
  if (range.from === from && range.to === to) return { range, changed: "" };
  return { range, changed: range.from === from && ymd(to) ? "capped" : "invalid" };
}

/** The date now in a time zone ("2026-12-14"). */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Today in the viewer's club's time zone. */
export async function clubToday(viewerId: string): Promise<string> {
  const [o] = await sql<{ tz: string }[]>`select o.timezone as tz from person p join organization o on o.id = p.organization_id where p.id = ${viewerId}`;
  try { return todayIn(o?.tz ?? "America/New_York"); } catch { return todayIn("America/New_York"); }
}

const year = (d: string) => d.slice(0, 4);
const mon = (d: string) => monthDay(d).split(" ")[0];
/** "Nov 1–30, 2026", "Nov 15 – Dec 14, 2026", "Dec 15, 2026 – Jan 13, 2027". */
export function rangeLabel(r: Range): string {
  if (year(r.from) !== year(r.to)) return `${monthDay(r.from)}, ${year(r.from)} – ${monthDay(r.to)}, ${year(r.to)}`;
  if (mon(r.from) !== mon(r.to)) return `${monthDay(r.from)} – ${monthDay(r.to)}, ${year(r.to)}`;
  if (r.from === r.to) return `${monthDay(r.from)}, ${year(r.from)}`;
  return `${monthDay(r.from)}–${Number(r.to.slice(8))}, ${year(r.to)}`;
}

/** RFC 4180, CRLF. Strings that a spreadsheet would read as a formula get a leading apostrophe; numbers are dollars to two places. */
export function csv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    if (typeof v === "number") return v.toFixed(2);
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",") + "\r\n").join("");
}

const usDate = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`;
const dollars = (cents: number) => cents / 100;

/** "journal-DEMO-2026-11-14-to-2026-12-13.csv": the page's links and the download agree. */
export const fileName = (file: FileKey, demo: boolean, r: Range) => `${file}${demo ? "-DEMO" : ""}-${r.from}-to-${r.to}.csv`;

export function files(p: Posted): Record<FileKey, string> {
  return {
    journal: csv([
      ["Journal No", "Journal Date", "Account Name", "Debits", "Credits", "Description", "Name"],
      ...p.journal.map((l) => [l.no, usDate(l.day), l.account, l.debit ? dollars(l.debit) : "", l.credit ? dollars(l.credit) : "", l.description, l.name]),
    ]),
    // A byte-order mark so Excel opens "·", "–" and "×" correctly; the journal goes to QuickBooks as it is.
    transactions: "\uFEFF" + csv([
      ["Date", "Basis", "Type", "Ref", "Customer", "Category", "QBO account", "Amount", "Method", "Description", "Session date", "Demo"],
      ...p.rows.map((r) => [r.day, r.basis, r.type, r.ref, r.customer, r.category, r.account, dollars(r.cents), r.method, r.description, r.sessionDay, r.demo ? "yes" : "no"]),
    ]),
    customers: csv([["Name"], ...p.customers.map((c) => [c])]),
  };
}

/** Defaults with the club's changes on top. */
export async function accountsFor(org: string): Promise<Record<Key, string>> {
  const out = Object.fromEntries(KEYS.map((k) => [k, DEFAULTS[k].account])) as Record<Key, string>;
  for (const r of await sql<{ key: string; account: string }[]>`select key, account from accounting_mapping where organization_id = ${org}`) {
    if ((KEYS as string[]).includes(r.key)) out[r.key as Key] = r.account;
  }
  return out;
}

/** Every record dated on or before `to` (house-account history is needed to apply payments oldest charge first). */
export async function loadRecords(org: string, to: string): Promise<{ charges: ChargeRec[]; payments: PaymentRec[]; orders: OrderRec[] }> {
  const charges = await sql<ChargeRec[]>`
    select c.id, c.billing_account_id as account, ba.name as customer, to_char(c.occurred_at at time zone o.timezone, 'YYYY-MM-DD') as day,
      c.occurred_at as at, c.amount_cents as cents, c.status::text as status, c.description, f.kind::text as "offeringKind", c.channel,
      (coalesce(c.channel, '') = 'demo' or coalesce(f.details->>'demo', '') = 'true') as demo
    from charge c join billing_account ba on ba.id = c.billing_account_id join organization o on o.id = c.organization_id
    left join offering f on f.id = c.offering_id
    where c.organization_id = ${org} and (c.occurred_at at time zone o.timezone)::date <= ${to}::date
    order by c.occurred_at, c.id`;
  const payments = await sql<PaymentRec[]>`
    select p.id, p.billing_account_id as account, ba.name as customer,
      case when p.received_at is null then null else to_char(p.received_at at time zone o.timezone, 'YYYY-MM-DD') end as day,
      p.received_at as at, p.amount_cents as cents, p.method::text as method, p.status::text as status, coalesce(p.processor_ref, '') like 'demo%' as demo
    from payment p join billing_account ba on ba.id = p.billing_account_id join organization o on o.id = p.organization_id
    where p.organization_id = ${org} and (p.received_at is null or (p.received_at at time zone o.timezone)::date <= ${to}::date)
    order by p.received_at nulls last, p.id`;
  const orders = await sql<OrderRec[]>`
    select t.code, t.channel::text as channel, t.status::text as status,
      to_char(t.created_at at time zone o.timezone, 'YYYY-MM-DD') as "saleDay",
      to_char(s.starts_at at time zone o.timezone, 'YYYY-MM-DD') as "sessionDay",
      s.status = 'cancelled' as "sessionCancelled",
      case when t.voided_at is null then null else to_char(t.voided_at at time zone o.timezone, 'YYYY-MM-DD') end as "voidDay",
      coalesce((select sum(l.amount_cents) from ticket_line l where l.order_id = t.id and l.kind <> 'rental'), 0)::int as "admissionCents",
      coalesce((select sum(l.amount_cents) from ticket_line l where l.order_id = t.id and l.kind = 'rental'), 0)::int as "rentalCents",
      t.demo
    from ticket_order t join scheduled_session s on s.id = t.session_id join organization o on o.id = t.organization_id
    where t.organization_id = ${org} and (t.created_at at time zone o.timezone)::date <= ${to}::date
    order by t.created_at, t.code`;
  // postgres.js may hand timestamps back as text; the rules need Dates.
  return {
    charges: charges.map((c) => ({ ...c, at: new Date(c.at) })),
    payments: payments.map((p) => ({ ...p, at: p.at === null ? null : new Date(p.at) })),
    orders: [...orders],
  };
}

const orgOf = async (personId: string) => (await sql<{ org: string }[]>`select organization_id as org from person where id = ${personId}`)[0]?.org ?? null;

export type AccountingView = Posted & {
  range: Range;
  overlaps: { by: string; at: Date; from: string; to: string }[];
  mapping: { key: Key; label: string; account: string; changed: boolean }[];
  exports: { by: string; at: Date; file: string; from: string; to: string; demo: boolean }[];
};

/** What the page shows; null without accounts.export. */
export async function accountingView(viewerId: string, range: Range): Promise<AccountingView | null> {
  if (!(await can(viewerId, "accounts.export"))) return null;
  const org = await orgOf(viewerId);
  if (!org) return null;
  const accounts = await accountsFor(org);
  const posted = post(await loadRecords(org, range.to), range, accounts);
  const log = await sql<{ by: string | null; at: Date; file: string; from: string; to: string; demo: boolean }[]>`
    select trim(p.first_name || ' ' || p.last_name) as by, e.created_at as at, e.file, to_char(e.from_day, 'YYYY-MM-DD') as from,
      to_char(e.to_day, 'YYYY-MM-DD') as to, e.demo
    from accounting_export e left join person p on p.id = e.actor_person_id
    where e.organization_id = ${org} order by e.created_at desc limit 200`;
  const named = log.map((e) => ({ ...e, by: e.by || "Someone" }));
  const overlapping = await sql<{ by: string | null; at: Date; from: string; to: string }[]>`
    select trim(p.first_name || ' ' || p.last_name) as by, e.created_at as at, to_char(e.from_day, 'YYYY-MM-DD') as from, to_char(e.to_day, 'YYYY-MM-DD') as to
    from accounting_export e left join person p on p.id = e.actor_person_id
    where e.organization_id = ${org} and e.file = 'journal' and e.from_day <= ${range.to}::date and e.to_day >= ${range.from}::date
    order by e.created_at desc`;
  return {
    ...posted,
    range,
    overlaps: overlapping.map((e) => ({ ...e, by: e.by || "Someone" })),
    mapping: KEYS.map((key) => ({ key, label: DEFAULTS[key].label, account: accounts[key], changed: accounts[key] !== DEFAULTS[key].account })),
    exports: named.slice(0, 20),
  };
}

/** One file for a range, logged as an export; null without accounts.export. */
export async function download(viewerId: string, file: FileKey, range: Range): Promise<{ name: string; body: string } | null> {
  if (!FILE_KEYS.includes(file)) return null;
  const view = await accountingView(viewerId, range);
  if (!view) return null;
  const org = (await orgOf(viewerId))!;
  const name = fileName(file, view.demo, range);
  await sql.begin(async (tx) => {
    const [e] = await tx<{ id: string }[]>`insert into accounting_export (organization_id, actor_person_id, from_day, to_day, file, demo)
      values (${org}, ${viewerId}, ${range.from}, ${range.to}, ${file}, ${view.demo}) returning id`;
    await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
      values (${org}, ${viewerId}, 'accounting.export', 'accounting_export', ${e.id}, null, ${JSON.stringify({ file: name, range: rangeLabel(range) })}::jsonb)`;
  });
  return { name, body: files(view)[file] };
}

/** Map a category or role to a QuickBooks account. The default name removes the change. */
export async function setMapping(viewerId: string, key: string, account: string): Promise<"ok" | "invalid" | "notfound"> {
  if (!(await can(viewerId, "accounts.export"))) return "notfound";
  const org = await orgOf(viewerId);
  if (!org) return "notfound";
  if (!Object.hasOwn(DEFAULTS, key)) return "invalid";
  const name = account.trim();
  // eslint-disable-next-line no-control-regex
  if (name.length < 1 || name.length > 100 || name.includes(":") || /^[=+\-@]/.test(name) || /[\u0000-\u001f\u007f]/.test(name)) return "invalid";
  const k = key as Key;
  await sql.begin(async (tx) => {
    if (name === DEFAULTS[k].account) await tx`delete from accounting_mapping where organization_id = ${org} and key = ${k}`;
    else await tx`insert into accounting_mapping (organization_id, key, account) values (${org}, ${k}, ${name})
      on conflict (organization_id, key) do update set account = excluded.account`;
    await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
      values (${org}, ${viewerId}, 'accounting.mapping', 'accounting_mapping', null, null, ${JSON.stringify({ key: k, label: DEFAULTS[k].label, account: name })}::jsonb)`;
  });
  return "ok";
}
