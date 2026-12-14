import Link from "next/link";
import { redirect } from "next/navigation";
import { addDays, clock, mondayOf, nowLocal, relativeDay, timeSpan } from "@/lib/cal";
import { managedTeams, organizationName, roster } from "@/lib/queries";
import { conversationForGroup } from "@/lib/messages";
import { rosterForms } from "@/lib/forms";
import { seasonRecord, teamUpcoming } from "@/lib/rsvp";
import { ANSWER_TEXT } from "../schedule/Answers";
import { nudgeAction } from "./actions";
import { Insight } from "../ui";
import { STATUS } from "../account/forms/labels";
import { teamWeek } from "@/lib/schedule";
import { facilityCatchUpFor } from "@/lib/facility-data";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { PageHead } from "../ui";

export const dynamic = "force-dynamic";

const NUDGED: Record<string, [string, "ok" | "info" | "warn"]> = {
  ok: ["Posted in the team chat: the players who haven't answered are named.", "ok"],
  none: ["Everyone has answered that session already.", "info"],
  closed: ["That session has started, so there's no one to nudge.", "info"],
  notfound: ["That isn't one of your team's sessions.", "warn"],
  invalid: ["That didn't post. Try again.", "warn"],
};

export default async function TeamsPage({ searchParams }: { searchParams: Promise<{ team?: string; nudged?: string | string[]; taken?: string }> }) {
  const me = await requirePerson();
  // Locker rooms for the next two weeks (idempotent; usually nothing to do).
  await facilityCatchUpFor(me.id);
  const q = await searchParams;
  const [org, teams] = await Promise.all([organizationName(me.organizationId), managedTeams(me.id)]);
  if (!teams.length) redirect("/home");
  const team = teams.find((t) => t.teamId === q.team) ?? teams[0];
  const chat = team ? await conversationForGroup(me.id, team.teamId) : null;
  const { today } = nowLocal();
  const monday = mondayOf(today);
  const [players, thisWeek, nextWeek, forms, coming, record] = await Promise.all([
    roster(team.teamId), teamWeek(me.organizationId, monday, team.teamId), teamWeek(me.organizationId, addDays(monday, 7), team.teamId), rosterForms(me.id, team.teamId),
    teamUpcoming(me.id, team.teamId, 3), seasonRecord(team.teamId),
  ]);
  const nudged = typeof q.nudged === "string" && Object.hasOwn(NUDGED, q.nudged) ? NUDGED[q.nudged] : null;
  const recordDemo = [...record.values()].some((r) => r.demo);
  const owe = [...forms.values()].filter((f) => f.status !== "done").length;
  const upcoming = [...thisWeek, ...nextWeek].filter((s) => !s.past && s.status !== "cancelled").slice(0, 5);
  const noGuardian = players.filter((p) => p.minor && !p.guardians).length;

  return (
    <>
      <AppBar who={me} current="teams" />
      <main className="page">
        <PageHead eyebrow={`${org} · Teams you run`} title={team.team}
          sub={`${team.roles} · ${players.length} on the roster${team.minors ? ` · ${team.minors} minors` : ""}`}>
          {teams.length > 1 && (
            <nav className="rq-segmented" aria-label="Team">
              {teams.map((t) => (
                <Link key={t.teamId} className="rq-segmented__item" aria-current={t.teamId === team.teamId ? "page" : undefined} href={`/teams?team=${t.teamId}`}>{t.team}</Link>
              ))}
            </nav>
          )}
        </PageHead>

        {(nudged || q.taken === "1") && (
          <div className="insights">
            {nudged && <Insight tone={nudged[1]} icon="users" eyebrow="Nudge" title={nudged[0]} />}
            {q.taken === "1" && <Insight tone="ok" icon="spark" eyebrow="Attendance" title="Attendance saved" text="It's in the change log, and the roster's Attended column is updated." />}
          </div>
        )}
        {coming && coming.length > 0 && (
          <section className="section" aria-labelledby="coming" id="coming">
            <div className="section__head"><h2 id="coming" className="section__title">Who&apos;s coming</h2></div>
            <div className="rsvp">
              {coming.map((c) => (
                <div key={c.id} className="rq-card rsvp__session">
                  <span className="rq-label">{`${relativeDay(c.day, today)} · ${clock(c.startMin)}`}</span>
                  <strong>{c.title}</strong>
                  <span className="small">{`${c.counts.going} going · ${c.counts.maybe} maybe · ${c.counts.not_going} can't · ${c.counts.none} no reply`}</span>
                  {c.demo && <span className="small muted">Includes demo answers.</span>}
                  <details>
                    <summary className="small">Players</summary>
                    {c.people.map((p) => (
                      <div key={p.id} className="rq-kv small">
                        <span>{p.name}</span>
                        <span>{p.answer ? ANSWER_TEXT[p.answer] : <span className="muted">No reply</span>}{p.note ? ` · “${p.note}”` : ""}{p.demo ? " · demo" : ""}</span>
                      </div>
                    ))}
                  </details>
                  <div className="row">
                    {!c.past && c.counts.none > 0 && (
                      <form action={nudgeAction}>
                        <input type="hidden" name="sessionId" value={c.id} />
                        <input type="hidden" name="team" value={team.teamId} />
                        <button className="rq-btn rq-btn--sm" type="submit">Nudge the no-replies</button>
                      </form>
                    )}
                    {c.open && <Link className="rq-btn rq-btn--sm rq-btn--primary" href={`/teams/attendance/${c.id}?team=${team.teamId}`}>{c.taken ? "Attendance taken ✓" : "Take attendance"}</Link>}
                  </div>
                </div>
              ))}
            </div>
            {recordDemo && <span className="small muted">The Attended column includes demo attendance.</span>}
          </section>
        )}

        <div className="split">
          <section className="section" aria-labelledby="roster">
            <div className="section__head">
              <h2 id="roster" className="section__title">Roster</h2>
              {noGuardian > 0 && <span className="rq-badge rq-badge--warn">{`${noGuardian} without a guardian on file`}</span>}
              {owe > 0 && <span className="rq-badge rq-badge--warn">{`${owe} still owe forms`}</span>}
            </div>
            {players.length === 0 ? <div className="rq-card"><span className="empty">Nobody on this roster yet.</span></div> : (
              <div className="rq-table-wrap">
                <table className="rq-table">
                  <thead><tr><th>#</th><th>Name</th><th>Pos</th><th>Guardian</th><th>Forms</th><th>Attended</th></tr></thead>
                  <tbody>{players.map((p) => (
                    <tr key={p.id}>
                      <td className="rq-reading">{p.jersey ?? "—"}</td>
                      <td>{forms.get(p.id)?.contacts ? <Link href={`/teams/player/${p.id}?team=${team.teamId}`}>{p.name}</Link> : p.name}</td>
                      <td>{p.position ?? "—"}</td>
                      <td>{p.minor ? (p.guardians ?? <span className="rq-badge rq-badge--warn">No guardian</span>) : <span className="muted">Adult</span>}</td>
                      <td>{(() => {
                        const f = forms.get(p.id);
                        if (!f) return <span className="muted">—</span>;
                        return (
                          <span className="row">
                            <span className={`rq-badge ${STATUS[f.status].badge}`}>{STATUS[f.status].text}</span>
                            {f.medical === "shared" && <span className="small">Medical notes</span>}
                            {f.medical === "private" && <span className="small muted">On file · ask the office</span>}
                          </span>
                        );
                      })()}</td>
                      <td className="small">{(() => {
                        const r = record.get(p.id);
                        if (!r || r.present + r.absent + r.excused === 0) return <span className="muted">—</span>;
                        return `${r.present} of ${r.present + r.absent}${r.excused ? ` · ${r.excused} excused` : ""}`;
                      })()}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>

          <aside className="section" style={{ gap: "var(--space-4)" }} aria-label="Ice and messages">
            <div className="rq-card">
              <span className="rq-label">Next on the ice</span>
              {upcoming.length === 0 ? <span className="empty">No ice booked in the next two weeks.</span> : upcoming.map((s) => (
                <div key={s.id} className="rq-kv">
                  <span>{relativeDay(s.day, today)} · {timeSpan(s.startMin, s.endMin)}</span>
                  <span>{s.kind === "shared" ? `${s.hosts}/${s.minHosts} hosts` : s.locker ? `${s.space} · ${s.locker}` : s.space}</span>
                </div>
              ))}
              <Link className="small" href={`/schedule?view=team&team=${team.teamId}`}>See the team calendar →</Link>
            </div>
            <div className="rq-card rq-stack">
              <span className="rq-label">Message the team</span>
              <span className="small">{`The team chat reaches ${players.length} players${team.minors ? " and the guardians of the kids" : ""}. You can pin and remove messages there.`}</span>
              {chat ? <Link className="rq-btn rq-btn--primary" href={`/messages/${chat}`}>Open the team chat</Link> : <span className="empty">No chat for this team.</span>}
            </div>
          </aside>
        </div>
      </main>
    </>
  );
}
