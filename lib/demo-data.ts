/**
 * Demo catalog and house-account history, so the Register and Account tabs have something to show.
 * Everything here is synthetic and marked, so it can be removed and reloaded:
 *   offerings: details.demo = true     charges: channel = 'demo'     payments: processor_ref like 'demo%'
 *   households and billing accounts it creates: names end in " (demo)"
 * Program names come from wissskating.com (lib/club.ts); the prices are made up.
 *
 * Closing dates are stored as days from today (details.closesDays), so the demo never goes stale.
 *
 * It also undoes role edits made on Club › Roles (see resetRoles) and clears the change log,
 * replaces every message with a few from the "Club office" (see seedMessages), and puts the
 * forms back to version 1 with demo signatures for most players (see seedForms), and replaces
 * every RSVP answer and attendance mark with demo ones (see seedRsvp), and puts ticket prices back
 * and replaces every ticket order with anonymous demo sales (see seedTickets).
 *
 * Run by `pnpm db:demo` (db/demo-commerce.ts) and by "Reset the demo" on the log-in page.
 * Only rinq_dev, or a database named in RINQ_DEMO_DB_OK, may be loaded.
 */
import { DEMO_RESET_LOCK } from "./locks";
import type postgres from "postgres";
import { sqlClient as sql } from "@/db/client";
import { catchUp } from "./billing-data";
import { createClosure, ensureFacility, facilityCatchUp } from "./facility-data";
import { listPersonas } from "./personas";
import { ensureDefaultRoles } from "./roles-defaults";
import { ensureClubPolicies } from "./policy-defaults";
import { myConversations } from "./messages";
import { groupsHeldOn } from "./rbac";
import { currentSeason, ensureForms } from "./forms";
import { createHash, randomInt } from "node:crypto";
import { ensurePublicSchedule, SERIES_DEFAULTS } from "./public-skating";

const DEMO = " (demo)";

/** Name, kind, ages, price in dollars, capacity, closes (days from today), when. */
const CATALOG: [string, "program_registration" | "membership", string, number, number | null, number, string][] = [
  ["Snowplow Sam", "program_registration", "Ages 2½ – under 6", 195, 24, 21, "Saturdays 9:00 am, 8 weeks from January 9"],
  ["Youth Basic Skills", "program_registration", "Ages 6 – 16", 225, 30, 21, "Saturdays 9:45 am, 8 weeks from January 9"],
  ["Hockey Basic Skills", "program_registration", "Ages 4 – 13", 240, 30, 14, "Sundays 8:00 am, 8 weeks from January 10"],
  ["Pre-Freeskate / Freeskate", "program_registration", "After Basic 6", 260, 16, 21, "Saturdays 10:30 am, 8 weeks from January 9"],
  ["Adult Lessons", "program_registration", "Age 16+", 210, 20, 28, "Tuesdays 7:30 pm, 8 weeks from January 12"],
  ["Learn to Play Hockey", "program_registration", "Youth, middle/high school, adult", 180, 40, 5, "Sundays 12:40 pm, 10 weeks from January 3"],
  ["Spring & Summer Hockey", "program_registration", "Adults", 425, 60, 75, "Weeknights, April to August"],
  ["Family membership 2026–27", "membership", "Household", 950, null, 120, "Season membership: member rates, members' sessions, voting"],
  ["Individual membership 2026–27", "membership", "One person", 575, null, 120, "Season membership for one adult"],
];
/** How many outside people already hold each program (Learn to Play is filled to one short of full). */
const FILL: Record<string, number> = { "Snowplow Sam": 9, "Youth Basic Skills": 14, "Hockey Basic Skills": 11, "Pre-Freeskate / Freeskate": 12, "Adult Lessons": 6, "Spring & Summer Hockey": 22 };

/** May the demo be (re)loaded into this database? */
export async function demoReloadAllowed() {
  const [{ name }] = await sql<{ name: string }[]>`select current_database() as name`;
  return ["rinq_dev", ...(process.env.RINQ_DEMO_DB_OK ?? "").split(",").filter(Boolean)].includes(name);
}

async function guard() {
  const [{ name }] = await sql<{ name: string }[]>`select current_database() as name`;
  const ok = ["rinq_dev", ...(process.env.RINQ_DEMO_DB_OK ?? "").split(",").filter(Boolean)];
  if (!ok.includes(name)) throw new Error(`Refusing to load demo data into "${name}". Set RINQ_DEMO_DB_OK=${name} to allow it.`);
}

