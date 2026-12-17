/**
 * Messaging rules: who is in which conversation, posting, announcements, moderation,
 * the shared office inbox and unread counts. Membership is computed every time from
 * rosters, guardianships and permissions, never stored, so leaving a team or ending a
 * guardianship takes effect at once. Nothing is sent by email or text in the demo.
 *
 * - Group chat for group G (team, program, level; a division is a program or level with
 *   teams under it): the roster of G and every group under it, guardians of minors on it
 *   (receives_messages, not ended), and people holding team.manage, messages.moderate or
 *   messages.announce on G or a group above it. Club-wide holders of those may open any
 *   group chat but it isn't listed or counted for them.
 * - Office thread: one per member, with the club office. Inbox holders share all of them.
 * - Club announcements: everyone reads; club-wide announcers post.
 */
import type postgres from "postgres";
import { sqlClient as sql } from "@/db/client";
import { can, descendants, groupsWhere, holdingsOf } from "./rbac";
import type { PermissionKey } from "./permissions";

type Tx = postgres.TransactionSql<Record<string, never>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (x: unknown): x is string => typeof x === "string" && UUID.test(x);
const CHAT_KINDS = ["team", "program", "level"];
const LEAD: PermissionKey[] = ["team.manage", "messages.moderate", "messages.announce"];
const MAX = 2000;

export type Kind = "group" | "office" | "club";
export type Conv = { id: string; kind: Kind; title: string; groupId: string | null; ownerId: string | null; unread: number; last: string | null; lastAt: string | null };
export type Msg = { id: string; author: string; mine: boolean; asOffice: boolean; body: string | null; announcement: boolean; pinned: boolean; removed: boolean; at: string };
export type Code = "ok" | "notfound" | "denied" | "invalid";

async function orgOf(personId: string) {
  if (!isId(personId)) return null;
  const [p] = await sql<{ org: string }[]>`select organization_id as org from person where id = ${personId}`;
  return p?.org ?? null;
}

/** Group ids whose chat is listed for the person: roster and guardian routes walk up; group-held lead roles walk down. */
async function listedGroups(personId: string, org: string): Promise<string[]> {
  // Groups any lead permission is held on (not club-wide), and everything under them: one query for the three permissions.
  const scopes = [...(await holdingsOf(personId, LEAD)).values()].flat().filter((x): x is string => x !== null);
  const held = await descendants([...new Set(scopes)]);
  const rows = await sql<{ id: string }[]>`
    with recursive base(id) as (
      select gm.group_id from group_member gm where gm.person_id = ${personId}
        and (gm.ends_on is null or gm.ends_on >= current_date)
      union
      select gm.group_id from guardianship g join group_member gm on gm.person_id = g.minor_person_id
        where g.guardian_person_id = ${personId} and g.receives_messages and g.ended_at is null
          and (gm.ends_on is null or gm.ends_on >= current_date)
    ), up(id) as (
      select id from base
      union
      select g.parent_group_id from person_group g join up on g.id = up.id where g.parent_group_id is not null
    )
    select pg.id from person_group pg
    where pg.organization_id = ${org} and pg.kind::text = any(${CHAT_KINDS})
      and (pg.id in (select id from up) or pg.id = any(${held}::uuid[]))`;
  return rows.map((r) => r.id);
}

/** Club-wide holders of a lead permission may open any group chat. */
async function anyGroup(personId: string) {
  for (const p of LEAD) if ((await groupsWhere(personId, p)) === "club") return true;
  return false;
}

type Row = { id: string; kind: Kind; groupId: string | null; ownerId: string | null; org: string };
async function convRow(id: string) {
  if (!isId(id)) return null;
  const [c] = await sql<Row[]>`select id, kind::text as kind, group_id as "groupId", person_id as "ownerId", organization_id as org from conversation where id = ${id}`;
  return c ?? null;
}

/** For the Messages poll (app/messages/latest): may the person open this conversation id? */
export async function mayRead(personId: string, conversationId: string) {
  const c = await convRow(conversationId);
  return c ? mayOpen(personId, c) : false;
}

/** May the person read (and so post in, subject to the posting rules) this conversation? */
async function mayOpen(personId: string, c: Row) {
  const org = await orgOf(personId);
  if (!org || org !== c.org) return false;
  if (c.kind === "club") return true;
  if (c.kind === "office") return c.ownerId === personId || (await can(personId, "messages.inbox"));
  if (!c.groupId) return false;
  return (await listedGroups(personId, org)).includes(c.groupId) || (await anyGroup(personId));
}

