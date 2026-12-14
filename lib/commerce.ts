/**
 * Register and Account: the program catalog, a household's house account, and the two writes
 * the demo allows (register someone for a program; pay the balance). Nothing here moves real money.
 */
import { sqlClient as sql } from "@/db/client";
import { catchUpFor } from "./billing-data";

export type Program = {
  id: string;
  name: string;
  kind: "program_registration" | "membership";
  description: string | null;
  ages: string | null;
  closes: string | null; // YYYY-MM-DD
  priceCents: number;
  capacity: number | null;
  taken: number;
  registered: { personId: string; firstName: string }[];
};

/** People I may register or pay for: me, plus everyone in my households. */
export async function eligiblePeople(personId: string) {
  return sql<{ id: string; firstName: string; lastName: string }[]>`
    select p.id, coalesce(p.preferred_name, p.first_name) as "firstName", p.last_name as "lastName"
    from person p
    where p.id = ${personId}
       or p.id in (select b.person_id from household_member a join household_member b on b.household_id = a.household_id where a.person_id = ${personId})
    order by p.id = ${personId} desc, p.date_of_birth nulls last`;
}

const HOLDS = sql`status in ('active', 'pending')`;
/** Closing date as YYYY-MM-DD: demo programs keep theirs a fixed number of days ahead of today. */
const CLOSES = sql`case when o.details ? 'closesDays' then to_char(current_date + (o.details->>'closesDays')::int, 'YYYY-MM-DD') else o.details->>'closes' end`;

export async function catalog(orgId: string, personId: string) {
  const people = await eligiblePeople(personId);
  const ids = people.map((p) => p.id);
  return sql<Program[]>`
    select o.id, o.name, o.kind::text as kind, o.description, o.details->>'ages' as ages, ${CLOSES} as closes,
      coalesce((select min(amount_cents) from price where offering_id = o.id), 0)::int as "priceCents",
      o.capacity, (select count(*)::int from entitlement e where e.offering_id = o.id and e.${HOLDS}) as taken,
      coalesce((select json_agg(json_build_object('personId', p.id, 'firstName', coalesce(p.preferred_name, p.first_name)))
        from entitlement e join person p on p.id = e.holder_person_id
        where e.offering_id = o.id and e.${HOLDS} and p.id = any(${ids}::uuid[])), '[]') as registered
    from offering o
    where o.organization_id = ${orgId} and o.active and o.kind in ('program_registration', 'membership')
    order by o.kind = 'membership', closes, o.name`;
}

export type RegisterResult = "ok" | "full" | "already" | "who" | "gone" | "closed" | "paused";

/**
 * Registers `personId` for an offering on behalf of `actorId`: an entitlement, and the fee as a
 * charge on the actor's house account. One transaction, re-counting spots inside it.
 */