/**
 * Removes earlier demo rows and loads them fresh. Returns counts for a log line.
 * Holds DEMO_RESET_LOCK throughout (on a connection of its own), so page views skip their catch-ups meanwhile.
 */
export async function loadDemo() {
  await guard();
  const held = await sql.reserve();
  try {
    await held`select pg_advisory_lock(hashtext(${DEMO_RESET_LOCK}))`;
    return await reload();
  } finally {
    await held`select pg_advisory_unlock(hashtext(${DEMO_RESET_LOCK}))`.catch(() => {});
    held.release();
  }
}

async function reload() {
  const { personas } = await listPersonas();
  const ids = personas.map((p) => p.personId).filter((x): x is string => Boolean(x));

  await sql.begin(async (tx) => {
    // The facility starts over. Sessions an earlier closure cancelled run again first (seedTickets sells them again).
    await tx`update scheduled_session s set cancelled_reason = null, cancelled_by_closure_id = null, status = (case when s.ends_at < now() then 'completed'
        when (select a.kind::text from allocation a where a.id = s.allocation_id) = 'shared' then 'tentative' else 'confirmed' end)::session_status
      where s.cancelled_by_closure_id is not null`;
    await tx`delete from locker_assignment`;
    await tx`delete from closure`;
    await tx`delete from work_order_note`;
    await tx`delete from work_order`;
    await tx`delete from equipment_reading`;
    await tx`delete from maintenance_plan`;
    await tx`delete from equipment`;
    // Remove what an earlier run made, children first.
    const like = `%${DEMO}`;
    // Billing starts over: no notices or invoices, and no history on the personas' house accounts.
    const personaAccounts = sql`select ba.id from household_member hm join billing_account ba on ba.household_id = hm.household_id where hm.person_id = any(${ids}::uuid[])`;
    await tx`delete from billing_notice`;
    await tx`update charge set invoice_id = null where invoice_id is not null`;
    await tx`update payment set invoice_id = null where invoice_id is not null`;
    await tx`delete from invoice`;
    await tx`delete from charge where billing_account_id in (${personaAccounts})`;
    await tx`delete from payment where billing_account_id in (${personaAccounts})`;
    await tx`update billing_account set standing = 'good', standing_changed_at = null where standing <> 'closed'`;
    await tx`delete from charge where channel = 'demo' or offering_id in (select id from offering where details->>'demo' = 'true') or billing_account_id in (select id from billing_account where name like ${like})`;
    await tx`delete from payment where processor_ref like 'demo%' or billing_account_id in (select id from billing_account where name like ${like})`;
    await tx`delete from entitlement where offering_id in (select id from offering where details->>'demo' = 'true')`;
    await tx`delete from price where offering_id in (select id from offering where details->>'demo' = 'true')`;
    await tx`delete from offering where details->>'demo' = 'true'`;
    await tx`delete from billing_account where name like ${like}`;
    await tx`delete from household_member where household_id in (select id from household where name like ${like})`;
    await tx`delete from household where name like ${like}`;

    const [org] = await tx<{ id: string }[]>`select id from organization order by created_at limit 1`;
    const [season] = await tx<{ id: string }[]>`select id from season where organization_id = ${org.id} order by starts_on desc limit 1`;

    // Catalog.
    const offerings = new Map<string, { id: string; cents: number; cap: number | null }>();
    for (const [name, kind, ages, dollars, cap, closes, when] of CATALOG) {
      const [o] = await tx<{ id: string }[]>`
        insert into offering (organization_id, kind, name, description, season_id, capacity, details)
        values (${org.id}, ${kind}, ${name}, ${when}, ${season?.id ?? null}, ${cap},
          ${JSON.stringify({ demo: true, ages, closesDays: closes })}::jsonb)
        returning id`;
      await tx`insert into price (organization_id, offering_id, label, amount_cents) values (${org.id}, ${o.id}, 'Season', ${dollars * 100})`;
      offerings.set(name, { id: o.id, cents: dollars * 100, cap });
    }

    // Spots already taken, by people who are not personas (deterministic: lowest ids first).
    let cursor = 0;
    const others = await tx<{ id: string }[]>`
      select id from person where organization_id = ${org.id} and not (id = any(${ids}::uuid[])) order by id limit 400`;
    for (const [name, o] of offerings) {
      const n = name === "Learn to Play Hockey" ? (o.cap ?? 1) - 1 : FILL[name] ?? 0;
      for (const p of others.slice(cursor, cursor + n)) {
        await tx`insert into entitlement (organization_id, offering_id, holder_person_id, status, details)
          values (${org.id}, ${o.id}, ${p.id}, 'active', ${JSON.stringify({ demo: true })}::jsonb)`;
      }
      cursor = (cursor + n) % Math.max(1, others.length - 60);
    }

    // A house account for every persona, with a little history and a balance.
    for (const [index, pid] of ids.entries()) {
      let [acct] = await tx<{ id: string }[]>`
        select ba.id from household_member hm join billing_account ba on ba.household_id = hm.household_id
        where hm.person_id = ${pid} order by ba.created_at limit 1`;
      if (!acct) {
        const [who] = await tx<{ last: string }[]>`select last_name as last from person where id = ${pid}`;
        const [hh] = await tx<{ id: string }[]>`
          insert into household (organization_id, name, primary_person_id) values (${org.id}, ${`${who.last} household${DEMO}`}, ${pid}) returning id`;
        await tx`insert into household_member (organization_id, household_id, person_id, relationship, can_charge) values (${org.id}, ${hh.id}, ${pid}, 'adult', true)`;
        [acct] = await tx<{ id: string }[]>`
          insert into billing_account (organization_id, household_id, name) values (${org.id}, ${hh.id}, ${`${who.last} house account${DEMO}`}) returning id`;
      }
      const [{ n: members }] = await tx<{ n: number }[]>`
        select count(*)::int n from household_member where household_id = (select household_id from billing_account where id = ${acct.id})`;
      const membership = offerings.get(members > 1 ? "Family membership 2026–27" : "Individual membership 2026–27")!;
      const lines: [string, number, number, string, string | null][] = [
        // description, cents, days ago, where, offering
        [members > 1 ? "Family membership 2026–27" : "Individual membership 2026–27", membership.cents, 40, "online", membership.id],
        ["Snack bar: hot chocolate ×2", 600, 12, "snack bar", null],
        ["Pro shop: skate sharpening", 1200, 9, "pro shop", null],
        ["Snack bar: pretzel and water", 650, 3, "snack bar", null],
      ];
      // Every third persona is in good standing, every third has a reminder, every third is paused.
      if (index % 3 === 1) lines.push(["Guest pass", 1500, 60, "front desk", null]);
      if (index % 3 === 2) lines.push(["Pro shop: skates", 12000, 100, "pro shop", null]);
      const [held] = await tx<{ id: string }[]>`
        insert into entitlement (organization_id, offering_id, holder_person_id, billing_account_id, status, valid_from, details)
        values (${org.id}, ${membership.id}, ${pid}, ${acct.id}, 'active', now() - interval '40 days', ${JSON.stringify({ demo: true })}::jsonb) returning id`;
      for (const [description, cents, ago, where, offeringId] of lines) {
        await tx`insert into charge (organization_id, billing_account_id, person_id, offering_id, entitlement_id, description, unit_amount_cents, amount_cents, channel, occurred_at)
          values (${org.id}, ${acct.id}, ${pid}, ${offeringId}, ${offeringId ? held.id : null}, ${offeringId ? `${description} · ${where}` : description}, ${cents}, ${cents}, 'demo', now() - make_interval(days => ${ago}))`;
      }
      if (index % 3 === 0) {
        await tx`insert into payment (organization_id, billing_account_id, amount_cents, method, status, received_at, processor_ref)
          values (${org.id}, ${acct.id}, ${membership.cents}, 'card', 'succeeded', now() - interval '20 days', 'demo-seed')`;
      }
    }
    await tx`delete from accounting_mapping`;
    await tx`delete from accounting_export`;
    await resetRoles(tx);
    await tx`delete from conversation_read`;
    await tx`delete from message`;
    await tx`delete from conversation`;
    await tx`delete from form_signature`;
    await tx`delete from emergency_contact`;
    await tx`delete from medical_record`;
    await tx`delete from form_version`;
    await tx`delete from form_document`;
    await seedRsvp(tx, ids);
    await tx`delete from ticket_line`;
    await tx`delete from ticket_order`;
    await tx`delete from ticket_override`;
    for (const [key, d] of Object.entries(SERIES_DEFAULTS)) {
      await tx`update ticket_series set name = ${d.name}, admission_cents = ${d.admissionCents}, rental_cents = ${d.rentalCents},
        member_discount_pct = ${d.memberDiscountPct}, capacity = ${d.capacity} where key = ${key}`;
    }
  });
  for (const { id } of await sql<{ id: string }[]>`select id from organization`) {
    await ensureDefaultRoles(id);
    // Before the billing catch-up below: a database loaded without the club's policies never pauses an account.
    await ensureClubPolicies(id);
  }
  await seedMessages(ids);
  // Bill up to today: invoices, standing, and back-dated reminders in the office threads.
  for (const { id } of await sql<{ id: string }[]>`select id from organization`) await catchUp(id);
  await seedForms(ids);
  await seedTickets();
  await seedFacility(ids);

  const [c] = await sql<{ o: number; e: number; ch: number }[]>`
    select (select count(*)::int from offering where details->>'demo' = 'true') o,
      (select count(*)::int from entitlement where offering_id in (select id from offering where details->>'demo' = 'true')) e,
      (select count(*)::int from charge where channel = 'demo') ch`;
  return { offerings: c.o, registrations: c.e, charges: c.ch, personas: ids.length };
}

