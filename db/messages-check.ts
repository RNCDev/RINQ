/**
 * Checks for messaging (lib/messages.ts): who is in which conversation, posting,
 * announcements, moderation, the shared office inbox, unread counts, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:messages:check
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

async function rulesChecks() {
  const M = await import("../lib/messages");
  const [{ org }] = await sql<{ org: string }[]>`select id as org from organization order by created_at limit 1`;
  const tag = `msg-check ${Date.now()}`;
  const made = { people: [] as string[], groups: [] as string[], roles: [] as string[] };
  const started = (await sql<{ t: string }[]>`select now()::text t`)[0].t;
  const person = async (first: string, dob: string | null = null) => {
    const [p] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name, date_of_birth) values (${org}, ${first}, ${tag}, ${dob}::date) returning id`;
    made.people.push(p.id);
    return p.id;
  };
  const group = async (name: string, kind: string, parent: string | null = null) => {
    const [g] = await sql<{ id: string }[]>`insert into person_group (organization_id, name, kind, parent_group_id) values (${org}, ${`${tag} ${name}`}, ${kind}::group_kind, ${parent}) returning id`;
    made.groups.push(g.id);
    return g.id;
  };
  const role = async (name: string, permissions: string[]) => {
    const [r] = await sql<{ id: string }[]>`insert into role_type (organization_id, key, name) values (${org}, ${`${tag}-${name}`}, ${name}) returning id`;
    for (const k of permissions) await sql`insert into role_permission (organization_id, role_type_id, permission) values (${org}, ${r.id}, ${k})`;
    made.roles.push(r.id);
    return r.id;
  };
  const assign = (p: string, r: string, g: string | null) =>
    sql`insert into role_assignment (organization_id, person_id, role_type_id, scope_group_id, starts_on) values (${org}, ${p}, ${r}, ${g}, '2020-01-01')`;
  const email = (p: string) => sql`insert into contact_point (organization_id, person_id, kind, value) values (${org}, ${p}, 'email', ${`${p}@example.test`})`;
  const guard = (g: string, k: string, receives: boolean, ended = false) =>
    sql`insert into guardianship (organization_id, guardian_person_id, minor_person_id, receives_messages, ended_at) values (${org}, ${g}, ${k}, ${receives}, ${ended ? sql`now()` : null})`;

  try {
    const D = await group("Division", "program");
    const T = await group("Team", "team", D);
    const kid = await person("Kid", "2015-05-05");
    const player = await person("Player");
    const gYes = await person("GuardianYes");
    const gNo = await person("GuardianNo");
    const gEnded = await person("GuardianEnded");
    const outsider = await person("Outsider");
    const manager = await person("Manager");
    const clubMod = await person("ClubMod");
    const office = await person("Office");
    for (const p of [kid, player]) await sql`insert into group_member (organization_id, group_id, person_id) values (${org}, ${T}, ${p})`;
    await guard(gYes, kid, true);
    await guard(gNo, kid, false);
    await guard(gEnded, kid, true, true);
    await email(player); await email(gYes); await email(manager);
    await assign(manager, await role("Mgr", ["team.manage", "messages.moderate", "messages.announce"]), T);
    await assign(clubMod, await role("Mod", ["messages.moderate"]), null);
    await assign(office, await role("Inbox", ["messages.inbox"]), null);

    const listed = async (p: string) => (await M.myConversations(p)).filter((c) => c.kind === "group").map((c) => c.groupId);
    const pl = await listed(player);
    ok("roster member lists the team and its division", pl.includes(T) && pl.includes(D), JSON.stringify(pl));
    ok("guardian who receives messages lists the kid's team", (await listed(gYes)).includes(T));
    ok("guardian who doesn't receive messages doesn't", !(await listed(gNo)).includes(T));
    ok("ended guardian doesn't", !(await listed(gEnded)).includes(T));
    ok("manager lists the team", (await listed(manager)).includes(T));
    ok("club-wide moderator doesn't list the team", !(await listed(clubMod)).includes(T));

    const convT = (await M.myConversations(player)).find((c) => c.groupId === T)!.id;
    ok("outsider can't open the team chat", (await M.openConversation(outsider, convT)) === null);
    ok("guardian without messages can't open it", (await M.openConversation(gNo, convT)) === null);
    ok("outsider can't post", (await M.postMessage(outsider, convT, "hi", {})) === "notfound");
    ok("member posts", (await M.postMessage(player, convT, "Who can drive Saturday?", {})) === "ok");
    ok("member can't announce", (await M.postMessage(player, convT, "Big news", { announcement: true })) === "denied");
    ok("manager announces", (await M.postMessage(manager, convT, "Practice moved to 6:30", { announcement: true })) === "ok");
    const view = (await M.openConversation(player, convT))!;
    const ann = view.messages.find((m) => m.announcement)!;
    ok("announcement is pinned", ann?.pinned === true);
    ok("reach counts others with a contact, guardians for minors", view.reach === 2, String(view.reach));
    const mine = view.messages.find((m) => m.mine)!;
    ok("member can't pin", (await M.setPinned(player, mine.id, true)) === "denied");
    ok("member can't remove", (await M.removeMessage(player, mine.id)) === "denied");
    ok("manager pins", (await M.setPinned(manager, mine.id, true)) === "ok");
    ok("manager unpins", (await M.setPinned(manager, mine.id, false)) === "ok");
    ok("club-wide moderator can open the chat", (await M.openConversation(clubMod, convT)) !== null);
    ok("club-wide moderator removes", (await M.removeMessage(clubMod, mine.id)) === "ok");
    const after = (await M.openConversation(player, convT))!.messages.find((m) => m.id === mine.id)!;
    ok("removed message hides its text", after.removed && after.body === null);
    const acts = (await sql<{ a: string }[]>`select action a from audit_event where at >= ${started}::timestamptz order by at`).map((x) => x.a);
    ok("moderation is logged", ["message.pin", "message.unpin", "message.remove"].every((a) => acts.includes(a)), acts.join(","));
    ok("empty body is invalid", (await M.postMessage(player, convT, "   ", {})) === "invalid");
    ok("too long body is invalid", (await M.postMessage(player, convT, "x".repeat(2001), {})) === "invalid");
    ok("malformed ids", (await M.openConversation(player, "nope")) === null && (await M.postMessage(player, "nope", "x", {})) === "notfound"
      && (await M.setPinned(manager, "nope", true)) === "notfound" && (await M.removeMessage(manager, "nope")) === "notfound");

    const club = (await M.myConversations(player)).find((c) => c.kind === "club")!;
    ok("everyone has the club announcements", Boolean(club));
    ok("member can't post to the whole club", (await M.postMessage(player, club.id, "hello all", {})) === "denied");

    const myOffice = (await M.myConversations(player)).find((c) => c.kind === "office")!;
    ok("member has a Club office thread", Boolean(myOffice) && myOffice.ownerId === player);
    ok("another member can't open it", (await M.openConversation(outsider, myOffice.id)) === null);
    ok("another member can't post in it", (await M.postMessage(outsider, myOffice.id, "hi", {})) === "notfound");
    await M.postMessage(player, myOffice.id, "Is the rink open Monday?", {});
    const box = await M.inbox(office);
    ok("inbox holder sees the thread waiting", Boolean(box?.threads.find((t) => t.id === myOffice.id)?.waiting));
    ok("member has no inbox", (await M.inbox(player)) === null);
    ok("inbox holder replies", (await M.postMessage(office, myOffice.id, "Yes, from 6 am.", {})) === "ok");
    const reply = (await M.openConversation(office, myOffice.id))!.messages.at(-1)!;
    ok("reply is from the club office", reply.asOffice && reply.author.startsWith("Club office"));
    ok("reply clears waiting", !(await M.inbox(office))!.threads.find((t) => t.id === myOffice.id)?.waiting);
    ok("a moderator without the inbox permission has no inbox page", (await M.inbox(clubMod)) === null);

    const before = await M.unreadTotal(gYes);
    ok("guardian has unread", before > 0, String(before));
    await M.openConversation(gYes, convT);
    const tAfter = (await M.myConversations(gYes)).find((c) => c.groupId === T)!;
    ok("opening marks read", tAfter.unread === 0, String(tAfter.unread));
    ok("member sees the office reply as unread", (await M.myConversations(player)).find((c) => c.kind === "office")!.unread === 1);
    ok("conversationForGroup for a member", (await M.conversationForGroup(player, T)) === convT);
    ok("conversationForGroup for an outsider", (await M.conversationForGroup(outsider, T)) === null);
  } finally {
    const convs = (await sql<{ id: string }[]>`select id from conversation where group_id = any(${made.groups}) or person_id = any(${made.people})`).map((c) => c.id);
    const msgs = (await sql<{ id: string }[]>`select id from message where conversation_id = any(${convs}) or author_person_id = any(${made.people})`).map((m) => m.id);
    await sql`delete from audit_event where entity_id = any(${msgs}) or actor_person_id = any(${made.people})`;
    await sql`delete from conversation_read where conversation_id = any(${convs}) or person_id = any(${made.people})`;
    await sql`delete from message where id = any(${msgs})`;
    await sql`delete from conversation where id = any(${convs})`;
    await sql`delete from role_assignment where person_id = any(${made.people})`;
    await sql`delete from role_permission where role_type_id = any(${made.roles})`;
    await sql`delete from role_type where id = any(${made.roles})`;
    await sql`delete from contact_point where person_id = any(${made.people})`;
    await sql`delete from guardianship where guardian_person_id = any(${made.people})`;
    await sql`delete from group_member where group_id = any(${made.groups})`;
    await sql`update person_group set parent_group_id = null where id = any(${made.groups})`;
    await sql`delete from person_group where id = any(${made.groups})`;
    await sql`delete from person where id = any(${made.people})`;
  }
}

/** loadDemo() seeds "Club office" messages only, and resets messaging to that state. */
async function resetChecks() {
  const M = await import("../lib/messages");
  const { loadDemo } = await import("../lib/demo-data");
  const { listPersonas } = await import("../lib/personas");
  const counts = async () => JSON.stringify(await sql`select (select count(*)::int from conversation) c, (select count(*)::int from message) m, (select count(*)::int from conversation_read) r`);
  await loadDemo();
  const [named] = await sql<{ n: number }[]>`select count(*)::int n from message where author_person_id is not null or not as_office`;
  ok("seeded messages are all Club office with no author", named.n === 0, String(named.n));
  const [club] = await sql<{ n: number }[]>`select count(*)::int n from message m join conversation c on c.id = m.conversation_id where c.kind = 'club' and m.is_announcement and m.pinned_at is not null`;
  ok("a club announcement is seeded", club.n >= 1);
  const { personas } = await listPersonas();
  for (const p of personas.filter((x) => x.personId)) {
    const convs = await M.myConversations(p.personId!);
    const office = convs.find((c) => c.kind === "office")!;
    const [bills] = await sql<{ n: number }[]>`select count(*)::int n from message m join conversation c on c.id = m.conversation_id
      where c.person_id = ${p.personId} and (m.body like 'Your house account has%' or m.body like 'Charging to your house account is paused%'
        or m.body like '%the ice resurfacer is being repaired%')`;
    ok(`${p.label}: unread welcome from the office (plus any billing and closure notices)`, office.unread === 1 + bills.n, `${office.unread} vs 1 + ${bills.n}`);
    const [team] = await sql<{ n: number }[]>`select count(*)::int n from message m join conversation c on c.id = m.conversation_id
      where c.kind = 'group' and m.is_announcement and m.pinned_at is not null and c.group_id = any(${convs.filter((c) => c.kind === "group").map((c) => c.groupId!)}::uuid[])`;
    const hasTeam = convs.some((c) => c.kind === "group");
    if (hasTeam) ok(`${p.label}: a pinned announcement in one of their team chats`, team.n >= 1);
  }
  const before = await counts();
  const any = personas.find((x) => x.personId)!.personId!;
  const office = (await M.myConversations(any)).find((c) => c.kind === "office")!;
  await M.postMessage(any, office.id, "Reset check message", {});
  await loadDemo();
  ok("loadDemo resets messages", (await counts()) === before, `${before} vs ${await counts()}`);
}