async function ensure(org: string, personId: string, groups: string[]) {
  await sql`insert into conversation (organization_id, kind, person_id) values (${org}, 'office', ${personId}) on conflict do nothing`;
  await sql`insert into conversation (organization_id, kind) select ${org}, 'club' where not exists (select 1 from conversation where organization_id = ${org} and kind = 'club') on conflict do nothing`;
  if (groups.length) {
    await sql`insert into conversation (organization_id, kind, group_id) select ${org}, 'group', g from unnest(${groups}::uuid[]) g on conflict do nothing`;
  }
}

const UNREAD = (personId: string) => sql`
  (select count(*)::int from message m where m.conversation_id = c.id and m.removed_at is null
    and m.author_person_id is distinct from ${personId}
    and m.created_at > coalesce((select r.last_read_at from conversation_read r where r.conversation_id = c.id and r.person_id = ${personId}), '-infinity'))`;

/** The person's conversations: their Club office thread, club announcements, then group chats by name. */
export async function myConversations(personId: string): Promise<Conv[]> {
  const org = await orgOf(personId);
  if (!org) return [];
  const groups = await listedGroups(personId, org);
  await ensure(org, personId, groups);
  return sql<Conv[]>`
    select c.id, c.kind::text as kind,
      case c.kind when 'office' then 'Club office' when 'club' then 'Club announcements' else g.name end as title,
      c.group_id as "groupId", c.person_id as "ownerId", ${UNREAD(personId)} as unread,
      (select case when m.removed_at is null then m.body else 'Removed by a moderator' end from message m where m.conversation_id = c.id order by m.created_at desc limit 1) as last,
      (select m.created_at::text from message m where m.conversation_id = c.id order by m.created_at desc limit 1) as "lastAt"
    from conversation c left join person_group g on g.id = c.group_id
    where c.organization_id = ${org}
      and ((c.kind = 'office' and c.person_id = ${personId}) or c.kind = 'club' or c.group_id = any(${groups}::uuid[]))
    order by case c.kind when 'office' then 0 when 'club' then 1 else 2 end, g.name`;
}

/** People a group chat reaches: roster (guardians in place of minors who have them) and group-held leads. */
async function reach(c: Row, posterId: string) {
  if (c.kind === "office") {
    if (posterId === c.ownerId) return 0;
    const [r] = await sql<{ n: number }[]>`select count(*)::int n from contact_point where person_id = ${c.ownerId}`;
    return r.n > 0 ? 1 : 0;
  }
  if (c.kind === "club") {
    const [r] = await sql<{ n: number }[]>`select count(distinct cp.person_id)::int n from contact_point cp join person p on p.id = cp.person_id
      where p.organization_id = ${c.org} and p.id <> ${posterId}`;
    return r.n;
  }
  const [r] = await sql<{ n: number }[]>`
    with recursive down(id) as (
      select ${c.groupId}::uuid union select g.id from person_group g join down on g.parent_group_id = down.id
    ), up(id) as (
      select ${c.groupId}::uuid union select g.parent_group_id from person_group g join up on g.id = up.id where g.parent_group_id is not null
    ), roster as (
      select distinct gm.person_id from group_member gm where gm.group_id in (select id from down) and (gm.ends_on is null or gm.ends_on >= current_date)
    ), people as (
      select r.person_id as id from roster r
        where not exists (select 1 from guardianship g where g.minor_person_id = r.person_id and g.receives_messages and g.ended_at is null)
      union
      select g.guardian_person_id from roster r join guardianship g on g.minor_person_id = r.person_id and g.receives_messages and g.ended_at is null
      union
      select ra.person_id from role_assignment ra join role_type rt on rt.id = ra.role_type_id and rt.retired_at is null
        join role_permission rp on rp.role_type_id = rt.id and rp.permission = any(${LEAD as string[]})
        where ra.scope_group_id in (select id from up) and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)
    )
    select count(distinct p.id)::int n from people p where p.id <> ${posterId} and exists (select 1 from contact_point cp where cp.person_id = p.id)`;
  return r.n;
}

async function mayModerate(personId: string, c: Row) {
  if (c.kind === "group") return can(personId, "messages.moderate", c.groupId!);
  if (c.kind === "club") return (await groupsWhere(personId, "messages.announce")) === "club";
  return can(personId, "messages.inbox");
}
async function mayAnnounce(personId: string, c: Row) {
  if (c.kind === "group") return can(personId, "messages.announce", c.groupId!);
  if (c.kind === "club") return (await groupsWhere(personId, "messages.announce")) === "club";
  return false;
}