type Tx = postgres.TransactionSql<Record<string, never>>;

/**
 * The building: the drawn plan as it was, two weeks of plant readings twice a day (compressor 2's
 * oil pressure has just dropped below range), three work orders (#40 done, #41 the Zamboni's
 * hydraulic leak, #42 a leak the first persona reported) and the rink closed next Saturday 9 to 5
 * while the Zamboni is repaired, applied like any closure: sessions cancelled, tickets refunded,
 * families messaged. The Zamboni's 200-hour service comes due in 10 engine hours.
 */
async function seedFacility(personIds: string[]) {
  for (const { id: org, tz } of await sql<{ id: string; tz: string }[]>`select id, timezone tz from organization`) {
    await ensureFacility(org, { restore: true });
    const [admin] = await sql<{ id: string }[]>`select ra.person_id id from role_assignment ra join role_type rt on rt.id = ra.role_type_id
      where rt.key = 'club_admin' and ra.scope_group_id is null and ra.organization_id = ${org} order by ra.created_at limit 1`;
    const equipment = await sql<{ id: string; name: string; readings: Record<string, { min: number; max: number }> }[]>`
      select id, name, readings from equipment where organization_id = ${org}`;
    if (!admin || !equipment.length) continue;
    const HOURS = 1854, READS = 28;
    const rows: { e: string; k: string; v: number; ago: number }[] = [];
    for (const e of equipment) {
      for (const [key, r] of Object.entries(e.readings)) {
        for (let i = 0; i < READS; i++) {
          const ago = (READS - 1 - i) * 12 + 2; // hours ago: 8 am and 8 pm-ish, the latest two hours ago
          let v = key === "hours" ? HOURS - (READS - 1 - i) * 2 : (r.min + r.max) / 2 + (((i * 7) % 5) - 2) * (r.max - r.min) / 10;
          if (e.name === "Compressor 2" && key === "oil" && i === READS - 1) v = 24;
          rows.push({ e: e.id, k: key, v: Math.round(v * 10) / 10, ago });
        }
      }
    }
    await sql`insert into equipment_reading (organization_id, equipment_id, key, value, taken_at)
      select ${org}, r.e, r.k, r.v, now() - make_interval(hours => r.ago) from json_to_recordset(${JSON.stringify(rows)}::json) as r(e uuid, k text, v numeric, ago int)`;
    await sql`update maintenance_plan m set last_done_hours = ${HOURS - 190}, last_done_at = now() - interval '30 days'
      from equipment e where e.id = m.equipment_id and e.organization_id = ${org} and e.name = 'Zamboni'`;

    const room = async (name: string) => (await sql<{ id: string }[]>`select id from space where organization_id = ${org} and name = ${name} and parent_space_id is null limit 1`)[0]?.id ?? null;
    const [zamboni, ladies, lobby, rink] = await Promise.all([room("Zamboni room"), room("Women's room"), room("Entrance and lobby"), room("Main rink")]);
    if (!zamboni || !ladies || !lobby || !rink) continue;
    const zEq = equipment.find((e) => e.name === "Zamboni")?.id ?? null;
    await sql`insert into work_order (organization_id, number, space_id, title, description, status, priority, assignee_company, cost_cents, done_at, created_at, updated_at)
      values (${org}, 40, ${lobby}, 'Replace lobby light', 'The light over the front doors flickers.', 'done', 'normal', null, 8500, now() - interval '7 days', now() - interval '9 days', now() - interval '7 days')`;
    const [w41] = await sql<{ id: string }[]>`insert into work_order (organization_id, number, space_id, equipment_id, title, description, status, priority, assignee_company, reporter_person_id, created_at, updated_at)
      values (${org}, 41, ${zamboni}, ${zEq}, 'Zamboni: hydraulic leak', 'Hydraulic fluid under the conditioner after every flood.', 'waiting', 'urgent', 'Ice equipment service', ${admin.id},
        now() - interval '3 days', now() - interval '2 days') returning id`;
    await sql`insert into work_order_note (organization_id, work_order_id, author_person_id, body, created_at)
      values (${org}, ${w41.id}, ${admin.id}, 'The service company has the part on order and can fix it Saturday. The rink is closed while they work.', now() - interval '2 days')`;
    await sql`insert into work_order (organization_id, number, space_id, title, description, status, priority, reporter_person_id, created_at, updated_at)
      values (${org}, 42, ${ladies}, 'Women''s room sink leaking', 'The left sink drips under the counter.', 'open', 'normal', ${personIds[0] ?? null}, now() - interval '1 day', now() - interval '1 day')`;

    // Next Saturday (never today), 9 to 5 in the club's time zone.
    const [sat] = await sql<{ a: string; b: string }[]>`with d as (select (now() at time zone ${tz})::date as today)
      select ((today + (7 - extract(dow from today)::int + 6) % 7 + case when extract(dow from today) = 6 then 7 else 0 end) + time '09:00') at time zone ${tz} as a,
        ((today + (7 - extract(dow from today)::int + 6) % 7 + case when extract(dow from today) = 6 then 7 else 0 end) + time '17:00') at time zone ${tz} as b from d`;
    const closed = await createClosure(admin.id, { spaceId: rink, startsAt: new Date(sat.a), endsAt: new Date(sat.b), reason: "the ice resurfacer is being repaired", workOrderNumber: 41 });
    if (typeof closed !== "object") throw new Error(`Demo reset: closing the rink failed (${closed})`);
    // The demo answers were seeded (seedRsvp) before this closure; a session it cancelled has nothing to answer.
    await sql`delete from session_participant sp using scheduled_session s
      where s.id = sp.session_id and s.cancelled_by_closure_id = ${closed.id}
        and sp.rsvp_demo and sp.attendance is null and sp.checked_in_at is null and sp.entitlement_id is null`;
    await facilityCatchUp(org);
  }
}