/** Findings from the final review. Run after "reset"; leaves the demo freshly loaded. */
async function reviewChecks() {
  const M = await import("../lib/messages");
  const { loadDemo } = await import("../lib/demo-data");
  const { listPersonas } = await import("../lib/personas");
  const { describe } = await import("../lib/roles-admin");
  const { groupsHeldOn } = await import("../lib/rbac");
  await loadDemo();
  const people = (await listPersonas()).personas.filter((x) => x.personId);

  // A NUL in a message is refused, not a crash.
  const anyone = people[0].personId!;
  const office = (await M.myConversations(anyone)).find((c) => c.kind === "office")!;
  const nul = await M.postMessage(anyone, office.id, "a\u0000b", {}).catch((e) => `threw ${e.code ?? e}`);
  ok("a message with a NUL character is refused", nul === "invalid", String(nul));

  // The seeded team post goes in a team the persona manages, else one they're on.
  for (const p of people) {
    const managed = await groupsHeldOn(p.personId!, "team.manage");
    const roster = (await sql<{ id: string }[]>`select gm.group_id id from group_member gm join person_group g on g.id = gm.group_id
      where gm.person_id = ${p.personId} and g.kind = 'team' and (gm.ends_on is null or gm.ends_on >= current_date)`).map((r) => r.id);
    const want = (await sql<{ id: string }[]>`select id from person_group where kind = 'team' and id = any(${managed.length ? managed : roster}::uuid[])`).map((r) => r.id);
    if (!want.length) continue;
    const [hit] = await sql<{ n: number }[]>`select count(*)::int n from message m join conversation c on c.id = m.conversation_id
      where m.is_announcement and m.pinned_at is not null and c.group_id = any(${want}::uuid[])`;
    ok(`${p.label}: seeded team post is in ${managed.length ? "a team they manage" : "their team"}`, hit.n >= 1);
  }

  // Pins and removals read as sentences in the change log, naming the chat.
  const [pinned] = await sql<{ id: string; title: string }[]>`select m.id, g.name title from message m join conversation c on c.id = m.conversation_id
    join person_group g on g.id = c.group_id where m.pinned_at is not null limit 1`;
  const [mod] = await sql<{ id: string }[]>`select ra.person_id id from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.key = 'club_admin' and ra.scope_group_id is null and (ra.ends_on is null or ra.ends_on >= current_date) limit 1`;
  const unpin = await M.setPinned(mod.id, pinned.id, false);
  const [ev] = await sql<{ action: string; before: Record<string, unknown> }[]>`select action, before from audit_event where entity = 'message' order by at desc limit 1`;
  const text = ev ? describe({ action: ev.action, before: ev.before, after: null }) : "";
  ok("unpinning is logged as a sentence naming the chat", unpin === "ok" && text.startsWith("unpinned a message in") && text.includes(pinned.title), `${unpin}: ${text}`);
  ok("removal reads as a sentence", describe({ action: "message.remove", before: { body: "Hi", where: "U12" }, after: null }).startsWith("removed a message in “U12”"));

  // Opening Messages from several tabs at once, just after a reset, doesn't trip the one-club-chat rule.
  const club = sql`select id from conversation where kind = 'club'`;
  await sql`delete from conversation_read where conversation_id in (${club})`;
  await sql`delete from message where conversation_id in (${club})`;
  await sql`delete from conversation where kind = 'club'`;
  const many = await Promise.all(people.flatMap((p) => Array(10).fill(p)).map((p) => M.myConversations(p.personId!).then(() => "ok", (e) => `threw ${e.code ?? e}`)));
  ok("concurrent first visits create one club chat without error", many.every((x) => x === "ok"), many.join(","));
  await loadDemo();
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("rules")) await rulesChecks();
  if (run("reset")) await resetChecks();
  if (run("review")) await reviewChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
