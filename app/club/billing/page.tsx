import Link from "next/link";
import { notFound } from "next/navigation";
import { aging } from "@/lib/billing-data";
import { monthDay } from "@/lib/cal";
import { organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { PageHead, usd } from "../../ui";

export const dynamic = "force-dynamic";

const STANDING: Record<string, { text: string; badge: string }> = {
  good: { text: "Good standing", badge: "rq-badge--ok" }, reminded: { text: "Reminder sent", badge: "rq-badge--warn" },
  charging_blocked: { text: "Charging paused", badge: "rq-badge--bad" }, closed: { text: "Closed", badge: "" },
};
const BUCKETS = [["current", "Current"], ["d1_30", "1–30"], ["d31_60", "31–60"], ["d61_90", "61–90"], ["d90", "90+"]] as const;

export default async function Billing() {
  const me = await requirePerson();
  const v = await aging(me.id);
  if (!v) notFound();
  const org = await organizationName(me.organizationId);
  const sum = (k: (typeof BUCKETS)[number][0] | "balanceCents") => v.rows.reduce((s, r) => s + r[k], 0);

  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow={`${org} · Club · Billing`} title="House accounts"
          sub="What each account owes and how late it is. Invoices go out on the 1st and are due on the 15th; a charge unpaid after half a season pauses charging.">
          <Link className="rq-btn" href="/club">Back to Club</Link>
        </PageHead>
        <section className="section" aria-labelledby="aging">
          <div className="section__head"><h2 id="aging" className="section__title">Aging</h2></div>
          <p className="small muted">Days past the invoice&apos;s due date. Current: not invoiced yet or not yet due.</p>
          {v.rows.length === 0 ? <div className="rq-card"><span className="empty">No house accounts yet.</span></div> : (
            <div className="rq-table-wrap">
              <table className="rq-table" aria-labelledby="aging">
                <thead><tr><th>Account</th><th>Standing</th><th>Last reminder</th>{BUCKETS.map(([k, l]) => <th key={k} className="rq-num">{l}</th>)}<th className="rq-num">Balance</th></tr></thead>
                <tbody>
                  {v.rows.map((r) => (
                    <tr key={r.account}>
                      <td>{r.account}{r.household && r.household !== r.account && <div className="small muted">{r.household}</div>}</td>
                      <td><span className={`rq-badge ${STANDING[r.standing]?.badge ?? ""}`}>{STANDING[r.standing]?.text ?? r.standing}</span></td>
                      <td className="rq-reading">{r.lastReminder ? monthDay(r.lastReminder) : "—"}</td>
                      {BUCKETS.map(([k]) => <td key={k} className="rq-num rq-reading">{r[k] ? usd(r[k]) : "—"}</td>)}
                      <td className="rq-num rq-reading">{usd(r.balanceCents)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={3}><strong>Total</strong></td>
                    {BUCKETS.map(([k]) => <td key={k} className="rq-num rq-reading"><strong>{usd(sum(k))}</strong></td>)}
                    <td className="rq-num rq-reading"><strong>{usd(sum("balanceCents"))}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
