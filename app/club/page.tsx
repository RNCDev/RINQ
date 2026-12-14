import Link from "next/link";
import { redirect } from "next/navigation";
import { colorOf } from "@/lib/cal";
import { catchUpFor } from "@/lib/billing-data";
import { can } from "@/lib/rbac";
import { accountsOwing, clubStats, divisions, minorsWithoutGuardian, organizationName, searchPeople } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { Insight, PageHead, usd } from "../ui";

export const dynamic = "force-dynamic";

export default async function ClubPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requirePerson();
  if (!(await can(me.id, "club.view"))) redirect("/home");
  const [search, seeAccounts, manageRoles, seeLog, manageForms, seeMedical, manageTickets, exportAccounts] = await Promise.all([
    can(me.id, "people.search"), can(me.id, "accounts.view"), can(me.id, "roles.manage"), can(me.id, "audit.view"),
    can(me.id, "forms.manage"), can(me.id, "medical.view"), can(me.id, "tickets.manage"), can(me.id, "accounts.export"),
  ]);
  await catchUpFor(me.id);
  const q = search ? ((await searchParams).q ?? "").slice(0, 60) : "";
  const org = me.organizationId;
  const [name, stats, divs, noGuardian, owing, hits] = await Promise.all([
    organizationName(org), clubStats(org), divisions(org), minorsWithoutGuardian(org),
    seeAccounts ? accountsOwing(org) : null, q.trim() ? searchPeople(org, q) : Promise.resolve([]),
  ]);

  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow={`${name} · Club`} title="The club" sub="Everyone, every team, and the gaps to close. Staff and board only.">
          {manageRoles && <Link className="rq-btn" href="/club/roles">Roles</Link>}
          {manageForms && <Link className="rq-btn" href="/club/forms">Forms</Link>}
          {manageTickets && <Link className="rq-btn" href="/club/tickets">Tickets</Link>}
          {seeAccounts && <Link className="rq-btn" href="/club/billing">Billing</Link>}
          {exportAccounts && <Link className="rq-btn" href="/club/accounting">Accounting</Link>}
          {seeLog && <Link className="rq-btn" href="/club/changes">Change log</Link>}
          <Link className="rq-btn" href="/schedule?view=rink">See the whole rink</Link>
        </PageHead>

        <div className="insights">
          {noGuardian > 0 && (
            <Insight tone="warn" icon="shield" eyebrow="Rosters" title={`${noGuardian} ${noGuardian === 1 ? "minor has" : "minors have"} no guardian on file`}
              text="Under-18 players on a roster with no parent or guardian linked. Add one before the next waiver or message goes out." />
          )}
          {owing && (
            <Insight tone="info" icon="users" eyebrow="House accounts" title={`${owing.n} ${owing.n === 1 ? "account owes" : "accounts owe"} ${usd(owing.cents)}`}
              text="Balances on house accounts right now. Demo history only." action={<Link className="small" href="/club/billing">See who owes what →</Link>} />
          )}
        </div>

        <section className="section" aria-labelledby="people">
          <div className="section__head"><h2 id="people" className="section__title">People</h2></div>
          <div className="grid grid--5">
            {([["People", stats.people], ["Minors", stats.minors], ["Households", stats.households], ["Teams", stats.teams], ["Roster spots", stats.rosterSpots]] as const).map(([k, v]) => (
              <div key={k} className="rq-card"><span className="rq-label">{k}</span><span className="stat">{v.toLocaleString("en-US")}</span></div>
            ))}
          </div>
          {search && <form className="row club__search" role="search">
            <label className="rq-field grow">
              <span className="rq-field__label">Find someone</span>
              <input className="rq-input" name="q" defaultValue={q} placeholder="First or last name" />
            </label>
            <button className="rq-btn rq-btn--primary" type="submit">Search</button>
          </form>}
          {q.trim() && (hits.length === 0 ? <div className="rq-card"><span className="empty">{`Nobody matches “${q}”.`}</span></div> : (
            <div className="rq-table-wrap">
              <table className="rq-table">
                <thead><tr><th>Name</th><th className="rq-num">Age</th><th>Teams</th><th>Household</th>{seeMedical && <th />}</tr></thead>
                <tbody>{hits.map((p) => (
                  <tr key={p.id}><td>{p.name}</td><td className="rq-num">{p.age ?? "—"}</td><td>{p.teams ?? "—"}</td><td>{p.household ?? "—"}</td>{seeMedical && <td className="rq-num"><Link href={`/club/medical/${p.id}`}>Medical</Link></td>}</tr>
                ))}</tbody>
              </table>
            </div>
          ))}
        </section>

        <section className="section" aria-labelledby="divs">
          <div className="section__head"><h2 id="divs" className="section__title">Divisions</h2></div>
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
      </main>
    </>
  );
}