/**
 * Anonymous demo sales on public skating, so the Front desk and the Calendar have something to show:
 * - sessions starting in the next 14 days: online orders filling 20–60% of capacity, not yet used;
 * - sessions that ended in the last 14 days: online and door orders, all checked in.
 * Every order is "Demo guest", flagged demo, tied to nobody. Sizes come from a hash of
 * (session, order number), so the counts are the same after every reset; codes are random.
 */
async function seedTickets() {
  const ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";
  const code = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  const byte = (s: string, i = 0) => createHash("md5").update(s).digest()[i];
  for (const { id: org } of await sql<{ id: string }[]>`select id from organization`) {
    await ensurePublicSchedule(org);
    const sessions = await sql<{ id: string; cap: number; adm: number; rent: number; past: boolean; startsAt: Date }[]>`
      select s.id, ts.capacity cap, ts.admission_cents adm, ts.rental_cents rent, s.ends_at <= now() as past, s.starts_at as "startsAt"
      from scheduled_session s join allocation a on a.id = s.allocation_id join ticket_series ts on ts.id = a.ticket_series_id
      where s.organization_id = ${org} and a.kind = 'public' and s.status <> 'cancelled'
        and ((s.starts_at > now() and s.starts_at < now() + interval '14 days') or (s.ends_at <= now() and s.starts_at > now() - interval '14 days'))`;
    const orders: object[] = [];
    const lines: object[] = [];
    for (const s of sessions) {
      if (!s.past && s.startsAt <= new Date()) continue;
      const target = Math.floor(s.cap * (20 + (byte(s.id) % 41)) / 100);
      let sold = 0;
      for (let i = 0; sold < target; i++) {
        const h = (k: number) => byte(`${s.id}:${i}`, k);
        const heads = Math.min(1 + (h(0) % 4), target - sold);
        const under4 = heads > 1 && h(1) % 6 === 0 ? 1 : 0;
        const adults = heads - under4;
        const rentals = Math.min(adults, h(2) % 3);
        const door = s.past && h(3) % 10 >= 7;
        const c = code();
        orders.push({ c, s: s.id, ch: door ? "door" : "online", st: s.past ? "checked_in" : "valid", t: adults * s.adm + rentals * s.rent, m: s.past ? 5 + (h(4) % 40) : null });
        if (adults) lines.push({ c, k: "admission", q: adults, u: s.adm, a: adults * s.adm });
        if (under4) lines.push({ c, k: "under4", q: under4, u: 0, a: 0 });
        if (rentals) lines.push({ c, k: "rental", q: rentals, u: s.rent, a: rentals * s.rent });
        sold += heads;
      }
    }
    if (!orders.length) continue;
    await sql.begin(async (tx) => {
      await tx`insert into ticket_order (organization_id, session_id, code, buyer_name, channel, status, total_cents, checked_in_at, demo, created_at)
        select ${org}, o.s, o.c, 'Demo guest', o.ch::ticket_channel, o.st::ticket_status, o.t,
          case when o.m is not null then s.starts_at + make_interval(mins => o.m) end, true,
          case when o.ch = 'door' then s.starts_at + make_interval(mins => coalesce(o.m, 0)) else least(now(), s.starts_at) - interval '2 days' end
        from json_to_recordset(${JSON.stringify(orders)}::json) as o(c text, s uuid, ch text, st text, t int, m int)
        join scheduled_session s on s.id = o.s`;
      await tx`insert into ticket_line (organization_id, order_id, kind, quantity, unit_cents, discount_pct, amount_cents)
        select ${org}, o.id, l.k::ticket_line_kind, l.q, l.u, 0, l.a
        from json_to_recordset(${JSON.stringify(lines)}::json) as l(c text, k text, q int, u int, a int)
        join ticket_order o on o.code = l.c`;
    });
  }
}

