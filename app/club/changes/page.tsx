import Link from "next/link";
import { redirect } from "next/navigation";
import { organizationName } from "@/lib/queries";
import { changeLog } from "@/lib/roles-admin";
import { can } from "@/lib/rbac";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { PageHead } from "../../ui";

export const dynamic = "force-dynamic";

export default async function ChangesPage() {
  const me = await requirePerson();
  if (!(await can(me.id, "audit.view"))) redirect("/home");
  const [org, changes] = await Promise.all([organizationName(me.organizationId), changeLog(me.organizationId, 200)]);
  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow={<><Link href="/club">{org} · Club</Link> › Change log</>} title="Change log"
          sub="Every change to roles and who holds them, every published form, and every look at medical details: who and when, newest first." />
        {changes.length === 0 ? <div className="rq-card"><span className="empty">No changes yet.</span></div> : (
          <div className="rq-table-wrap">
            <table className="rq-table">
              <thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
              <tbody>{changes.map((c) => <tr key={c.id}><td className="small">{c.at}</td><td>{c.actor}</td><td>{c.text}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}
