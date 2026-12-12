import { accounts, clubStats, divisions, hats, kids, managedTeams, myTeams, organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "./AppBar";

export const dynamic = "force-dynamic";

const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const standingBadge: Record<string, string> = { good: "rq-badge--ok", reminded: "rq-badge--warn", charging_blocked: "rq-badge--bad", closed: "" };

export default async function Home() {
  const me = await requirePerson();
  const [org, myHats, teams, family, accts, managed] = await Promise.all([
    organizationName(me.organizationId), hats(me.id), myTeams(me.id), kids(me.id), accounts(me.id), managedTeams(me.id),
  ]);
  const seesClub = myHats.some((h) => h.tier === "governance" || h.tier === "staff");
  const [stats, divs] = seesClub ? await Promise.all([clubStats(me.organizationId), divisions(me.organizationId)]) : [null, []];

  return (
    <>
      <AppBar who={me} current="home" />
      <main className="page">
        <div className="page__head">
          <div>
            <div className="rq-label page__eyebrow">{org}</div>
            <h1 className="rq-h display-lg">Hi, {me.preferredName ?? me.firstName}</h1>
          </div>
        </div>

        <section aria-labelledby="hats">
          <span id="hats" className="rq-label">Your hats</span>
          <div className="chips" style={{ marginTop: "var(--space-3)" }}>
            {myHats.length === 0 && <span className="empty">No roles yet.</span>}
            {myHats.map((h, i) => (
              <span key={i} className={`rq-badge${h.tier === "governance" || h.tier === "staff" ? " rq-badge--info" : h.tier === "volunteer" ? " rq-badge--ok" : ""}`}>
                {h.role} · {h.scope ?? "Whole club"}
              </span>
            ))}
          </div>
        </section>

        {stats && (
          <section className="section" aria-labelledby="club">
            <span id="club" className="rq-label">The club</span>
            <div className="grid grid--5">
              {([["People", stats.people], ["Minors", stats.minors], ["Households", stats.households], ["Teams", stats.teams], ["Roster spots", stats.rosterSpots]] as const).map(([k, v]) => (
                <div key={k} className="rq-card"><span className="rq-label">{k}</span><span className="stat rq-reading">{v}</span></div>
              ))}
            </div>
            <div className="rq-table-wrap" style={{ marginTop: "var(--space-5)" }}>
              <table className="rq-table">
                <thead><tr><th>Division / program</th><th className="rq-num">Teams &amp; programs</th><th className="rq-num">Roster spots</th></tr></thead>
                <tbody>{divs.map((d) => <tr key={d.name}><td>{d.name}</td><td className="rq-num">{d.teams}</td><td className="rq-num">{d.players}</td></tr>)}</tbody>
              </table>
            </div>
          </section>
        )}

        {managed.length > 0 && (
          <section className="section" aria-labelledby="run">
            <span id="run" className="rq-label">Teams you run</span>
            <div className="rq-table-wrap">
              <table className="rq-table">
                <thead><tr><th>Team</th><th>Your role</th><th className="rq-num">Players</th><th className="rq-num">Minors</th><th className="rq-num">With a guardian on file</th></tr></thead>
                <tbody>
                  {managed.map((t) => (
                    <tr key={t.teamId}>
                      <td>{t.team}</td><td>{t.roles}</td><td className="rq-num">{t.players}</td><td className="rq-num">{t.minors}</td>
                      <td className="rq-num">{t.minors ? `${t.withGuardian} of ${t.minors}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {family.length > 0 && (
          <section className="section" aria-labelledby="family">
            <span id="family" className="rq-label">Your family</span>
            <div className="grid grid--3">
              {family.map((k) => (
                <div key={k.id} className="rq-card">
                  <div className="rq-card__head">
                    <h2 className="rq-card__title">{k.name}</h2>
                    {k.age !== null && <span className="rq-badge">Age {k.age}</span>}
                  </div>
                  <div className="rq-kv"><span>Teams</span><span>{k.teams ?? "—"}</span></div>
                  <div className="rq-kv"><span>Also guardian</span><span>{k.coGuardians ?? "—"}</span></div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid grid--2 section">
          <section aria-labelledby="play">
            <span id="play" className="rq-label">Where you play</span>
            {teams.length === 0 ? <p className="empty">Not on a roster.</p> : (
              <div className="rq-table-wrap">
                <table className="rq-table">
                  <thead><tr><th>Team</th><th>#</th><th>Pos</th><th className="rq-num">Roster</th></tr></thead>
                  <tbody>
                    {teams.map((t) => (
                      <tr key={t.teamId}>
                        <td>{t.team}{t.parent && <span className="rq-table__sub">{t.parent}</span>}</td>
                        <td className="rq-reading">{t.jersey ?? "—"}</td><td>{t.position ?? "—"}</td><td className="rq-num">{t.rosterSize}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="acct">
            <span id="acct" className="rq-label">House account</span>
            {accts.length === 0 ? <p className="empty">No household account yet.</p> : (
              <div className="rq-stack">
                {accts.map((a) => (
                  <div key={a.account} className="rq-card">
                    <div className="rq-card__head">
                      <h2 className="rq-card__title">{a.account}</h2>
                      <span className={`rq-badge ${standingBadge[a.standing] ?? ""}`}>{a.standing.replace("_", " ")}</span>
                    </div>
                    <div className="rq-kv"><span>Balance</span><span>{usd(a.balanceCents)}</span></div>
                    <div className="rq-kv"><span>Household</span><span>{a.household} · {a.members} people</span></div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