/**
 * Clears every answer and attendance mark (rows that exist only for them go; shared-skate sign-ups
 * stay as the schedule seed made them), then seeds demo ones, picked by a hash of (person, session)
 * so they're the same after every reset:
 * - answers for about 70% of expected players on team sessions in the next 14 days, mostly Going,
 *   no notes, none for the personas' households (so each persona has something to answer);
 * - attendance for about 90% of team sessions that ended in the last 30 days, for every expected
 *   player, so a taken session has no blanks.
 */
async function seedRsvp(tx: Tx, personIds: string[]) {
  const team = tx`select s.id from scheduled_session s join allocation a on a.id = s.allocation_id where a.kind = 'program' and s.status <> 'cancelled'`;
  await tx`delete from session_participant sp using scheduled_session s, allocation a
    where s.id = sp.session_id and a.id = s.allocation_id and a.kind = 'program'
      and sp.role = 'participant' and sp.checked_in_at is null and sp.entitlement_id is null`;
  await tx`update session_participant set rsvp = null, rsvp_note = null, rsvp_at = null, rsvp_by_person_id = null, rsvp_demo = false,
      attendance = null, attendance_at = null, attendance_by_person_id = null, attendance_demo = false
    where rsvp is not null or rsvp_note is not null or attendance is not null or rsvp_demo or attendance_demo`;
  const pairs = (when: postgres.PendingQuery<postgres.Row[]>) => tx`
    select distinct s.id sid, s.organization_id org, s.starts_at, s.ends_at, gm.person_id pid,
      get_byte(decode(md5(s.id::text || gm.person_id::text), 'hex'), 0) b0,
      get_byte(decode(md5(s.id::text || gm.person_id::text), 'hex'), 1) b1,
      get_byte(decode(md5(s.id::text), 'hex'), 0) sb
    from scheduled_session s join session_eligible_group e on e.session_id = s.id
    join group_member gm on gm.group_id = e.group_id and (gm.ends_on is null or gm.ends_on >= current_date)
    where s.id in (${team}) and ${when}`;
  await tx`
    with family as (
      select unnest(${personIds}::uuid[]) id
      union select minor_person_id from guardianship where guardian_person_id = any(${personIds}::uuid[])
      union select hm2.person_id from household_member hm join household_member hm2 on hm2.household_id = hm.household_id where hm.person_id = any(${personIds}::uuid[])
    ), p as (${pairs(tx`s.starts_at > now() and s.starts_at < now() + interval '14 days'`)})
    insert into session_participant (organization_id, session_id, person_id, role, status, rsvp, rsvp_at, rsvp_demo)
    select org, sid, pid, 'participant', 'signed_up',
      (case when b1 < 205 then 'going' when b1 < 230 then 'maybe' else 'not_going' end)::rsvp_answer,
      now() - make_interval(hours => 1 + b1 % 72), true
    from p where b0 < 179 and pid not in (select id from family where id is not null)
    on conflict (session_id, person_id, role) do update set rsvp = excluded.rsvp, rsvp_at = excluded.rsvp_at, rsvp_demo = true`;
  await tx`
    with p as (${pairs(tx`s.ends_at <= now() and s.starts_at > now() - interval '30 days'`)})
    insert into session_participant (organization_id, session_id, person_id, role, status, attendance, attendance_at, attendance_demo)
    select org, sid, pid, 'participant', 'signed_up',
      (case when b1 < 225 then 'present' when b1 < 243 then 'absent' else 'excused' end)::attendance_mark,
      least(now(), ends_at + interval '1 hour'), true
    from p where sb < 230
    on conflict (session_id, person_id, role) do update set attendance = excluded.attendance, attendance_at = excluded.attendance_at, attendance_demo = true`;
}

