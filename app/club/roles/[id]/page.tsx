import Link from "next/link";
import { organizationName, searchPeople } from "@/lib/queries";
import { personInOrg, roleDetail, roleList, scopeGroups } from "@/lib/roles-admin";
import { can } from "@/lib/rbac";
import { AppBar } from "../../../AppBar";
import { PageHead } from "../../../ui";
import { assignRoleAction, copyRoleAction, endAssignmentAction, retireRoleAction, saveRoleAction } from "../actions";
import { ERRORS, requireRoleAdmin } from "../guard";
import { RoleFields } from "../RoleForm";

export const dynamic = "force-dynamic";

const SAVED: Record<string, string> = {
  created: "Role created. Now give it to someone below.",
  copied: "Copy made. Rename it and adjust what it may do.",
  role: "Saved.",
  assigned: "Role given. It works straight away.",
  ended: "Ended. If it had started, they lost what it granted today; if not, it's cancelled.",
  scheduled: "Role scheduled. It starts on the date you chose; until then it grants nothing, and you can cancel it below.",
};
const KIND: Record<string, string> = { committee: "Committees", staff_department: "Staff departments", program: "Divisions and programs", team: "Teams", level: "Levels", parents_of: "Parents of", custom: "Other groups" };

type Search = { saved?: string; error?: string; q?: string; pick?: string; confirm?: string };

