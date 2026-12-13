import Link from "next/link";
import { clock, colorOf, mondayOf, nowLocal, relativeDay, shortTitle } from "@/lib/cal";
import { accounts, clubStats, divisions, hats, householdPeople, kids, managedTeams, minorsWithoutGuardian, myTeams, organizationName } from "@/lib/queries";
import { mySessions, scheduledTeams } from "@/lib/schedule";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { toggleSignup } from "../schedule/actions";
import { Avatar, countdown, Insight, PageHead, usd } from "../ui";

export const dynamic = "force-dynamic";

const standingBadge: Record<string, string> = { good: "rq-badge--ok", reminded: "rq-badge--warn", charging_blocked: "rq-badge--bad", closed: "" };
const standingText: Record<string, string> = { good: "Good standing", reminded: "Reminder sent", charging_blocked: "Charging paused", closed: "Closed" };

export default async function Home({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const me = await requirePerson();
  const { welcome } = await searchParams;
  const { today } = nowLocal();
  const [org, myHats, teams, family, accts, managed, upcoming, week, household, iced] = await Promise.all([
    organizationName(me.organizationId), hats(me.id), myTeams(me.id), kids(me.id), accounts(me.id), managedTeams(me.id),
    mySessions(me.id, me.organizationId, today, 8), mySessions(me.id, me.organizationId, mondayOf(today), 7), householdPeople(me.id),
    scheduledTeams(me.organizationId, me.id),
  ]);
  const hasIce = new Set(iced.map((t) => t.id));
  const teamLink = (id: string, name: string) => hasIce.has(id)
    ? <Link href={`/schedule?view=team&team=${id}`}>{name}</Link>
    : <span>{name} <span className="small muted">· no ice this season</span></span>;
  const seesClub = myHats.some((h) => h.tier === "governance" || h.tier === "staff");
  const [stats, divs, noGuardian] = seesClub
    ? await Promise.all([clubStats(me.organizationId), divisions(me.organizationId), minorsWithoutGuardian(me.organizationId)])
    : [null, [], 0];

  const first = me.preferredName ?? me.firstName;
  const kidName = new Map(family.map((k) => [k.id, k.firstName]));
  const kidColor = new Map(family.map((k) => [k.id, colorOf(k.division)]));
  const whoFor = (why: string[]) => why.filter((w) => kidName.has(w)).map((w) => kidName.get(w)).join(" and ") || null;
  const now = Date.now();
  const next = upcoming.find((s) => s.status !== "cancelled" && new Date(s.startsAt).getTime() > now);
  const atRisk = upcoming.find((s) => s.kind === "shared" && s.status === "tentative" && !s.past && s.why.includes("you") && s.hosts < s.minHosts);
  const liveWeek = week.filter((s) => s.status !== "cancelled");
  const people = new Set(liveWeek.flatMap((s) => [...s.why.filter((w) => kidName.has(w)), ...(s.why.some((w) => w === "you" || w === "manage") ? ["me"] : [])]));
  const isNew = welcome === "1" || (!teams.length && !family.length && !managed.length && !myHats.length);
  const others = household.filter((p) => p.id !== me.id);

  return (
    <>
      <AppBar who={me} current="home" />
      <main className="page">
        <PageHead
          eyebrow={org}
          title={`Hi, ${first}`}
          sub={liveWeek.length
            ? `This week: ${liveWeek.length} ${liveWeek.length === 1 ? "session" : "sessions"} across ${people.size} ${people.size === 1 ? "person" : "people"}.`
            : "Nothing on the ice for you this week."}
        >
          {others.length > 0 && (
            <span className="rq-avatars" role="img" aria-label={`Your household: ${household.map((p) => p.firstName).join(", ")}`}>
              <Avatar first={first} last={me.lastName} />
              {others.map((p) => <Avatar key={p.id} first={p.firstName} last={p.lastName} color={kidColor.get(p.id) ?? "slate"} />)}
            </span>
          )}
          {!liveWeek.length && seesClub
            ? <Link className="rq-btn" href="/schedule?view=rink">See the whole rink</Link>
            : <Link className="rq-btn" href="/schedule">See your week</Link>}
        </PageHead>

        {(isNew || next || atRisk || noGuardian > 0) && (
          <div className="insights">
            {isNew && (
              <Insight tone="info" icon="spark" eyebrow="Welcome to RINQ" title="Your account is set up"
                text="When a coach or the front desk adds you or your kids to a roster, your ice shows up here and on your schedule." />
            )}
            {next && (
              <Insight tone="ok" icon="clock"
                eyebrow={[relativeDay(next.day, today), countdown(new Date(next.startsAt).getTime() - now)].filter(Boolean).join(" · ")}
                title={<>{whoFor(next.why) ? `${whoFor(next.why)}, ` : ""}{shortTitle(next.title)} at {clock(next.startMin)}</>}
                text={<>{next.space}{next.why.includes("manage") ? " · you manage this team" : ""}</>} />
            )}
            {atRisk && (
              <Insight tone="bad" icon="alert"
                eyebrow={`${relativeDay(atRisk.day, today)} ${clock(atRisk.startMin)} · needs a host`}
                title={`${shortTitle(atRisk.title)} has no host`}
                text={`${atRisk.signups} signed up. It is cancelled unless someone hosts.`}
                action={
                  <form action={toggleSignup}>
                    <input type="hidden" name="sessionId" value={atRisk.id} />
                    <input type="hidden" name="role" value="host" />
                    <button className="rq-btn rq-btn--primary" type="submit">I&apos;ll host this skate</button>
                  </form>
                } />
            )}
            {noGuardian > 0 && (
              <Insight tone="warn" icon="shield" eyebrow="Rosters"
                title={`${noGuardian} ${noGuardian === 1 ? "minor has" : "minors have"} no guardian on file`}
                text="Under-18 players on a roster with no parent or guardian linked. Add one before the next waiver or message goes out." />
            )}
          </div>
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
                <div className="rq-table-wrap">
                  <table className="rq-table">
                    <thead><tr><th>Division / program</th><th className="rq-num">Teams &amp; programs</th><th className="rq-num">Roster spots</th></tr></thead>
                    <tbody>{divs.map((d) => (
                      <tr key={d.name}>
                        <td><span className="row"><span className={`rq-avatar rq-avatar--sm rq-avatar--${colorOf(d.name)}`} aria-hidden="true">{d.name[0]}</span>{d.name}</span></td>
                        <td className="rq-num">{d.teams}</td><td className="rq-num">{d.players}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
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
          </div>

          <aside className="section" style={{ gap: "var(--space-4)" }} aria-label="Account and roles">
            <div className="rq-card">
              <span className="rq-label">House account</span>
              {accts.length === 0 ? <span className="empty">No house account yet.</span> : accts.map((a) => (
                <div key={a.account} className="rq-stack" style={{ gap: "var(--space-2)" }}>
                  <div className="row"><span className="stat grow rq-reading">{usd(a.balanceCents)}</span><span className={`rq-badge ${standingBadge[a.standing] ?? ""}`}>{standingText[a.standing] ?? a.standing}</span></div>
                  <div className="small muted">{a.account} · {a.members} {a.members === 1 ? "person" : "people"}</div>
                </div>
              ))}
            </div>
            <div className="rq-card">
              <span className="rq-label">Your hats</span>
              {myHats.length === 0 ? <span className="empty">No roles yet.</span> : (
                <div className="chips">
                  {myHats.map((h, i) => (
                    <span key={i} className={`rq-badge${h.tier === "governance" || h.tier === "staff" ? " rq-badge--info" : h.tier === "volunteer" ? " rq-badge--ok" : ""}`}>
                      {h.role} · {h.scope ?? "Whole club"}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>
    </>
  );
}