/** Open a conversation the person may read, and mark it read. Null when they may not (or it doesn't exist). */
export async function openConversation(personId: string, conversationId: string) {
  const c = await convRow(conversationId);
  if (!c || !(await mayOpen(personId, c))) return null;
  const [title] = await sql<{ t: string }[]>`
    select case ${c.kind} when 'office' then coalesce((select 'Club office · ' || first_name || ' ' || last_name from person where id = ${c.ownerId} and id <> ${personId}), 'Club office')
      when 'club' then 'Club announcements' else (select name from person_group where id = ${c.groupId}) end as t`;
  const messages = await sql<Msg[]>`
    select m.id, case when m.as_office then 'Club office' || coalesce(' · ' || a.first_name, '') else coalesce(a.first_name || ' ' || a.last_name, 'Someone') end as author,
      (m.author_person_id = ${personId}) is true as mine, m.as_office as "asOffice",
      case when m.removed_at is null then m.body end as body, m.is_announcement as announcement,
      m.pinned_at is not null and m.removed_at is null as pinned, m.removed_at is not null as removed,
      to_char(m.created_at at time zone o.timezone, 'Mon FMDD, FMHH12:MI am') as at
    from message m left join person a on a.id = m.author_person_id join organization o on o.id = m.organization_id
    where m.conversation_id = ${c.id} order by m.created_at, m.id`;
  await sql`insert into conversation_read (conversation_id, person_id, last_read_at) values (${c.id}, ${personId}, now())
    on conflict (conversation_id, person_id) do update set last_read_at = now()`;
  const isOwner = c.kind === "office" && c.ownerId === personId;
  const inbox = c.kind === "office" && !isOwner;
  const post = c.kind === "club" ? await mayAnnounce(personId, c) : true;
  return {
    conv: { id: c.id, kind: c.kind, title: title.t, groupId: c.groupId, ownerId: c.ownerId },
    messages,
    can: { post, announce: c.kind === "group" ? await mayAnnounce(personId, c) : false, moderate: await mayModerate(personId, c), pin: c.kind !== "office" && (await mayModerate(personId, c)), asOffice: inbox },
    reach: await reach(c, personId),
  };
}

export async function postMessage(personId: string, conversationId: string, body: string, opts: { announcement?: boolean }): Promise<Code> {
  const c = await convRow(conversationId);
  if (!c || !(await mayOpen(personId, c))) return "notfound";
  const text = typeof body === "string" ? body.trim() : "";
  if (!text || text.length > MAX || text.includes("\u0000")) return "invalid";
  let announcement = Boolean(opts.announcement);
  if (c.kind === "club") {
    if (!(await mayAnnounce(personId, c))) return "denied";
    announcement = true;
  } else if (announcement && !(await mayAnnounce(personId, c))) return "denied";
  const asOffice = c.kind === "office" && c.ownerId !== personId;
  await sql`insert into message (organization_id, conversation_id, author_person_id, as_office, body, is_announcement, pinned_at, pinned_by_person_id)
    values (${c.org}, ${c.id}, ${personId}, ${asOffice}, ${text}, ${announcement}, ${announcement ? sql`now()` : null}, ${announcement ? personId : null})`;
  await sql`insert into conversation_read (conversation_id, person_id, last_read_at) values (${c.id}, ${personId}, now())
    on conflict (conversation_id, person_id) do update set last_read_at = now()`;
  return "ok";
}

