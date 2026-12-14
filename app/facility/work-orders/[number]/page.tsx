import Link from "next/link";
import { notFound } from "next/navigation";
import { facilityCatchUpFor, workOrder } from "@/lib/facility-data";
import { organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../../AppBar";
import { Insight, PageHead, usd } from "../../../ui";
import { closeAction, workOrderAction } from "../../actions";
import { day, PRIORITY, WO_STATUS, WO_STATUS_BADGE } from "../../labels";

export const dynamic = "force-dynamic";

/** Now in the club's zone, as a datetime-local value. */
const localNow = (tz: string, plusHours = 0) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(Date.now() + plusHours * 3600_000)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

export default async function WorkOrderPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ saved?: string; closed?: string; error?: string }> }) {
  const me = await requirePerson();
  const [{ number }, q] = await Promise.all([params, searchParams]);
  if (!/^\d{1,9}$/.test(number)) notFound();
  await facilityCatchUpFor(me.id);
  const w = await workOrder(me.id, Number(number));
  if (!w) notFound();
  const org = await organizationName(me.organizationId);
  const [c, r, m] = (q.closed ?? "").split(".").map((n) => Number(n) || 0);
  const done = w.status === "done" || w.status === "cancelled";

  return (
    <>
      <AppBar who={me} current={w.canManage ? "facility" : "account"} />
      <main className="page">
        <PageHead eyebrow={`${org} · Facility · Work order #${w.number}`} title={w.title}
          sub={`${w.space}${w.equipment ? ` · ${w.equipment}` : ""} · reported ${day(w.createdAt)}${w.reporter ? ` by ${w.reporter}` : ""}`}>
          <Link className="rq-btn" href={w.canManage ? "/facility/work-orders" : "/account"}>{w.canManage ? "All work orders" : "Back to Account"}</Link>
        </PageHead>

        {(q.saved || q.closed || q.error) && (
          <div className="insights">
            {q.error ? <Insight tone="warn" icon="alert" eyebrow="Work order" title="That didn't go through" text="Check the details and try again." />
              : q.closed ? <Insight tone="ok" icon="spark" eyebrow="Closure" title={`${w.space} closed`} text={`${c} session${c === 1 ? "" : "s"} cancelled, ${r} ticket${r === 1 ? "" : "s"} refunded, ${m} ${m === 1 ? "person" : "people"} messaged.`} />
              : <Insight tone="ok" icon="spark" eyebrow="Work order" title="Saved" />}
          </div>
        )}

        <div className="split">
          <section className="section" aria-labelledby="wo-history">
            <div className="row">
              <span className={`rq-badge ${WO_STATUS_BADGE[w.status] ?? ""}`}>{WO_STATUS[w.status] ?? w.status}</span>
              {w.priority === "urgent" && <span className="rq-badge rq-badge--bad">Urgent</span>}
              <span className="small muted">{w.assignee ? `With ${w.assignee}` : "Not assigned yet"}{w.costCents !== null ? ` · ${usd(w.costCents)}` : ""}</span>
            </div>
            {w.description && <div className="rq-card"><span className="rq-label">Details</span><p className="fp-pre">{w.description}</p></div>}
            {w.closures.length > 0 && (
              <div className="rq-card">
                <span className="rq-label">Closures for this work</span>
                {w.closures.map((x) => <div key={x.id} className="row"><span className="grow">{x.when}: {x.reason}</span>{x.open && <span className="rq-badge rq-badge--bad">Open</span>}</div>)}
              </div>
            )}
            <div className="section__head"><h2 id="wo-history" className="section__title">Notes</h2></div>
            {w.notes.length === 0 ? <div className="rq-card"><span className="empty">No notes yet.</span></div> : (
              <div className="rq-card">
                {w.notes.map((n, i) => (
                  <div key={i} className="rq-stack fp-note">
                    <span className="small muted">{n.by ?? "RINQ"} · {new Date(n.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: w.tz })}</span>
                    <span className="fp-pre">{n.body}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {w.canManage && (
            <aside className="section" style={{ gap: "var(--space-4)" }} aria-label="Update">
              <form action={workOrderAction} className="rq-card rq-stack">
                <span className="rq-label">Update</span>
                <input type="hidden" name="number" value={w.number} />
                <label className="rq-field"><span className="rq-field__label">Status</span>
                  <select className="rq-input" name="status" defaultValue={w.status}>{Object.entries(WO_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label className="rq-field"><span className="rq-field__label">Priority</span>
                  <select className="rq-input" name="priority" defaultValue={w.priority}>{Object.entries(PRIORITY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label className="rq-field"><span className="rq-field__label">Company doing the work</span><input className="rq-input" name="company" maxLength={120} defaultValue={w.assignee ?? ""} /></label>
                <label className="rq-field"><span className="rq-field__label">Cost ($)</span><input className="rq-input" name="cost" type="number" min={0} step="0.01" defaultValue={w.costCents === null ? "" : (w.costCents / 100).toFixed(2)} /></label>
                <label className="rq-field"><span className="rq-field__label">Note</span><textarea className="rq-input" name="note" rows={3} maxLength={2000} /></label>
                <button className="rq-btn rq-btn--primary" type="submit">Save</button>
              </form>
              {!done && (
                <form action={closeAction} className="rq-card rq-stack">
                  <span className="rq-label">{`Close ${w.space} for this work`}</span>
                  <input type="hidden" name="space" value={w.spaceId} />
                  <input type="hidden" name="workOrder" value={w.number} /><input type="hidden" name="return" value={`/facility/work-orders/${w.number}`} />
                  <label className="rq-field"><span className="rq-field__label">From</span><input className="rq-input" type="datetime-local" name="starts" required defaultValue={localNow(w.tz)} /></label>
                  <label className="rq-field"><span className="rq-field__label">Until</span><input className="rq-input" type="datetime-local" name="ends" defaultValue={localNow(w.tz, 4)} /></label>
                  <label className="row small"><input type="checkbox" name="open" value="1" /> Until further notice</label>
                  <label className="rq-field"><span className="rq-field__label">Reason (families see this)</span><input className="rq-input" name="reason" required maxLength={200} /></label>
                  <span className="small muted">Sessions are cancelled, ticket holders refunded, and everyone affected gets one message.</span>
                  <button className="rq-btn" type="submit">Close it</button>
                </form>
              )}
            </aside>
          )}
        </div>
      </main>
    </>
  );
}