export default async function RolePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const me = await requireRoleAdmin();
  const { id } = await params;
  const { saved, error, q = "", pick, confirm } = await searchParams;
  const org = me.organizationId;
  const [name, detail, roles, groups, seeLog] = await Promise.all([organizationName(org), roleDetail(org, id), roleList(org), scopeGroups(org), can(me.id, "audit.view")]);
  const crumbs = <><Link href="/club">{name} · Club</Link> › <Link href="/club/roles">Roles</Link></>;

  if (!detail) {
    return (
      <>
        <AppBar who={me} current="club" />
        <main className="page">
          <PageHead eyebrow={crumbs} title="Not found" sub="That isn't a role in this club, or the link is broken." />
          <Link className="rq-btn" href="/club/roles">Back to roles</Link>
        </main>
      </>
    );
  }
  const { role, holders, changes } = detail;
  const query = q.slice(0, 60);
  const [hits, picked] = await Promise.all([query.trim() && !pick ? searchPeople(org, query) : Promise.resolve([]), personInOrg(org, pick)]);
  const categories = [...new Set(roles.map((r) => r.category).filter((c): c is string => Boolean(c)))];
  const kinds = [...new Set(groups.map((g) => g.kind))];
  const here = `/club/roles/${role.id}`;

  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow={crumbs} title={role.name}
          sub={role.isSystem ? "Built in. It always keeps “Manage roles” and can't be retired, so someone can always manage roles." : role.retired ? "Retired: it grants nothing and can't be given to anyone." : role.description ?? undefined}>
          <form action={copyRoleAction}><input type="hidden" name="roleId" value={role.id} /><button className="rq-btn" type="submit">Copy this role</button></form>
          {!role.isSystem && !role.retired && <Link className="rq-btn" href={`${here}?confirm=retire`}>Retire this role</Link>}
        </PageHead>
        {saved && SAVED[saved] && <p className="small" role="status">{SAVED[saved]}</p>}
        {error && <p className="formerror" role="alert">{ERRORS[error] ?? "That didn't work."}</p>}

        {confirm === "retire" && !role.isSystem && !role.retired && (
          <div className="rq-card rq-card--attention rq-stack" role="alertdialog" aria-label="Retire this role?">
            <strong>Retire {role.name}?</strong>
            <span className="small">{role.people === 0 ? "Nobody holds it now." : `${role.people} ${role.people === 1 ? "person loses" : "people lose"} what it grants, today.`} Their record stays in the list below.</span>
            <form action={retireRoleAction} className="row">
              <input type="hidden" name="roleId" value={role.id} />
              <button className="rq-btn rq-btn--primary" type="submit">Retire it</button>
              <Link className="rq-btn rq-btn--quiet" href={here}>Keep it</Link>
            </form>
          </div>
        )}

        <section className="section" aria-labelledby="what">
          <div className="section__head"><h2 id="what" className="section__title">What it may do</h2></div>
          <form action={saveRoleAction} className="rq-card rq-stack">
            <input type="hidden" name="roleId" value={role.id} />
            <RoleFields name={role.name} description={role.description ?? ""} category={role.category ?? ""} permissions={role.permissions}
              categories={categories} locked={role.isSystem ? ["roles.manage"] : []} />
            <div className="row"><button className="rq-btn rq-btn--primary" type="submit" disabled={role.retired}>Save</button></div>
          </form>
        </section>

        <section className="section" aria-labelledby="who">
          <div className="section__head"><h2 id="who" className="section__title">People with this role</h2><span className="small muted">{role.people} now</span></div>
          {holders.length === 0 ? <div className="rq-card"><span className="empty">Nobody yet.</span></div> : (
            <div className="rq-table-wrap">
              <table className="rq-table">
                <thead><tr><th>Name</th><th>For</th><th>Since</th><th>Until</th><th></th></tr></thead>
                <tbody>{holders.map((h) => (
                  <tr key={h.id} className={h.active || h.upcoming ? undefined : "is-past"}>
                    <td>{h.name}{h.upcoming && <span className="rq-badge rq-badge--warn roles__lock">Starts {h.startsOn}</span>}</td>
                    <td>{h.scope ?? "Whole club"}</td><td>{h.startsOn}</td><td>{h.endsOn && h.endsOn < h.startsOn ? "Cancelled" : h.endsOn ?? "—"}</td>
                    <td className="rq-num">{h.canEnd && (
                      <form action={endAssignmentAction}>
                        <input type="hidden" name="roleId" value={role.id} /><input type="hidden" name="assignmentId" value={h.id} />
                        <button className="rq-btn rq-btn--sm" type="submit">{h.upcoming ? "Cancel" : "End"}</button>
                      </form>
                    )}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>

        {!role.retired && (
          <section className="section" aria-labelledby="assign">
            <div className="section__head"><h2 id="assign" className="section__title">Assign</h2></div>
            <div className="rq-card rq-stack">
              {!picked ? (
                <>
                  <form className="row" role="search" action={`${here}#assign`}>
                    <label className="rq-field grow">
                      <span className="rq-field__label">Find the person</span>
                      <input className="rq-input" name="q" defaultValue={query} placeholder="First or last name" />
                    </label>
                    <button className="rq-btn" type="submit">Search</button>
                  </form>
                  {query.trim() && (hits.length === 0 ? <span className="empty">{`Nobody matches “${query}”.`}</span> : (
                    <ul className="roles__hits">{hits.map((p) => (
                      <li key={p.id} className="row">
                        <span className="grow">{p.name}<span className="small muted">{p.teams ? ` · ${p.teams}` : ""}</span></span>
                        <Link className="rq-btn rq-btn--sm" href={`${here}?pick=${p.id}#assign`}>Choose</Link>
                      </li>
                    ))}</ul>
                  ))}
                </>
              ) : (
                <form action={assignRoleAction} className="rq-stack">
                  <input type="hidden" name="roleId" value={role.id} /><input type="hidden" name="personId" value={picked.id} />
                  <div className="row"><strong className="grow">{picked.name}</strong><Link className="small" href={`${here}#assign`}>Someone else</Link></div>
                  <div className="grid grid--2">
                    <label className="rq-field">
                      <span className="rq-field__label">For</span>
                      <select className="rq-input" name="groupId" defaultValue="club">
                        <option value="club">The whole club</option>
                        {kinds.map((k) => (
                          <optgroup key={k} label={KIND[k] ?? k}>{groups.filter((g) => g.kind === k).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</optgroup>
                        ))}
                      </select>
                      <span className="rq-field__hint">A division covers the teams under it.</span>
                    </label>
                    <label className="rq-field">
                      <span className="rq-field__label">Starting</span>
                      <input className="rq-input" type="date" name="startsOn" />
                      <span className="rq-field__hint">Leave blank for today.</span>
                    </label>
                  </div>
                  <div className="row"><button className="rq-btn rq-btn--primary" type="submit">Give {picked.name.split(" ")[0]} this role</button></div>
                </form>
              )}
            </div>
          </section>
        )}

        <section className="section" aria-labelledby="changes">
          <div className="section__head"><h2 id="changes" className="section__title">Recent changes</h2>{seeLog && <Link className="small" href="/club/changes">Whole change log</Link>}</div>
          {changes.length === 0 ? <div className="rq-card"><span className="empty">No changes since the demo was loaded.</span></div> : (
            <ul className="rq-card roles__log">{changes.map((c) => <li key={c.id}><strong>{c.actor}</strong> {c.text}. <span className="small muted">{c.at}</span></li>)}</ul>
          )}
        </section>
      </main>
    </>
  );
}