/**
 * Undo what board members changed on Club › Roles, using the change log (audit_event) itself:
 * roles created or copied there are deleted with their assignments; assignments given there are
 * deleted and ones ended there reopened; edited roles get back the name, description, category
 * and permissions from their earliest "before"; retired roles come back. Then the log is cleared.
 */
async function resetRoles(tx: Tx) {
  const made = (await tx<{ id: string }[]>`select distinct entity_id as id from audit_event where action in ('role.create', 'role.copy') and entity_id is not null`).map((r) => r.id);
  await tx`delete from role_assignment where created_by_person_id is not null or role_type_id = any(${made}::uuid[])`;
  await tx`update role_assignment set ends_on = null, ended_by_person_id = null where ended_by_person_id is not null`;
  await tx`delete from role_permission where role_type_id = any(${made}::uuid[])`;
  await tx`delete from role_type where id = any(${made}::uuid[])`;
  // Earliest "before" per role for each kind of edit.
  const firsts = await tx<{ id: string; action: string; before: { name?: string; description?: string | null; category?: string | null; permissions?: string[] } }[]>`
    select distinct on (entity_id, action) entity_id as id, action, before from audit_event
    where action in ('role.update', 'role.permissions') and entity_id is not null and before is not null
    order by entity_id, action, at`;
  for (const f of firsts) {
    if (f.action === "role.update") {
      await tx`update role_type set name = ${f.before.name ?? ""}, description = ${f.before.description ?? null}, tier = ${f.before.category ?? null} where id = ${f.id}`;
    } else {
      await tx`delete from role_permission where role_type_id = ${f.id}`;
      for (const p of f.before.permissions ?? []) {
        await tx`insert into role_permission (organization_id, role_type_id, permission) select organization_id, id, ${p} from role_type where id = ${f.id}`;
      }
    }
  }
  await tx`update role_type set retired_at = null where id in (select entity_id from audit_event where action = 'role.retire')`;
  await tx`delete from audit_event`;
}

