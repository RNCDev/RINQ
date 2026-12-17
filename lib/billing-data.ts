/**
 * Catch-up for monthly invoices (lib/billing.ts holds the rules): issue invoices, update their
 * status, set each account's standing, and send back-dated reminders, all for today, whenever a
 * page shows an account. Idempotent, and one organization at a time under an advisory lock.
 */
import { DEMO_RESET_LOCK } from "./locks";
import type postgres from "postgres";
import { sqlClient as sql } from "@/db/client";
import { todayIn } from "./accounting-data";
import { monthDay } from "./cal";
import { allocate, oldestUnpaid, plan, unpaidCharges, type AccountIn, type Standing } from "./billing";
import { officeMessage } from "./office";
import { can } from "./rbac";

type Tx = postgres.Sql | postgres.TransactionSql;
const LABEL: Record<Standing, string> = { good: "Good standing", reminded: "Reminder sent", charging_blocked: "Charging paused", closed: "Closed" };
const DAY = 86400000;

/** Half the season containing `today`, else of the latest season that started before it, else 91 days. */
export function halfOf(seasons: { startsOn: string; endsOn: string }[], today: string): number {
  const len = (x: { startsOn: string; endsOn: string }) => Math.floor((Math.round((Date.parse(x.endsOn) - Date.parse(x.startsOn)) / DAY) + 1) / 2);
  const now = seasons.find((x) => x.startsOn <= today && x.endsOn >= today);
  if (now) return len(now);
  const past = seasons.filter((x) => x.startsOn <= today).sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0];
  return past ? len(past) : 91;
}

export async function halfSeasonDays(org: string, today: string, tx: Tx = sql): Promise<number> {
  const seasons = await tx<{ startsOn: string; endsOn: string }[]>`
    select to_char(starts_on, 'YYYY-MM-DD') as "startsOn", to_char(ends_on, 'YYYY-MM-DD') as "endsOn" from season where organization_id = ${org}`;
  return halfOf([...seasons], today);
}

const tzOf = async (tx: Tx, org: string) => (await tx<{ tz: string }[]>`select timezone tz from organization where id = ${org}`)[0]?.tz ?? "America/New_York";
const safeToday = (tz: string) => { try { return todayIn(tz); } catch { return todayIn("America/New_York"); } };

type AcctRow = { id: string; name: string; billingDay: number; standing: Standing; householdId: string | null };

/** Everything the rules need for these accounts, from the database. */
async function load(tx: Tx, tz: string, ids: string[]) {
  const [charges, payments, invoices, notices] = await Promise.all([
    tx<{ account: string; id: string; day: string; at: Date; cents: number; invoiceId: string | null }[]>`
      select billing_account_id as account, id, to_char(occurred_at at time zone ${tz}, 'YYYY-MM-DD') as day, occurred_at as at,
        amount_cents as cents, invoice_id as "invoiceId"
      from charge where billing_account_id = any(${ids}::uuid[]) and status = 'posted'`,
    tx<{ account: string; day: string; cents: number }[]>`
      select billing_account_id as account, to_char(coalesce(received_at, created_at) at time zone ${tz}, 'YYYY-MM-DD') as day, amount_cents as cents
      from payment where billing_account_id = any(${ids}::uuid[]) and status = 'succeeded'`,
    tx<{ account: string; id: string; number: string; issuedOn: string; dueOn: string; totalCents: number; status: string }[]>`
      select billing_account_id as account, id, number, status::text as status, to_char(issued_at at time zone ${tz}, 'YYYY-MM-DD') as "issuedOn",
        to_char(due_at at time zone ${tz}, 'YYYY-MM-DD') as "dueOn", total_cents as "totalCents"
      from invoice where billing_account_id = any(${ids}::uuid[]) and status <> 'void' and issued_at is not null and due_at is not null`,
    tx<{ account: string; kind: "reminder" | "paused"; day: string }[]>`
      select billing_account_id as account, kind, to_char(day, 'YYYY-MM-DD') as day from billing_notice where billing_account_id = any(${ids}::uuid[])`,
  ]);
  const group = <T extends { account: string }>(rows: readonly T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(r.account, [...(m.get(r.account) ?? []), r]);
    return m;
  };
  const g = { charges: group(charges), payments: group(payments), invoices: group(invoices), notices: group(notices) };
  const by = <K extends keyof typeof g>(k: K, id: string) => (g[k].get(id) ?? []) as (typeof g)[K] extends Map<string, infer V> ? V : never;
  const statusOf = new Map(invoices.map((i) => [`${i.account}:${i.number}`, i.status]));
  const input = (a: AcctRow, half: number, enforce: boolean): AccountIn => ({
    id: a.id, billingDay: a.billingDay, standing: a.standing, halfSeasonDays: half, enforce,
    charges: by("charges", a.id).map((c) => ({ id: c.id, day: c.day, at: new Date(c.at), cents: c.cents, invoiceId: c.invoiceId })),
    payments: by("payments", a.id).map((p) => ({ day: p.day, cents: p.cents })),
    invoices: by("invoices", a.id).map((i) => ({ id: i.id, number: i.number, issuedOn: i.issuedOn, dueOn: i.dueOn, totalCents: i.totalCents })),
    noticesSent: by("notices", a.id).map((n) => ({ kind: n.kind, day: n.day })),
  });
  return Object.assign(input, { statusOf });
}

