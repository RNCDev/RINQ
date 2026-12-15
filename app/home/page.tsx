import type { ReactNode } from "react";
import Link from "next/link";
import { catchUpFor } from "@/lib/billing-data";
import { addDays, clock, colorOf, dayNum, monthDay, mondayOf, nowLocal, relativeDay, sheetPart, shortTitle, timeSpan, weekdayOf, WEEKDAYS, WEEKDAYS_LONG } from "@/lib/cal";
import { catalog } from "@/lib/commerce";
import { myConversations } from "@/lib/messages";
import { tryThis } from "@/lib/nav";
import { can } from "@/lib/rbac";
import { accounts, clubStats, myRoles, householdPeople, kids, managedTeams, minorsWithoutGuardian, myTeams } from "@/lib/queries";
import { iceClosures, mySessions, scheduledTeams, teamWeek } from "@/lib/schedule";
import { facilityCatchUpFor } from "@/lib/facility-data";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { toggleSignup } from "../schedule/actions";
import { Avatar, countdown, PageHead, usd } from "../ui";
import { DayTimeline, type TimelineBlock, type TimelineLane } from "../DayTimeline";
import { SubTabs } from "../SubTabs";
import { myForms, owing } from "@/lib/forms";
import { myAnswers } from "@/lib/rsvp";
import { AnswerForm, ANSWER_TEXT } from "../schedule/Answers";
import { STATUS } from "../account/forms/labels";

export const dynamic = "force-dynamic";

const standingBadge: Record<string, string> = { good: "rq-badge--ok", reminded: "rq-badge--warn", charging_blocked: "rq-badge--bad", closed: "" };
// Category only colors the chip; it grants nothing.
const categoryBadge: Record<string, string> = { governance: " rq-badge--info", staff: " rq-badge--info", volunteer: " rq-badge--ok" };
const standingText: Record<string, string> = { good: "Good standing", reminded: "Reminder sent", charging_blocked: "Charging paused", closed: "Closed" };