/**
 * Messages a fresh demo starts with. All are from the "Club office" with no author, so no
 * made-up words are put in a real person's mouth: one club announcement per club, an unread
 * welcome in each persona's office thread, and a pinned announcement in their first group chat.
 */
async function seedMessages(personIds: string[]) {
  const post = (conv: string, body: string, opts: { announce?: boolean; ago?: string } = {}) => sql`
    insert into message (organization_id, conversation_id, as_office, body, is_announcement, pinned_at, created_at)
    select organization_id, id, true, ${body}, ${Boolean(opts.announce)}, ${opts.announce ? sql`now()` : null}, now() - ${opts.ago ?? "0 seconds"}::interval
    from conversation where id = ${conv}`;
  const done = new Set<string>();
  for (const pid of personIds) {
    const convs = await myConversations(pid);
    const club = convs.find((c) => c.kind === "club");
    if (club && !done.has(club.id)) {
      done.add(club.id);
      await post(club.id, "Rink schedule for the holidays is on the Calendar tab. The office is closed December 24–26.", { announce: true, ago: "2 days" });
    }
    const office = convs.find((c) => c.kind === "office");
    if (office) await post(office.id, "Welcome to RINQ. Questions about registration, your account or anything else? Write here and the club office will answer.");
    // A team they manage, else a team they're on, else their first chat.
    const managed = await groupsHeldOn(pid, "team.manage");
    const onRoster = (await sql<{ id: string }[]>`select group_id id from group_member where person_id = ${pid} and (ends_on is null or ends_on >= current_date)`).map((r) => r.id);
    const teams = new Set((await sql<{ id: string }[]>`select id from person_group where kind = 'team'`).map((r) => r.id));
    const chats = convs.filter((c) => c.kind === "group" && !done.has(c.id));
    const team = [managed, onRoster].map((ids) => chats.find((c) => teams.has(c.groupId!) && ids.includes(c.groupId!))).find(Boolean) ?? chats[0];
    if (team) {
      done.add(team.id);
      await post(team.id, `Welcome to the ${team.title} chat. Ice times are on the Calendar; post here if you can't make one.`, { announce: true, ago: "1 day" });
    }
  }
}

