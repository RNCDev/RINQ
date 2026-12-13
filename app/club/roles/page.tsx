import Link from "next/link";
import { organizationName } from "@/lib/queries";
import { permissionLabel } from "@/lib/permissions";
import { roleList } from "@/lib/roles-admin";
import { can } from "@/lib/rbac";
import { AppBar } from "../../AppBar";
import { PageHead } from "../../ui";
import { ERRORS, requireRoleAdmin } from "./guard";

export const dynamic = "force-dynamic";

const SAVED: Record<string, string> = { retired: "Role retired. People who held it keep the record, but it grants nothing now." };
const title = (c: string | null) => (c ? c[0].toUpperCase() + c.slice(1) : "Other");

export default async function RolesPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const me = await requireRoleAdmin();
  const { saved, error } = await searchParams;
  const [org, roles, seeLog] = await Promise.all([organizationName(me.organizationId), roleList(me.organizationId), can(me.id, "audit.view")]);
  const live = roles.filter((r) => !r.retired);
  const groups = [...new Set(live.map((r) => r.category))];

  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow={<><Link href="/club">{org} · Club</Link> › Roles</>} title="Roles"
          sub="A role is a set of permissions. Give it to someone for the whole club, or for one team or division (it covers the teams under a division).">
          {seeLog && <Link className="rq-btn" href="/club/changes">Change log</Link>}
          <Link className="rq-btn rq-btn--primary" href="/club/roles/new">New role</Link>
        </PageHead>
        {saved && SAVED[saved] && <p className="small" role="status">{SAVED[saved]}</p>}
        {error && <p className="formerror" role="alert">{ERRORS[error] ?? "That didn't work."}</p>}

        {groups.map((g) => (
          <section key={g ?? "other"} className="section" aria-label={title(g)}>
            <div className="section__head"><h2 className="section__title">{title(g)}</h2></div>
            <div className="rq-table-wrap">
              <table className="rq-table">
                <thead><tr><th>Role</th><th className="rq-num">People</th><th>May</th></tr></thead>
                <tbody>{live.filter((r) => r.category === g).map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/club/roles/${r.id}`}>{r.name}</Link>{r.isSystem && <span className="rq-badge rq-badge--info roles__lock">Built in</span>}</td>
                    <td className="rq-num">{r.people}</td>
                    <td className="small">{r.permissions.length ? r.permissions.map(permissionLabel).join(" · ") : <span className="muted">Nothing beyond what every member sees</span>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        ))}

        {roles.some((r) => r.retired) && (
          <section className="section" aria-label="Retired">
            <div className="section__head"><h2 className="section__title">Retired</h2></div>
            <div className="rq-table-wrap">
              <table className="rq-table">
                <tbody>{roles.filter((r) => r.retired).map((r) => (
                  <tr key={r.id} className="is-past"><td><Link href={`/club/roles/${r.id}`}>{r.name}</Link></td><td className="small">Grants nothing</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