export default async function Home({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const me = await requirePerson();
  const { welcome } = await searchParams;
  const { today } = nowLocal();
  await catchUpFor(me.id);
  // Locker rooms for the next two weeks (idempotent; usually nothing to do).
  await facilityCatchUpFor(me.id);
  const [roles, teams, family, accts, managed, upcoming, week, household, iced, clubView, admin] = await Promise.all([
    myRoles(me.id), myTeams(me.id), kids(me.id), accounts(me.id), managedTeams(me.id),
    mySessions(me.id, me.organizationId, today, 8), mySessions(me.id, me.organizationId, mondayOf(today), 7), householdPeople(me.id),
    scheduledTeams(me.organizationId, me.id), can(me.id, "club.view"), can(me.id, "roles.manage"),
  ]);
  const officeReply = (await myConversations(me.id)).find((c) => c.kind === "office" && c.unread > 0);
  const [forms, answers] = await Promise.all([myForms(me.id), myAnswers(me.id, 7)]);
  const owesForms = forms.season ? forms.people.filter((p) => p.asked && p.status !== "done" && (p.id === me.id ? p.canSign : p.canSign || p.canEditMedical)) : [];
  const teamOwing = (await Promise.all(managed.map(async (t) => ({ ...t, owe: await owing([t.teamId]) })))).filter((t) => t.owe > 0).sort((a, b) => b.owe - a.owe);
  const hasIce = new Set(iced.map((t) => t.id));
  const teamLink = (id: string, name: string) => hasIce.has(id)
    ? <Link href={`/schedule?view=team&team=${id}`}>{name}</Link>
    : <span>{name} <span className="small muted">· no ice this season</span></span>;
  const [stats, noGuardian, rinkWeek, programs, closuresToday] = await Promise.all([
    clubView ? clubStats(me.organizationId) : null,
    clubView ? minorsWithoutGuardian(me.organizationId) : 0,
    clubView ? teamWeek(me.organizationId, mondayOf(today), null) : [],
    family.length ? catalog(me.organizationId, me.id) : [],
    clubView ? iceClosures(me.organizationId, today, 1) : [],
  ]);
  const rinkToday = rinkWeek.filter((s) => s.day === today && s.status !== "cancelled");
  const balance = accts.reduce((n, a) => n + a.balanceCents, 0);
  // A program closing within a week that nobody in the household is in yet.
  const closing = programs.find((p) => p.kind === "program_registration" && p.closes && p.closes >= today && p.closes <= addDays(today, 7)
    && !p.registered.length && (p.capacity === null || p.taken < p.capacity));

  const hint = tryThis({ admin, staff: clubView, hasKids: family.length > 0, manages: managed.length > 0 });
  const first = me.preferredName ?? me.firstName;
  const kidName = new Map(family.map((k) => [k.id, k.firstName]));
  const kidColor = new Map(family.map((k) => [k.id, colorOf(k.division)]));
  const whoFor = (why: string[]) => why.filter((w) => kidName.has(w)).map((w) => kidName.get(w)).join(" and ") || null;
  // A server component renders once per request, so reading the clock here is fine.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const next = upcoming.find((s) => s.status !== "cancelled" && new Date(s.startsAt).getTime() > now);
  // "Are you coming?" for the next session is answered on its card; the to-do list asks about the next unanswered one after it.
  const nextAsk = next ? answers.find((s) => s.id === next.id && !s.past) : undefined;
  const ask = answers.filter((s) => !s.past && s.id !== nextAsk?.id).map((s) => ({ s, p: s.people.find((x) => x.answer === null) })).find((x) => x.p);
  const standing = accts.find((a) => a.balanceCents > 0)?.standing;
  const atRisk = upcoming.find((s) => s.kind === "shared" && s.status === "tentative" && !s.past && s.why.includes("you") && s.hosts < s.minHosts);
  const liveWeek = week.filter((s) => s.status !== "cancelled");
  const people = new Set(liveWeek.flatMap((s) => [...s.why.filter((w) => kidName.has(w)), ...(s.why.some((w) => w === "you" || w === "manage") ? ["me"] : [])]));
  const isNew = welcome === "1" || (!teams.length && !family.length && !managed.length && !roles.length);
  const others = household.filter((p) => p.id !== me.id);

  // Each to-do carries the date it is due by, when it has one. Dated ones come first, soonest first; the rest keep this order (most urgent first).
  type Todo = { key: string; tone: "info" | "warn" | "bad"; due?: string; title: ReactNode; text?: ReactNode; action?: ReactNode };
  const todoList: (Todo | false | undefined | null | 0)[] = [
    isNew && { key: "new", tone: "info", title: "Your account is set up",
      text: "When a coach or the front desk adds you or your kids to a roster, your ice shows up here and on your schedule." },
    atRisk && { key: "host", tone: "bad", due: atRisk.day, title: `${shortTitle(atRisk.title)} has no host`,
      text: `${clock(atRisk.startMin)} · ${atRisk.signups} signed up. It is cancelled unless someone hosts.`,
      action: (
        <form action={toggleSignup}>
          <input type="hidden" name="sessionId" value={atRisk.id} />
          <input type="hidden" name="role" value="host" />
          <button className="rq-btn rq-btn--sm rq-btn--primary" type="submit">I&apos;ll host</button>
        </form>
      ) },
    ask && { key: "ask", tone: "info", due: ask.s.day,
      title: `Are you coming? ${ask.p!.id === me.id ? "You" : ask.p!.name.split(" ")[0]}, ${shortTitle(ask.s.title)}`,
      text: `${clock(ask.s.startMin)} · ${ask.s.space}. Your coach sees the answer${ask.s.people.length > 1 ? `; ${ask.s.people.filter((x) => x.answer).map((x) => `${x.name.split(" ")[0]}: ${ANSWER_TEXT[x.answer!]}`).join(", ") || "nobody else has answered yet"}` : ""}.`,
      action: <AnswerForm sessionId={ask.s.id} personId={ask.p!.id} current={null} note={null} back="/home" compact /> },
    owesForms.length > 0 && (() => {
      const p = owesForms.find((x) => x.id !== me.id) ?? owesForms[0];
      const who = p.name.split(" ")[0];
      return { key: "forms", tone: "warn" as const,
        title: p.id === me.id ? `Your forms for ${forms.season!.name}` : p.status === "waiver" ? `Sign the waiver for ${who}` : `Forms for ${who}`,
        text: `${owesForms.map((x) => `${x.id === me.id ? "You" : x.name.split(" ")[0]}: ${STATUS[x.status].text.toLowerCase()}`).join(" · ")}. Registering isn't blocked.`,
        action: <Link className="rq-btn rq-btn--sm" href="/account/forms">Open forms</Link> };
    })(),
    teamOwing.length > 0 && { key: "team-forms", tone: "warn",
      title: `${teamOwing[0].owe} ${teamOwing[0].owe === 1 ? "player" : "players"} on ${teamOwing[0].team} still owe forms`,
      text: "Waiver, code of conduct or medical review. Their families see it on Home.",
      action: <Link className="rq-btn rq-btn--sm" href={`/teams?team=${teamOwing[0].teamId}`}>See the roster</Link> },
    closing && { key: "closing", tone: "warn", due: closing.closes!, title: `${closing.name} registration closes`,
      text: `${closing.capacity === null ? "Open" : `${closing.capacity - closing.taken} ${closing.capacity - closing.taken === 1 ? "spot" : "spots"} left`} · ${usd(closing.priceCents)}`,
      action: <Link className="rq-btn rq-btn--sm" href="/register">Register</Link> },
    balance > 0 && { key: "balance", tone: "warn", title: `Balance due: ${usd(balance)}`,
      text: `House account${standing ? `, ${(standingText[standing] ?? standing).toLowerCase()}` : ""}. Snack bar, pro shop and program fees since your last payment (made up for the demo).`,
      action: <Link className="rq-btn rq-btn--sm" href="/account">See account</Link> },
    officeReply && { key: "office", tone: "info", title: "The club office wrote to you",
      text: <span className="todos__clip">{officeReply.last ?? ""}</span>, action: <Link className="rq-btn rq-btn--sm" href={`/messages/${officeReply.id}`}>Read it</Link> },
    noGuardian > 0 && { key: "guardians", tone: "warn", title: `${noGuardian} ${noGuardian === 1 ? "minor has" : "minors have"} no guardian on file`,
      text: "Under-18 players on a roster with no parent or guardian linked. Add one before the next waiver or message goes out.",
      action: <Link className="rq-btn rq-btn--sm" href="/club">Open Club</Link> },
  ];
  const todos = (todoList.filter(Boolean) as Todo[]).map((t, i) => ({ ...t, i }))
    .sort((x, y) => (x.due && y.due ? x.due.localeCompare(y.due) : x.due ? -1 : y.due ? 1 : x.i - y.i));

  // Today on the clock: a lane for you and each kid with ice today; staff also see the sheet, half by half.
  const { minute } = nowLocal();
  const todays = week.filter((s) => s.day === today && s.status !== "cancelled");
  const blockOf = (s: (typeof week)[number], strong: boolean): TimelineBlock => ({
    id: s.id, start: s.startMin, end: s.endMin, title: shortTitle(s.title), tone: strong ? colorOf(s.division) : "muted", strong,
    sub: [sheetPart(s.space) === "full" ? s.space : `${sheetPart(s.space) === "east" ? "East" : "West"} half`, s.locker].filter(Boolean).join(" · "),
    tentative: s.status === "tentative", href: "/schedule",
  });
  const personLanes: TimelineLane[] = [
    ...(todays.some((s) => s.why.some((w) => w === "you" || w === "manage")) || !family.length
      ? [{ key: "me", label: "You", blocks: todays.filter((s) => s.why.some((w) => w === "you" || w === "manage")).map((s) => blockOf(s, true)),
          sub: todays.some((s) => s.why.includes("manage") && !s.why.includes("you")) ? "managing" : undefined, empty: "Nothing for you today" }]
      : []),
    ...family.map((k) => ({ key: k.id, label: k.firstName, sub: k.teams ?? undefined,
      blocks: todays.filter((s) => s.why.includes(k.id)).map((s) => blockOf(s, true)), empty: "Nothing today" })),
  ];
  const closed = clubView ? closuresToday : [];
  const rinkLanes: TimelineLane[] = clubView ? (["east", "west"] as const).map((half) => ({
    key: half, label: `${half === "east" ? "East" : "West"} half`,
    blocks: [
      ...rinkToday.filter((s) => sheetPart(s.space) !== (half === "east" ? "west" : "east")).map((s) => ({ ...blockOf(s, false), tone: colorOf(s.division), href: "/schedule?view=rink" })),
      ...closed.filter((c) => sheetPart(c.space) !== (half === "east" ? "west" : "east"))
        .map((c) => ({ id: `${c.id}-${half}`, start: c.startMin, end: c.endMin, title: "Closed", sub: c.reason, tone: "muted", closed: true })),
    ],
  })) : [];
  const lanes = [...(personLanes.some((l) => l.blocks.length) ? personLanes : []), ...rinkLanes];
  const headline = next && next.day === today
    ? `${whoFor(next.why) ?? (next.why.includes("you") ? "You" : shortTitle(next.title))} ${whoFor(next.why)?.includes(" and ") || (!whoFor(next.why) && next.why.includes("you")) ? "are" : "is"} on the ice ${countdown(new Date(next.startsAt).getTime() - now) || "today"}`
    : `Hi, ${first}`;

  // The week, one row per person, one column per day.
  const days = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(today), i));
  const weekRows = [
    { key: "me", name: "You", test: (s: (typeof week)[number]) => s.why.some((w) => w === "you" || w === "manage") },
    ...family.map((k) => ({ key: k.id, name: k.firstName, test: (s: (typeof week)[number]) => s.why.includes(k.id) })),
  ].filter((r) => week.some(r.test));

  return (
    <>
      <AppBar who={me} current="home" />
      <main className="page">
        <PageHead
          eyebrow={`${WEEKDAYS_LONG[weekdayOf(today)]}, ${monthDay(today)} · ${clock(minute)}`}
          title={headline}
          sub={liveWeek.length
            ? `This week: ${liveWeek.length} ${liveWeek.length === 1 ? "session" : "sessions"} across ${people.size} ${people.size === 1 ? "person" : "people"}.`
            : "Nothing on the ice for you this week."}
        >
          {nextAsk && next!.day === today ? (
            <div className="homeask">
              {nextAsk.people.map((p) => (
                <div key={p.id} className="homeask__row">
                  <span className="homeask__who">{p.id === me.id ? "You" : p.name.split(" ")[0]} coming?</span>
                  <AnswerForm sessionId={nextAsk.id} personId={p.id} current={p.answer} note={p.note} back="/home" compact />
                </div>
              ))}
            </div>
          ) : others.length > 0 ? (
            <span className="rq-avatars" role="img" aria-label={`Your household: ${household.map((p) => p.firstName).join(", ")}`}>
              <Avatar first={first} last={me.lastName} />
              {others.map((p) => <Avatar key={p.id} first={p.firstName} last={p.lastName} color={kidColor.get(p.id) ?? "slate"} />)}
            </span>
          ) : null}
        </PageHead>

        <Link className="trythis" href={hint.href}>
          <span className="trythis__tag">Try this</span>
          <span className="grow">{hint.title}</span>
          <span aria-hidden="true">→</span>
        </Link>

        <SubTabs label="Home" tabs={[
          { id: "todo", label: "To do", count: todos.length, tone: todos.some((t) => t.tone === "bad") ? "bad" : undefined },
          { id: "today", label: "Today" },
          ...(weekRows.length > 0 ? [{ id: "week", label: "This week" }] : []),
          { id: "more", label: clubView ? "The club" : "Teams and family" },
        ]}>
        <section className="section" aria-label="To do">
          <div className="tabhead">
            <span className="small muted">{todos.length ? `${todos.length} ${todos.length === 1 ? "thing needs" : "things need"} you, soonest first` : ""}</span>
          </div>
          {todos.length ? (
            <ol className="due">
              {todos.map((t) => (
                <li key={t.key} className={`due__row due__row--${t.tone}`}>
                  <span className={`due__date${t.due ? "" : " due__date--any"}`}>{t.due ? relativeDay(t.due, today) : "Any time"}</span>
                  <span className="due__dot" aria-hidden="true" />
                  <div className="due__body"><div className="due__title">{t.title}</div>{t.text && <div className="due__text">{t.text}</div>}</div>
                  {t.action && <div className="due__action">{t.action}</div>}
                </li>
              ))}
            </ol>
          ) : <div className="todos__empty">Nothing is waiting on you.</div>}
        </section>

        <section className="section" aria-label="Today on the ice">
          <div className="tabhead">
            <span className="small muted">{lanes.length ? `${monthDay(today)}, on the clock` : ""}</span>
            <Link className="small" href={clubView ? "/schedule?view=rink" : "/schedule"}>{clubView ? "Whole rink →" : "Your week →"}</Link>
          </div>
          {lanes.length ? (
            <div className="panel"><DayTimeline lanes={lanes} nowMin={minute} label={`Today, ${monthDay(today)}`} /></div>
          ) : (
            <div className="rq-card"><span className="empty">{next ? `Nothing on the ice today. Next: ${shortTitle(next.title)}, ${relativeDay(next.day, today)} at ${clock(next.startMin)}.` : "Nothing on the ice today."}</span></div>
          )}
        </section>

        {weekRows.length > 0 && (
          <section className="section" aria-label="This week">
            <div className="tabhead"><span className="small muted">{liveWeek.length} {liveWeek.length === 1 ? "session" : "sessions"}, one row per person</span><Link className="small" href="/schedule">Calendar →</Link></div>
            <div className="wk" role="table" aria-label="This week by person">
              <div className="wk__row wk__row--head" role="row">
                <span role="columnheader" />
                {days.map((d) => <span key={d} role="columnheader" className={`wk__day${d === today ? " is-today" : ""}`}>{WEEKDAYS[weekdayOf(d)]} {dayNum(d)}</span>)}
              </div>
              {weekRows.map((r) => (
                <div key={r.key} className="wk__row" role="row">
                  <span role="rowheader" className="wk__who">{r.name}</span>
                  {days.map((d) => (
                    <span key={d} role="cell" className={`wk__cell${d === today ? " is-today" : ""}`}>
                      {week.filter((s) => s.day === d && r.test(s)).map((s) => (
                        <Link key={s.id} href="/schedule" className={`wk__chip tl__blk--${colorOf(s.division)}${s.status === "cancelled" ? " is-off" : ""}`} title={`${shortTitle(s.title)}, ${timeSpan(s.startMin, s.endMin)}`}>
                          {clock(s.startMin)}<span>{shortTitle(s.title)}</span>
                        </Link>
                      ))}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="split">
          <div className="section" style={{ gap: "var(--space-6)" }}>
            {stats && (
              <section className="section" aria-labelledby="club">
                <div className="section__head"><h2 id="club" className="section__title">The club</h2></div>
                <div className="grid grid--5">
                  {([["People", stats.people], ["Minors", stats.minors], ["Households", stats.households], ["Teams", stats.teams], ["Roster spots", stats.rosterSpots]] as const).map(([k, v]) => (
                    <div key={k} className="rq-card"><span className="rq-label">{k}</span><span className="stat">{v.toLocaleString("en-US")}</span></div>
                  ))}
                </div>
                <Link className="small" href="/club">Divisions, people search and more on Club →</Link>
              </section>
            )}

            {managed.length > 0 && (
              <section className="section" aria-labelledby="run">
                <div className="section__head"><h2 id="run" className="section__title">Teams you run</h2></div>
                <div className="rq-table-wrap">
                  <table className="rq-table">
                    <thead><tr><th>Team</th><th>Your role</th><th className="rq-num">Players</th><th className="rq-num">Minors</th><th className="rq-num">Guardian on file</th></tr></thead>
                    <tbody>
                      {managed.map((t) => (
                        <tr key={t.teamId}>
                          <td>{teamLink(t.teamId, t.team)}</td><td>{t.roles}</td><td className="rq-num">{t.players}</td><td className="rq-num">{t.minors}</td>
                          <td className="rq-num">{t.minors ? <span className={`rq-badge ${t.withGuardian >= t.minors ? "rq-badge--ok" : "rq-badge--warn"}`}>{t.withGuardian} of {t.minors}</span> : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {family.length > 0 && (
              <section className="section" aria-labelledby="family">
                <div className="section__head"><h2 id="family" className="section__title">Your family</h2></div>
                <div className="grid grid--2">
                  {family.map((k) => (
                    <div key={k.id} className="rq-card">
                      <div className="row">
                        <Avatar first={k.firstName} last={k.name.split(" ").slice(-1)[0]} color={colorOf(k.division)} />
                        <div className="grow"><div className="persona__name">{k.name}</div><div className="small muted">{k.age !== null ? `Age ${k.age}` : "Age not on file"}{k.division ? ` · ${k.division}` : ""}</div></div>
                      </div>
                      <div className="rq-kv"><span>Teams</span><span>{k.teams ?? "—"}</span></div>
                      <div className="rq-kv"><span>Also guardian</span><span>{k.coGuardians ?? "—"}</span></div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {!(clubView && teams.length === 0) && (
            <section className="section" aria-labelledby="play">
                <div className="section__head"><h2 id="play" className="section__title">Where you play</h2></div>
                {teams.length === 0 ? <div className="rq-card"><span className="empty">You&apos;re not on a roster yet.</span></div> : (
                  <div className="rq-table-wrap">
                    <table className="rq-table">
                      <thead><tr><th>Team</th><th>#</th><th>Pos</th><th className="rq-num">Roster</th></tr></thead>
                      <tbody>
                        {teams.map((t) => (
                          <tr key={t.teamId}>
                            <td>{teamLink(t.teamId, t.team)}{t.parent && <span className="rq-table__sub">{t.parent}</span>}</td>
                            <td className="rq-reading">{t.jersey ?? "—"}</td><td>{t.position ?? "—"}</td><td className="rq-num">{t.rosterSize}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </div>

          <aside className="section" style={{ gap: "var(--space-4)" }} aria-label="Account and roles">
            {/* A balance due is already on the to-do list. */}
            {!(balance > 0) && <div className="rq-card">
              <span className="rq-label">House account</span>
              {accts.length === 0 ? <span className="empty">No house account yet.</span> : accts.map((a) => (
                <div key={a.account} className="rq-stack" style={{ gap: "var(--space-2)" }}>
                  <div className="row"><span className="stat grow rq-reading">{usd(a.balanceCents)}</span><span className={`rq-badge ${standingBadge[a.standing] ?? ""}`}>{standingText[a.standing] ?? a.standing}</span></div>
                  <div className="small muted">{a.account} · {a.members} {a.members === 1 ? "person" : "people"}</div>
                </div>
              ))}
            </div>}
            <div className="rq-card">
              <span className="rq-label">Your roles</span>
              {roles.length === 0 ? <span className="empty">No roles yet.</span> : (
                <div className="chips">
                  {roles.map((h, i) => (
                    <span key={i} className={`rq-badge${categoryBadge[h.category ?? ""] ?? ""}`}>
                      {h.role} · {h.scope ?? "Whole club"}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <Link className="small" href="/facility/report">Something broken at the rink? Report it →</Link>
          </aside>
        </div>
        </SubTabs>
      </main>
    </>
  );
}