/**
 * Version 1 of each form, and demo signatures (no signer, marked demo) on the waiver, code of
 * conduct and medical review for about 85% of rostered players, picked by a hash of their id so
 * the same players are left over after every reset; every group of 10 or more keeps at least one. Nothing for the personas' households, so
 * each persona sees what to sign. No medical details or contacts: those would be made up about
 * real people.
 */
async function seedForms(personIds: string[]) {
  for (const { id: org } of await sql<{ id: string }[]>`select id from organization`) {
    await ensureForms(org);
    const season = await currentSeason(org);
    if (!season) continue;
    await sql`
      with family as (
        select unnest(${personIds}::uuid[]) id
        union select minor_person_id from guardianship where guardian_person_id = any(${personIds}::uuid[])
        union select hm2.person_id from household_member hm join household_member hm2 on hm2.household_id = hm.household_id where hm.person_id = any(${personIds}::uuid[])
      ), ranked as (
        select gm.person_id id, count(*) over (partition by gm.group_id) n,
          row_number() over (partition by gm.group_id order by md5(gm.person_id::text)) r
        from group_member gm join person_group pg on pg.id = gm.group_id
        where pg.organization_id = ${org} and pg.kind::text in ('team', 'program', 'level') and (gm.ends_on is null or gm.ends_on >= current_date)
      ), left_out as (
        -- every group of 10 or more keeps at least one player who still owes forms, so each roster shows the flag
        select id from ranked where n >= 10 and r = 1
      ), asked as (
        select distinct gm.person_id id from group_member gm join person_group pg on pg.id = gm.group_id
        where pg.organization_id = ${org} and pg.kind::text in ('team', 'program', 'level') and (gm.ends_on is null or gm.ends_on >= current_date)
          and gm.person_id not in (select id from family where id is not null)
          and get_byte(decode(md5(gm.person_id::text), 'hex'), 0) < 218
          and gm.person_id not in (select id from left_out)
      )
      insert into form_signature (organization_id, version_id, subject_person_id, signer_person_id, season_id, signed_name, demo, signed_at)
      select ${org}, v.id, a.id, null, ${season.id}, 'Demo signature', true,
        greatest(s.starts_on::timestamptz, now() - make_interval(days => get_byte(decode(md5(a.id::text), 'hex'), 1) % 60))
      from asked a cross join form_document d join form_version v on v.document_id = d.id and v.version = 1
      join season s on s.id = ${season.id}
      where d.organization_id = ${org} and d.kind::text in ('waiver', 'conduct', 'medical')`;
  }
}