async function moderate(personId: string, messageId: string, change: (tx: Tx, m: { id: string; org: string; body: string; pinned: boolean }) => Promise<string | null>): Promise<Code> {
  if (!isId(messageId)) return "notfound";
  const [m] = await sql<{ id: string; conv: string; org: string; body: string; pinned: boolean; removed: boolean }[]>`
    select id, conversation_id as conv, organization_id as org, body, pinned_at is not null as pinned, removed_at is not null as removed from message where id = ${messageId}`;
  if (!m) return "notfound";
  const c = await convRow(m.conv);
  if (!c || !(await mayOpen(personId, c))) return "notfound";
  if (!(await mayModerate(personId, c))) return "denied";
  if (m.removed) return "invalid";
  const [{ where }] = await sql<{ where: string }[]>`select case ${c.kind} when 'club' then 'Club announcements' when 'office' then 'a Club office thread'
    else (select name from person_group where id = ${c.groupId}) end as where`;
  return sql.begin(async (tx) => {
    const action = await change(tx, m);
    if (!action) return "invalid" as const;
    await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
      values (${m.org}, ${personId}, ${action}, 'message', ${m.id}, ${JSON.stringify({ body: m.body.slice(0, 200), pinned: m.pinned, where })}::jsonb, null)`;
    return "ok" as const;
  });
}

export function setPinned(personId: string, messageId: string, pinned: boolean) {
  return moderate(personId, messageId, async (tx, m) => {
    const c = (await tx<{ kind: string }[]>`select c.kind::text as kind from message m join conversation c on c.id = m.conversation_id where m.id = ${m.id}`)[0];
    if (c.kind === "office" || m.pinned === pinned) return null;
    await tx`update message set pinned_at = ${pinned ? tx`now()` : null}, pinned_by_person_id = ${pinned ? personId : null} where id = ${m.id}`;
    return pinned ? "message.pin" : "message.unpin";
  });
}

export function removeMessage(personId: string, messageId: string) {
  return moderate(personId, messageId, async (tx, m) => {
    await tx`update message set removed_at = now(), removed_by_person_id = ${personId}, pinned_at = null where id = ${m.id}`;
    return "message.remove";
  });
}

export type Thread = { id: string; member: string; last: string | null; at: string | null; waiting: boolean };
/** The shared Club inbox: every member's office thread, Waiting first. Null without messages.inbox. */
export async function inbox(personId: string): Promise<null | { threads: Thread[]; groups: { id: string; title: string }[] }> {
  const org = await orgOf(personId);
  if (!org || !(await can(personId, "messages.inbox"))) return null;
  const threads = await sql<Thread[]>`
    select c.id, p.first_name || ' ' || p.last_name as member, l.body as last,
      to_char(l.created_at at time zone o.timezone, 'Mon FMDD, FMHH12:MI am') as at, coalesce(not l.as_office, false) as waiting
    from conversation c join person p on p.id = c.person_id join organization o on o.id = c.organization_id
    join lateral (select m.body, m.as_office, m.created_at from message m where m.conversation_id = c.id and m.removed_at is null order by m.created_at desc limit 1) l on true
    where c.organization_id = ${org} and c.kind = 'office' and c.person_id <> ${personId}
    order by coalesce(not l.as_office, false) desc, l.created_at desc`;
  let groups: { id: string; title: string }[] = [];
  if (await anyGroup(personId)) {
    const all = (await sql<{ id: string }[]>`select id from person_group where organization_id = ${org} and kind::text = any(${CHAT_KINDS})`).map((g) => g.id);
    await sql`insert into conversation (organization_id, kind, group_id) select ${org}, 'group', g from unnest(${all}::uuid[]) g on conflict do nothing`;
    groups = await sql<{ id: string; title: string }[]>`select c.id, g.name as title from conversation c join person_group g on g.id = c.group_id
      where c.organization_id = ${org} order by g.name`;
  }
  return { threads, groups };
}

/** Badge count: unread in your own conversations, plus Waiting office threads if you hold the inbox. */
/**
 * Runs on every page (the top bar), so it only reads: no conversations are created here.
 * A conversation that doesn't exist yet has no messages, so it adds nothing to the count.
 */
export async function unreadTotal(personId: string) {
  const org = await orgOf(personId);
  if (!org) return 0;
  const [groups, inboxHolder] = await Promise.all([listedGroups(personId, org), can(personId, "messages.inbox")]);
  const [{ own }] = await sql<{ own: number }[]>`
    select coalesce(sum(${UNREAD(personId)}), 0)::int as own from conversation c
    where c.organization_id = ${org}
      and ((c.kind = 'office' and c.person_id = ${personId}) or c.kind = 'club' or c.group_id = any(${groups}::uuid[]))`;
  if (!inboxHolder) return own;
  // Waiting office threads: the latest message in a member's thread came from the member, not the office (as in inbox()).
  const [{ waiting }] = await sql<{ waiting: number }[]>`
    select count(*)::int as waiting from conversation c
    join lateral (select m.as_office from message m where m.conversation_id = c.id and m.removed_at is null order by m.created_at desc limit 1) l on true
    where c.organization_id = ${org} and c.kind = 'office' and c.person_id <> ${personId} and not l.as_office`;
  return own + waiting;
}

/** The chat for a group, if the person may open it (for the Teams page link). */
export async function conversationForGroup(personId: string, groupId: string) {
  const org = await orgOf(personId);
  if (!org || !isId(groupId)) return null;
  const [g] = await sql<{ id: string }[]>`select id from person_group where id = ${groupId} and organization_id = ${org} and kind::text = any(${CHAT_KINDS})`;
  if (!g) return null;
  if (!(await listedGroups(personId, org)).includes(groupId) && !(await anyGroup(personId))) return null;
  await sql`insert into conversation (organization_id, kind, group_id) values (${org}, 'group', ${groupId}) on conflict do nothing`;
  const [c] = await sql<{ id: string }[]>`select id from conversation where group_id = ${groupId}`;
  return c?.id ?? null;
}