export async function registerPerson(actorId: string, personId: string, offeringId: string): Promise<RegisterResult> {
  if (!/^[0-9a-f-]{36}$/i.test(offeringId) || !/^[0-9a-f-]{36}$/i.test(personId)) return "gone";
  if (!(await eligiblePeople(actorId)).some((p) => p.id === personId)) return "who";
  await catchUpFor(actorId);
  return sql.begin(async (tx) => {
    const [o] = await tx<{ id: string; org: string; name: string; capacity: number | null; cents: number; closed: boolean }[]>`
      select o.id, o.organization_id as org, o.name, o.capacity, coalesce(${CLOSES} < to_char(current_date, 'YYYY-MM-DD'), false) as closed,
        coalesce((select min(amount_cents) from price where offering_id = o.id), 0)::int as cents
      from offering o where o.id = ${offeringId} and o.active for update`;
    if (!o) return "gone" as const;
    if (o.closed) return "closed" as const;
    const [{ taken, mine }] = await tx<{ taken: number; mine: number }[]>`
      select count(*)::int as taken, count(*) filter (where holder_person_id = ${personId})::int as mine
      from entitlement where offering_id = ${o.id} and ${HOLDS}`;
    if (mine > 0) return "already" as const;
    if (o.capacity !== null && taken >= o.capacity) return "full" as const;
    const [acct] = await tx<{ id: string; standing: string }[]>`
      select ba.id, ba.standing::text as standing from household_member hm join billing_account ba on ba.household_id = hm.household_id
      where hm.person_id = ${actorId} order by ba.created_at limit 1 for update of ba`;
    // The unpaid-balance rule: nothing new goes on a paused account (free sign-ups still work).
    if (acct && o.cents > 0 && acct.standing === "charging_blocked") return "paused" as const;
    const [e] = await tx<{ id: string }[]>`
      insert into entitlement (organization_id, offering_id, holder_person_id, billing_account_id, status, details)
      values (${o.org}, ${o.id}, ${personId}, ${acct?.id ?? null}, 'active', ${JSON.stringify({ demo: true })}::jsonb) returning id`;
    if (acct && o.cents > 0) {
      await tx`insert into charge (organization_id, billing_account_id, person_id, charged_by_person_id, offering_id, entitlement_id, description, unit_amount_cents, amount_cents, channel)
        values (${o.org}, ${acct.id}, ${personId}, ${actorId}, ${o.id}, ${e.id}, ${`${o.name} · online`}, ${o.cents}, ${o.cents}, 'demo')`;
    }
    return "ok" as const;
  });
}

export type Line = { at: Date; kind: "charge" | "payment"; description: string; person: string | null; amountCents: number };
export type AccountDetail = {
  account: { id: string; name: string; standing: string; balanceCents: number } | null;
  lines: Line[];
  members: { id: string; firstName: string; lastName: string; relationship: string }[];
};

export async function accountDetail(personId: string): Promise<AccountDetail> {
  const [account] = await sql<NonNullable<AccountDetail["account"]>[]>`
    select ba.id, ba.name, ba.standing::text as standing,
      ((select coalesce(sum(amount_cents), 0) from charge where billing_account_id = ba.id and status = 'posted')
       - (select coalesce(sum(amount_cents), 0) from payment where billing_account_id = ba.id and status = 'succeeded'))::int as "balanceCents"
    from household_member hm join billing_account ba on ba.household_id = hm.household_id
    where hm.person_id = ${personId} order by ba.created_at limit 1`;
  if (!account) return { account: null, lines: [], members: [] };
  const [lines, members] = await Promise.all([
    sql<Line[]>`
      select * from (
        select c.occurred_at as at, 'charge' as kind, c.description, coalesce(p.preferred_name, p.first_name) as person, c.amount_cents::int as "amountCents"
        from charge c left join person p on p.id = c.person_id where c.billing_account_id = ${account.id} and c.status = 'posted'
        union all
        select coalesce(y.received_at, y.created_at), 'payment', 'Payment, ' || y.method::text, null, -y.amount_cents
        from payment y where y.billing_account_id = ${account.id} and y.status = 'succeeded'
      ) x order by at desc limit 25`,
    sql<AccountDetail["members"]>`
      select p.id, coalesce(p.preferred_name, p.first_name) as "firstName", p.last_name as "lastName", hm.relationship::text as relationship
      from household_member hm join person p on p.id = hm.person_id
      where hm.household_id = (select household_id from billing_account where id = ${account.id})
      order by hm.relationship, p.date_of_birth nulls first`,
  ]);
  return { account, lines, members };
}

/** Demo payment of the whole balance. Returns the amount paid (0 when nothing is owed). */
export async function payBalanceFor(personId: string) {
  const { account } = await accountDetail(personId);
  if (!account || account.balanceCents <= 0) return 0;
  const [{ org }] = await sql<{ org: string }[]>`select organization_id as org from billing_account where id = ${account.id}`;
  await sql`insert into payment (organization_id, billing_account_id, amount_cents, method, status, received_at, processor_ref)
    values (${org}, ${account.id}, ${account.balanceCents}, 'card', 'succeeded', now(), 'demo-pay')`;
  await catchUpFor(personId);
  return account.balanceCents;
}
