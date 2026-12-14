import Link from "next/link";
import { notFound } from "next/navigation";
import { facilityCatchUpFor, workOrders } from "@/lib/facility-data";
import { organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { PageHead, usd } from "../../ui";
import { day, PRIORITY, WO_STATUS, WO_STATUS_BADGE } from "../labels";

export const dynamic = "force-dynamic";

export default async function WorkOrders() {
  const me = await requirePerson();
  await facilityCatchUpFor(me.id);
  const rows = await workOrders(me.id);
  if (!rows) notFound();
  const org = await organizationName(me.organizationId);
  const open = rows.filter((r) => r.status !== "done" && r.status !== "cancelled");

  return (
    <>
      <AppBar who={me} current="facility" />
      <main className="page">
        <PageHead eyebrow={`${org} · Facility · Work orders`} title="Work orders"
          sub={`${open.length} open. Anyone at the club can report a problem; maintenance plans open their own when service comes due.`}>
          <Link className="rq-btn" href="/facility">Back to the building</Link>
        </PageHead>
        {rows.length === 0 ? <div className="rq-card"><span className="empty">No work orders yet.</span></div> : (
          <div className="rq-table-wrap">
            <table className="rq-table">
              <thead><tr><th>#</th><th>What</th><th>Where</th><th>Priority</th><th>Status</th><th>Who&apos;s on it</th><th>Reported</th><th className="rq-num">Cost</th></tr></thead>
              <tbody>{rows.map((w) => (
                <tr key={w.number}>
                  <td className="rq-reading"><Link href={`/facility/work-orders/${w.number}`}>{`#${w.number}`}</Link></td>
                  <td><Link href={`/facility/work-orders/${w.number}`}>{w.title}</Link>{w.equipment && <div className="small muted">{w.equipment}</div>}</td>
                  <td><Link href={`/facility?room=${w.spaceId}`}>{w.space}</Link></td>
                  <td>{w.priority === "urgent" ? <span className="rq-badge rq-badge--bad">Urgent</span> : PRIORITY[w.priority] ?? w.priority}</td>
                  <td><span className={`rq-badge ${WO_STATUS_BADGE[w.status] ?? ""}`}>{WO_STATUS[w.status] ?? w.status}</span></td>
                  <td>{w.assignee ?? "—"}</td>
                  <td className="rq-reading">{day(w.createdAt)}{w.reporter && <div className="small muted">{w.reporter}</div>}</td>
                  <td className="rq-num rq-reading">{w.costCents === null ? "—" : usd(w.costCents)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}
