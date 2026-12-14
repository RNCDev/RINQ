import Link from "next/link";
import { redirect } from "next/navigation";
import { addDays, mondayOf, nowLocal, relativeDay, timeSpan } from "@/lib/cal";
import { managedTeams, organizationName, roster } from "@/lib/queries";
import { conversationForGroup } from "@/lib/messages";
import { rosterForms } from "@/lib/forms";
import { STATUS } from "../account/forms/labels";
import { teamWeek } from "@/lib/schedule";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { PageHead } from "../ui";

export const dynamic = "force-dynamic";

export default async function TeamsPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const me = await requirePerson();
  const q = await searchParams;
  const [org, teams] = await Promise.all([organizationName(me.organizationId), managedTeams(me.id)]);
  if (!teams.length) redirect("/home");
  const team = teams.find((t) => t.teamId === q.team) ?? teams[0];
  const chat = team ? await conversationForGroup(me.id, team.teamId) : null;
  const { today } = nowLocal();
  const monday = mondayOf(today);
  const [players, thisWeek, nextWeek, forms] = await Promise.all([
    roster(team.teamId), teamWeek(me.organizationId, monday, team.teamId), teamWeek(me.organizationId, addDays(monday, 7), team.teamId), rosterForms(me.id, team.teamId),
  ]);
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
                  <thead><tr><th>#</th><th>Name</th><th>Pos</th><th>Guardian</th><th>Forms</th></tr></thead>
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
                  <span>{s.kind === "shared" ? `${s.hosts}/${s.minHosts} hosts` : s.space}</span>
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