/** Pausing is enforced only when the club's account policy says half a season / block charging. */
async function enforced(tx: Tx, org: string) {
  const [p] = await tx<{ s: { agingLimit?: string; enforcement?: string } }[]>`
    select settings s from policy where organization_id = ${org} and kind = 'account' and effective_from <= now()
    order by effective_from desc, version desc limit 1`;
  return p?.s?.agingLimit === "half_season" && p?.s?.enforcement === "block_charging";
}

const credit = (tx: Tx, org: string) => tx<AcctRow[]>`
  select id, name, billing_day as "billingDay", standing::text as standing, household_id as "householdId"
  from billing_account where organization_id = ${org} and policy = 'credit' order by created_at, id`;

/**
 * Bring every credit account in the organization up to date for today.
 * With `ifFree`, skip when another request holds the lock (it is doing this same work), instead of waiting on it:
 * page views use this so a busy lock never holds up, or crashes, a page.
 */
export async function catchUp(org: string, { ifFree = false }: { ifFree?: boolean } = {}): Promise<void> {
  await sql.begin(async (tx) => {
    // Everything below runs on this transaction's own connection: a second one from the pool while holding
    // the lock could deadlock against page views queued on the lock. The timeout is a backstop.
    await tx`set local lock_timeout = '10s'`;
    if (ifFree) {
      const [{ ok }] = await tx<{ ok: boolean }[]>`select pg_try_advisory_xact_lock_shared(hashtext(${DEMO_RESET_LOCK}))
        and pg_try_advisory_xact_lock(hashtext(${`billing:${org}`})) as ok`;
      if (!ok) return;
    } else await tx`select pg_advisory_xact_lock(hashtext(${`billing:${org}`}))`;
    const tz = await tzOf(tx, org);
    const today = safeToday(tz);
    const half = await halfSeasonDays(org, today, tx);
    const enforce = await enforced(tx, org);
    const accounts = await credit(tx, org);
    if (!accounts.length) return;
    const input = await load(tx, tz, accounts.map((a) => a.id));
    const at = (day: string, time = "00:00") => tx`(${`${day} ${time}`}::timestamp at time zone ${tz})`;
    for (const a of accounts) {
      const p = plan(input(a, half, enforce), today);
      for (const n of p.newInvoices) {
        const [inv] = await tx<{ id: string }[]>`
          insert into invoice (organization_id, billing_account_id, number, period_start, period_end, issued_at, due_at, total_cents, status)
          values (${org}, ${a.id}, ${n.number}, ${n.periodStart}, ${n.periodEnd}, ${at(n.issuedOn)}, ${at(n.dueOn)}, ${n.totalCents}, 'issued')
          on conflict (organization_id, number) do nothing returning id`;
        if (inv) await tx`update charge set invoice_id = ${inv.id} where id = any(${n.chargeIds}::uuid[]) and invoice_id is null`;
      }
      for (const st of p.statuses) {
        if (input.statusOf.get(`${a.id}:${st.number}`) === st.status) continue;
        await tx`update invoice set status = ${st.status} where billing_account_id = ${a.id} and number = ${st.number} and status is distinct from ${st.status}::invoice_status`;
      }
      if (p.standing !== a.standing) {
        await tx`update billing_account set standing = ${p.standing}, standing_changed_at = ${at(p.standingSince)} where id = ${a.id}`;
        await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
          values (${org}, null, 'billing.standing', 'billing_account', ${a.id}, ${JSON.stringify({ label: LABEL[a.standing] })}::jsonb,
            ${JSON.stringify({ account: a.name, label: LABEL[p.standing] })}::jsonb)`;
      }
      if (!p.notices.length) continue;
      const to = a.householdId ? (await tx<{ id: string }[]>`
        select person_id as id from household_member where household_id = ${a.householdId} and relationship = 'adult' and can_charge`).map((r) => r.id) : [];
      for (const n of p.notices) {
        const [made] = await tx<{ id: string }[]>`insert into billing_notice (organization_id, billing_account_id, kind, day)
          values (${org}, ${a.id}, ${n.kind}, ${n.day}) on conflict do nothing returning id`;
        if (!made || !n.send) continue;
        for (const person of to) await officeMessage(tx, org, person, n.text, at(n.day, "09:00"));
      }
    }
  });
}

const orgOf = async (personId: string) => (await sql<{ org: string }[]>`select organization_id as org from person where id = ${personId}`)[0]?.org ?? null;
const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/** For page views: catch up if no one else is, and never let a failure here break the page. */
export async function catchUpFor(personId: string): Promise<void> {
  if (!isId(personId)) return;
  try {
    const org = await orgOf(personId);
    if (org) await catchUp(org, { ifFree: true });
  } catch (e) {
    console.error("billing catch-up failed", e);
  }
}

const DEMO_INVOICE = sql`exists (select 1 from charge c left join offering f on f.id = c.offering_id
  where c.invoice_id = i.id and (coalesce(c.channel, '') = 'demo' or coalesce(f.details->>'demo', '') = 'true'))`;

type InvoiceRow = { id: string; number: string; issuedOn: string; dueOn: string; periodStart: string; periodEnd: string; totalCents: number; status: string; demo: boolean };
export type InvoiceView = InvoiceRow & { paidCents: number };

/** An account's invoices, oldest first, with what's been paid on each. */
async function invoicesOf(accountId: string, tz: string): Promise<InvoiceView[]> {
  const rows = await sql<InvoiceRow[]>`
    select i.id, i.number, to_char(i.issued_at at time zone ${tz}, 'YYYY-MM-DD') as "issuedOn", to_char(i.due_at at time zone ${tz}, 'YYYY-MM-DD') as "dueOn",
      to_char(i.period_start, 'YYYY-MM-DD') as "periodStart", to_char(i.period_end, 'YYYY-MM-DD') as "periodEnd", i.total_cents as "totalCents",
      i.status::text as status, ${DEMO_INVOICE} as demo
    from invoice i where i.billing_account_id = ${accountId} and i.status <> 'void' and i.issued_at is not null and i.due_at is not null
    order by i.issued_at, i.number`;
  const [{ paid }] = await sql<{ paid: number }[]>`select coalesce(sum(amount_cents), 0)::int paid from payment where billing_account_id = ${accountId} and status = 'succeeded'`;
  const alloc = allocate(rows.map((r) => ({ id: r.id, number: r.number, issuedOn: r.issuedOn, dueOn: r.dueOn, totalCents: r.totalCents })), paid);
  return rows.map((r, i) => ({ ...r, paidCents: alloc[i].paidCents }));
}

export type AccountBilling = { standing: Standing; since: string | null; reason: string; lastReminder: string | null; invoices: InvoiceView[] };

/** The person's house account (the first, as on Account): standing, why, and invoices newest first. */
export async function accountBilling(personId: string): Promise<AccountBilling | null> {
  if (!isId(personId)) return null;
  const [a] = await sql<(AcctRow & { org: string; tz: string; since: string | null })[]>`
    select ba.id, ba.name, ba.billing_day as "billingDay", ba.standing::text as standing, ba.household_id as "householdId", ba.organization_id as org, o.timezone as tz,
      to_char(ba.standing_changed_at at time zone o.timezone, 'YYYY-MM-DD') as since
    from household_member hm join billing_account ba on ba.household_id = hm.household_id join organization o on o.id = ba.organization_id
    where hm.person_id = ${personId} order by ba.created_at limit 1`;
  if (!a) return null;
  const invoices = await invoicesOf(a.id, a.tz);
  const [last] = await sql<{ day: string | null }[]>`select to_char(max(day), 'YYYY-MM-DD') as day from billing_notice where billing_account_id = ${a.id} and kind = 'reminder'`;
  let reason = "";
  if (a.standing === "charging_blocked") {
    const today = safeToday(a.tz);
    const input = (await load(sql, a.tz, [a.id]))(a, 0, false);
    const oldest = oldestUnpaid(input, today);
    reason = `A charge from ${oldest ? monthDay(oldest.day) : "earlier"} is still unpaid after half a season. Pay the balance to charge again.`;
  } else if (a.standing === "reminded") {
    const today = safeToday(a.tz);
    const over = invoices.find((i) => i.dueOn < today && i.paidCents < i.totalCents);
    reason = over ? `Invoice ${over.number} was due ${monthDay(over.dueOn)}.` : "";
  }
  return { standing: a.standing, since: a.since, reason, lastReminder: last?.day ?? null, invoices: [...invoices].reverse() };
}

/** One invoice, for someone in the account's household; null for anyone else or any other number. */
export async function invoiceFor(personId: string, number: string): Promise<{ invoice: InvoiceView; account: string; club: string; lines: { day: string; description: string; person: string | null; cents: number }[]; demo: boolean } | null> {
  if (!isId(personId) || !/^\d{4}-\d{2}-[0-9A-Z]{8}$/.test(number)) return null;
  const [a] = await sql<{ id: string; name: string; club: string; tz: string }[]>`
    select ba.id, ba.name, o.name as club, o.timezone as tz from invoice i join billing_account ba on ba.id = i.billing_account_id
    join organization o on o.id = ba.organization_id
    where i.number = ${number} and ba.household_id in (select household_id from household_member where person_id = ${personId})`;
  if (!a) return null;
  const invoice = (await invoicesOf(a.id, a.tz)).find((i) => i.number === number);
  if (!invoice) return null;
  const lines = await sql<{ day: string; description: string; person: string | null; cents: number }[]>`
    select to_char(c.occurred_at at time zone ${a.tz}, 'YYYY-MM-DD') as day, c.description, coalesce(p.preferred_name, p.first_name) as person, c.amount_cents as cents
    from charge c left join person p on p.id = c.person_id where c.invoice_id = ${invoice.id} order by c.occurred_at, c.id`;
  return { invoice, account: a.name, club: a.club, lines: [...lines], demo: invoice.demo };
}

export type AgingRow = {
  account: string; household: string | null; balanceCents: number; current: number; d1_30: number; d31_60: number; d61_90: number; d90: number;
  standing: Standing; lastReminder: string | null;
};

/** Every house account's balance by age past its invoice's due date; null without "See house accounts". */
export async function aging(viewerId: string): Promise<{ rows: AgingRow[]; today: string } | null> {
  if (!isId(viewerId) || !(await can(viewerId, "accounts.view"))) return null;
  const org = await orgOf(viewerId);
  if (!org) return null;
  const tz = await tzOf(sql, org);
  const today = safeToday(tz);
  const accounts = await credit(sql, org);
  if (!accounts.length) return { rows: [], today };
  const input = await load(sql, tz, accounts.map((a) => a.id));
  const extra = await sql<{ id: string; household: string | null; last: string | null }[]>`
    select ba.id, h.name as household, (select to_char(max(day), 'YYYY-MM-DD') from billing_notice n where n.billing_account_id = ba.id and n.kind = 'reminder') as last
    from billing_account ba left join household h on h.id = ba.household_id where ba.id = any(${accounts.map((a) => a.id)}::uuid[])`;
  const rows = accounts.map((a) => {
    const acc = input(a, 0, false);
    const due = new Map(acc.invoices.map((i) => [i.id, i.dueOn]));
    const row: AgingRow = { account: a.name, household: null, balanceCents: 0, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90: 0, standing: a.standing, lastReminder: null };
    row.balanceCents = acc.charges.reduce((s, c) => s + c.cents, 0) - acc.payments.reduce((s, p) => s + p.cents, 0);
    for (const u of unpaidCharges(acc, today)) {
      const d = u.charge.invoiceId ? due.get(u.charge.invoiceId) : undefined;
      const late = d && d < today ? Math.round((Date.parse(today) - Date.parse(d)) / DAY) : 0;
      if (late <= 0) row.current += u.leftCents;
      else if (late <= 30) row.d1_30 += u.leftCents;
      else if (late <= 60) row.d31_60 += u.leftCents;
      else if (late <= 90) row.d61_90 += u.leftCents;
      else row.d90 += u.leftCents;
    }
    const e = extra.find((x) => x.id === a.id);
    row.household = e?.household ?? null;
    row.lastReminder = e?.last ?? null;
    return row;
  });
  rows.sort((x, y) => y.balanceCents - x.balanceCents || x.account.localeCompare(y.account));
  return { rows, today };
}
