import Link from "next/link";
import { addDays, colorOf, DIVISION_COLORS, hhmm, isValidYmd, mondayOf, monthDay, nowLocal, relativeDay, sheetPart, shortTitle, timeSpan, clock, weekdayOf, WEEKDAYS, weekRange, dayNum } from "@/lib/cal";
import { kids as kidsOf, organizationName } from "@/lib/queries";
import { iceClosures, mySessions, scheduledTeams, teamBlocks, teamWeek, type CalClosure, type CalSession } from "@/lib/schedule";
import { facilityCatchUpFor } from "@/lib/facility-data";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { Avatar, countdown, Icon, Insight, PageHead } from "../ui";
import { toggleSignup } from "./actions";
import { TeamPicker } from "./TeamPicker";
import { Answers, RSVP_ERRORS } from "./Answers";
import { myAnswers } from "@/lib/rsvp";

import { DayTimeline } from "../DayTimeline";
import { SubTabs } from "../SubTabs";

export const dynamic = "force-dynamic";

type Search = { view?: string; week?: string; team?: string; rsvp?: string | string[]; signup?: string | string[] };
type View = "my" | "team" | "rink";


/** The minimum is what a shared skate needs to run, not a cap: "3 of 10 needed" until it is met, then "17 signed up". */
const signupText = (s: { signups: number; minSignups: number }) =>
  s.signups < s.minSignups ? `${s.signups} of ${s.minSignups} needed` : `${s.signups} signed up`;

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requirePerson();
  // Locker rooms for the next two weeks (idempotent; usually nothing to do).
  await facilityCatchUpFor(me.id);
  const q = await searchParams;
  const { today, minute: nowMin } = nowLocal();
  const thisMonday = mondayOf(today);
  const monday = mondayOf(isValidYmd(q.week) ? q.week : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const [org, teams, kids] = await Promise.all([
    organizationName(me.organizationId), scheduledTeams(me.organizationId, me.id), kidsOf(me.id),
  ]);
  const pickedTeam = teams.find((t) => t.id === q.team);
  const view: View = q.view === "rink" || (q.view === "team" && q.team === "all") ? "rink"
    : q.view === "team" ? "team" : "my";
  // A team id that has no ice (off-season, or unknown) shows an empty week with a note; never another team.
  const team = view === "team" ? (q.team ? pickedTeam ?? null : teams.find((t) => t.mine) ?? teams[0] ?? null) : null;
  const noIceTeam = view === "team" && !team;

  const [sessions, blocks, upcoming, answers, closures] = await Promise.all([
    view === "my" ? mySessions(me.id, me.organizationId, monday, 7) : noIceTeam ? Promise.resolve([] as CalSession[]) : teamWeek(me.organizationId, monday, view === "rink" ? null : team!.id),
    team ? teamBlocks(team.id) : Promise.resolve([]),
    view === "my" ? mySessions(me.id, me.organizationId, today, 8) : Promise.resolve([] as CalSession[]),
    view === "my" ? myAnswers(me.id, 7) : Promise.resolve([]),
    iceClosures(me.organizationId, monday, 7),
  ]);
  const rsvpError = typeof q.rsvp === "string" && Object.hasOwn(RSVP_ERRORS, q.rsvp) ? RSVP_ERRORS[q.rsvp] : null;

  const href = (o: { view?: View; week?: string; team?: string }) => {
    const v = o.view ?? view;
    const p = new URLSearchParams({ view: v, week: o.week ?? monday });
    if (v === "team") p.set("team", o.team ?? team?.id ?? "");
    return `/schedule?${p}`;
  };
  const live = sessions.filter((s) => s.status !== "cancelled");
  const hours = live.reduce((n, s) => n + (s.endMin - s.startMin), 0) / 60;
  const kidName = new Map(kids.map((k) => [k.id, k.firstName]));

  // Insights (your week only): what's next, a skate at risk, one trip for two kids. Each only when true.
  // A server component renders once per request, so reading the clock here is fine.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const next = monday === thisMonday ? upcoming.find((s) => s.status !== "cancelled" && new Date(s.startsAt).getTime() > now) : undefined;
  const whoFor = (s: CalSession) => {
    const names = s.why.filter((w) => kidName.has(w)).map((w) => kidName.get(w)!);
    return names.length ? names.join(" and ") : "You";
  };
  const atRisk = view === "my" ? sessions.find((s) => s.kind === "shared" && s.status === "tentative" && !s.past && s.why.includes("you") && s.hosts < s.minHosts) : undefined;
  const carpool = view === "my" && kids.length > 1 ? (() => {
    for (const d of days.filter((d) => d >= today)) {
      const list = sessions.filter((s) => s.day === d && s.status !== "cancelled" && !s.past);
      const byKid = kids.map((k) => list.find((s) => s.why.includes(k.id))).filter(Boolean) as CalSession[];
      if (byKid.length >= 2 && new Set(byKid.map((s) => s.id)).size >= 2) {
        const [a, b] = byKid.sort((x, y) => x.startMin - y.startMin);
        if (b.startMin - a.endMin <= 120) return { d, a, b, kidA: whoFor(a), kidB: whoFor(b) };
      }
    }
    return null;
  })() : null;

  const title = view === "my" ? "Your week" : view === "rink" ? "Whole rink" : team?.name ?? "By team";
  const openIce = view === "my"
    ? sessions.filter((s) => s.kind === "shared" && !s.past && s.why.includes("you") && (s.status === "tentative" || s.status === "confirmed"))
    : [];

  return (
    <>
      <AppBar who={me} current="schedule" />
      <main className="page">
        <PageHead
          eyebrow={`${org} · Calendar`}
          title={title}
          sub={<>{weekRange(monday)} · {live.length} {live.length === 1 ? "session" : "sessions"} · {hours.toLocaleString("en-US", { maximumFractionDigits: 1 })} h of ice{sessions.length > live.length && ` · ${sessions.length - live.length} cancelled`}</>}
        >
          <nav className="rq-segmented" aria-label="View">
            <Link className="rq-segmented__item" aria-current={view === "my" ? "page" : undefined} href={href({ view: "my" })}>My week</Link>
            <Link className="rq-segmented__item" aria-current={view === "team" ? "page" : undefined} href={href({ view: "team" })}>By team</Link>
            <Link className="rq-segmented__item" aria-current={view === "rink" ? "page" : undefined} href={href({ view: "rink" })}>Whole rink</Link>
          </nav>
          <nav className="weeknav" aria-label="Week">
            <Link className="rq-btn rq-btn--round" href={href({ week: addDays(monday, -7) })} aria-label="Previous week">‹</Link>
            <Link className="rq-btn rq-btn--sm" href={href({ week: thisMonday })} aria-disabled={monday === thisMonday}>This week</Link>
            <Link className="rq-btn rq-btn--round" href={href({ week: addDays(monday, 7) })} aria-label="Next week">›</Link>
          </nav>
        </PageHead>

        {q.signup === "closed" && <p className="formerror" role="alert">You can&apos;t sign up for that session any more: it has started or was cancelled.</p>}

        {view === "my" && (next || atRisk || carpool) && (
          <div className="insights">
            {next && (
              <Insight
                tone="ok" icon="clock"
                eyebrow={[relativeDay(next.day, today), countdown(new Date(next.startsAt).getTime() - now)].filter(Boolean).join(" · ")}
                title={<>{whoFor(next) === "You" ? "" : `${whoFor(next)}, `}{shortTitle(next.title)} at {clock(next.startMin)}</>}
                text={<>{next.space}{next.why.includes("manage") ? " · you manage this team" : ""}</>}
              />
            )}
            {atRisk && (
              <Insight
                tone="bad" icon="alert"
                eyebrow={`${relativeDay(atRisk.day, today)} ${clock(atRisk.startMin)} · needs a host`}
                title={`${shortTitle(atRisk.title)} has no host`}
                text={`${atRisk.signups} signed up. It is cancelled unless someone hosts.`}
                action={
                  <form action={toggleSignup}>
                    <input type="hidden" name="sessionId" value={atRisk.id} />
                    <input type="hidden" name="role" value="host" />
                    <button className="rq-btn rq-btn--primary" type="submit">I&apos;ll host this skate</button>
                  </form>
                }
              />
            )}
            {carpool && (
              <Insight
                tone="info" icon="car"
                eyebrow={relativeDay(carpool.d, today)}
                title="One trip covers both kids"
                text={`${carpool.kidA} ${clock(carpool.a.startMin)}, then ${carpool.kidB} ${clock(carpool.b.startMin)}, at the same rink.`}
              />
            )}
          </div>
        )}

        {view === "my" && sessions.length === 0 && (
          <p className="muted" style={{ margin: 0 }}>
            Nothing on the ice for {kids.length ? "your family" : "you"} this week. When a coach or the front desk adds{" "}
            {kids.length ? "anyone" : "you"} to a roster, their ice appears here. <Link href={href({ view: "rink" })}>See the whole rink</Link>.
          </p>
        )}

        {view === "my" ? (
          <SubTabs label="Your week" tabs={[
            { id: "week", label: "The week" },
            ...(answers.length > 0 || rsvpError ? [{ id: "coming", label: "Are you coming?", count: answers.filter((s) => !s.past).reduce((n, s) => n + s.people.filter((p) => p.answer === null).length, 0), tone: "warn" as const }] : []),
            ...(openIce.length > 0 ? [{ id: "open", label: "Open ice", count: openIce.length }] : []),
          ]}>
            <section className="rq-lanes" aria-label="Your week, one row per person">
              <div className="rq-lanes__row rq-lanes__row--head">
                <div className="rq-lanes__who"><span className="rq-label">Person</span></div>
                {days.map((d) => (
                  <div key={d} className={`rq-lanes__day${d === today ? " rq-lanes__day--today" : ""}`}>
                    <div className="rq-label">{WEEKDAYS[weekdayOf(d)]}{d === today ? " · Today" : ""}</div>
                    <div className="week__date">{dayNum(d)}</div>
                    {closures.filter((c) => c.day === d).map((c) => <ClosureNote key={c.id} c={c} />)}
                  </div>
                ))}
              </div>
              <Lane
                who={<><Avatar first={me.preferredName ?? me.firstName} last={me.lastName} /><div><strong>You</strong><small>Your teams and the ones you run</small></div></>}
                days={days} today={today} nowMin={nowMin}
                sessions={sessions.filter((s) => s.why.includes("you") || (s.why.includes("manage") && !s.why.some((w) => kidName.has(w))))}
                note={(s) => (s.why.includes("manage") && !s.why.includes("you") ? "You manage" : null)}
              />
              {kids.map((k) => (
                <Lane
                  key={k.id}
                  who={<><Avatar first={k.firstName} last={k.name.split(" ").slice(-1)[0]} color={colorOf(k.division)} /><div><strong>{k.firstName}{k.age !== null ? `, ${k.age}` : ""}</strong><small>{k.teams?.split(" · ")[0] ?? "No team yet"}</small></div></>}
                  days={days} today={today} nowMin={nowMin}
                  sessions={sessions.filter((s) => s.why.includes(k.id))}
                  note={(s) => (s.why.includes("manage") ? "You manage" : null)}
                />
              ))}
            </section>
          {view === "my" && (answers.length > 0 || rsvpError) && (
            <section className="section" aria-label="Are you coming?">
              <div className="tabhead">
                <span className="small muted">Practices and games in the next week. Your coach sees your answers.</span>
              </div>
              {rsvpError && <p className="formerror" role="alert">{rsvpError}</p>}
              <Answers sessions={answers} back={`/schedule?view=my&week=${monday}`}
                label={(s) => `${relativeDay(s.day, today)} · ${clock(s.startMin)} · ${shortTitle(s.title)} · ${s.space}`} />
            </section>
          )}
          {openIce.length > 0 && (
            <section className="section" aria-label="Open ice you can join">
              <div className="tabhead"><span className="small muted">Shared skates you can sign up for or host.</span></div>
              <div className="openice">
                {openIce.map((s) => {
                  const pct = Math.min(100, Math.round((s.signups / Math.max(1, s.minSignups)) * 100));
                  const short = Math.max(0, s.minSignups - s.signups);
                  return (
                    <div key={s.id} className="rq-card openice__card">
                      <span className="rq-ring-wrap" role="img" aria-label={signupText(s)}>
                        <span className="rq-ring" style={{ ["--value" as string]: pct }} />
                        <span className="rq-ring__count">{s.signups < s.minSignups ? `${s.signups}/${s.minSignups}` : s.signups}</span>
                      </span>
                      <div className="grow">
                        <strong>{shortTitle(s.title)}</strong>
                        <div className="small muted">{relativeDay(s.day, today)} {clock(s.startMin)} · {s.space}</div>
                        <div className="small" style={{ color: s.hosts < s.minHosts ? "var(--bad-ink)" : "var(--ink-muted)" }}>
                          {s.hosts < s.minHosts ? "Needs a host" : "Host set"}
                          {" · "}{short > 0 ? `${short} more to confirm` : s.status === "confirmed" ? "Confirmed" : "Enough skaters"}
                        </div>
                      </div>
                      <div className="openice__actions">
                        <form action={toggleSignup}>
                          <input type="hidden" name="sessionId" value={s.id} />
                          <button className="rq-btn rq-btn--sm" type="submit">{s.mine.participant ? "Drop out" : "Sign up"}</button>
                        </form>
                        {(s.hosts < s.minHosts || s.mine.host) && atRisk?.id !== s.id && (
                          <form action={toggleSignup}>
                            <input type="hidden" name="sessionId" value={s.id} />
                            <input type="hidden" name="role" value="host" />
                            <button className="rq-btn rq-btn--sm rq-btn--quiet" type="submit">{s.mine.host ? "Stop hosting" : "Host"}</button>
                          </form>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          </SubTabs>
        ) : (
          <>
            {noIceTeam && (
              <p className="muted" style={{ margin: 0 }}>That team has no ice in this season&apos;s plan. Pick a team below, or see the whole rink.</p>
            )}
            {view === "team" && (
              <div className="toolbar">
                <TeamPicker teams={teams} value={team?.id ?? ""} week={monday} />
                {blocks.length > 0 && (
                  <div className="blocks">
                    <span className="rq-label">Weekly ice</span>
                    {blocks.map((b, i) => (
                      <span key={i}><strong>{WEEKDAYS[b.weekday]}</strong> {timeSpan(hhmm(b.start), hhmm(b.end))} · {b.space.replace(/^Main rink, /, "")}</span>
                    ))}
                  </div>
                )}
              </div>
            )}
            {view === "rink" ? (
              <div className="panel">
                <DayTimeline label={`Whole rink, week of ${monthDay(monday)}`} nowMin={null} labelW={96}
                  lanes={days.map((d) => ({
                    key: d, split: true, today: d === today, nowMin: d === today ? nowMin : null,
                    label: `${WEEKDAYS[weekdayOf(d)]} ${dayNum(d)}`,
                    sub: d === today ? "Today" : closures.some((c) => c.day === d) ? "Closure" : undefined,
                    blocks: [
                      ...closures.filter((c) => c.day === d).map((c) => ({ id: c.id, start: c.startMin, end: c.endMin, title: `${c.space} closed`, sub: c.reason,
                        tone: "muted", closed: true, noAxis: true, part: sheetPart(c.space) })),
                      ...sessions.filter((s) => s.day === d).map((s) => ({ id: s.id, start: s.startMin, end: s.endMin, title: shortTitle(s.title),
                        sub: s.status === "cancelled" ? "Cancelled" : s.kind === "shared" ? signupText(s) : undefined,
                        tone: s.status === "cancelled" ? "muted" : colorOf(s.division), tentative: s.status === "tentative", part: sheetPart(s.space) })),
                    ],
                  }))} />
              </div>
            ) : (
            <section className="week" aria-label={`Week of ${monthDay(monday)}`}>
              {days.map((d) => {
                const list = sessions.filter((s) => s.day === d);
                return (
                  <div key={d} className={`week__day${d === today ? " week__day--today" : ""}`}>
                    <div className={`week__head${d === today ? " week__head--today" : ""}`}>
                      <div className="rq-label">{WEEKDAYS[weekdayOf(d)]}{d === today ? " · Today" : ""}</div>
                      <div className="week__date">{monthDay(d)}</div>
                    </div>
                    <div className="week__list">
                      {closures.filter((c) => c.day === d).map((c) => <ClosureBlock key={c.id} c={c} />)}
                      {list.length === 0 && <span className="week__none">No ice</span>}
                      {list.map((s) => <Event key={s.id} s={s} today={today} nowMin={nowMin} label={/ league game$/.test(s.title) ? "League game" : / practice$/.test(s.title) ? "Practice" : shortTitle(s.title)} />)}
                    </div>
                  </div>
                );
              })}
            </section>
            )}
          </>
        )}

        <div className="legend" aria-label="Colour key">
          {DIVISION_COLORS.map((c) => <span key={c.color} className="legend__item"><i className={`legend__swatch rq-event--${c.color}`} />{c.name}</span>)}
          <span className="legend__item"><i className="legend__swatch rq-event--slate" />Senior and adult</span>
          <span className="legend__item"><i className="legend__swatch legend__swatch--tentative" />Tentative: needs sign-ups or a host</span>
          <span className="legend__item"><Icon name="spark" size={14} />Ice times are a generated sample plan (TeamSnap has rosters, not ice).</span>
        </div>
      </main>
    </>
  );
}

const closedSpan = (c: CalClosure) => (c.startMin === 0 && c.endMin === 1440 ? "all day" : timeSpan(c.startMin, c.endMin));

/** A closure in the week grid: the ice is out of service for this stretch. */
function ClosureBlock({ c }: { c: CalClosure }) {
  return (
    <article className="rq-event ev--closure">
      <div className="rq-event__time">{closedSpan(c)}</div>
      <div className="rq-event__title">{`${c.space} closed`}</div>
      <div className="ev__meta">{c.reason}</div>
    </article>
  );
}

/** A closure under the day's heading in Your week. */
function ClosureNote({ c }: { c: CalClosure }) {
  return <div className="ev__meta ev__closed" title={c.reason}>{`${c.space} closed ${closedSpan(c)}`}</div>;
}

function Lane({ who, days, today, nowMin, sessions, note }: {
  who: React.ReactNode; days: string[]; today: string; nowMin: number; sessions: CalSession[]; note: (s: CalSession) => string | null;
}) {
  return (
    <div className="rq-lanes__row">
      <div className="rq-lanes__who">{who}</div>
      {days.map((d) => {
        const list = sessions.filter((s) => s.day === d);
        return (
          <div key={d} className={`rq-lanes__cell${d === today ? " rq-lanes__cell--today" : ""}`} data-day={`${WEEKDAYS[weekdayOf(d)]} ${dayNum(d)}`}>
            {list.map((s) => <Event key={s.id} s={s} today={today} nowMin={nowMin} label={shortTitle(s.title)} note={note(s)} />)}
          </div>
        );
      })}
    </div>
  );
}

function Event({ s, today, nowMin, label, note }: { s: CalSession; today: string; nowMin: number; label: string; note?: string | null }) {
  const shared = s.kind === "shared";
  const live = s.day === today && s.startMin <= nowMin && nowMin < s.endMin && s.status !== "cancelled";
  const cls = [
    "rq-event", `rq-event--${colorOf(s.division)}`,
    s.status === "tentative" && "rq-event--tentative",
    s.past && !live && "ev--past", s.status === "cancelled" && "ev--cancelled", live && "ev--now",
  ].filter(Boolean).join(" ");
  return (
    <article className={cls}>
      <div className="rq-event__time">{live ? "Now · " : ""}{timeSpan(s.startMin, s.endMin)}</div>
      <div className="rq-event__title">{label}</div>
      {s.space !== "Main rink" && <div className="ev__meta">{s.space.replace(/^Main rink, /, "")}</div>}
      {s.locker && s.status !== "cancelled" && <div className="ev__meta">{s.locker}</div>}
      {note && <div className="ev__meta"><strong>{note}</strong></div>}
      {s.status === "cancelled" && <div className="ev__meta"><strong>Cancelled</strong>{s.cancelledReason ? `: ${s.cancelledReason.replace(/^Club closed for the holiday$/, "holiday")}` : ""}</div>}
      {shared && s.status !== "cancelled" && (
        <>
          <div className="ev__bar"><span style={{ width: `${Math.min(100, (s.signups / Math.max(1, s.minSignups)) * 100)}%` }} /></div>
          <div className="ev__meta">{signupText(s)}{s.hosts < s.minHosts ? " · no host" : ""}{s.status === "tentative" && !s.past ? " · tentative" : ""}</div>
        </>
      )}
    </article>
  );
}
