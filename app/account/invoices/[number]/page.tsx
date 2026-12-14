import Link from "next/link";
import { notFound } from "next/navigation";
import { invoiceFor } from "@/lib/billing-data";
import { monthDay } from "@/lib/cal";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../../AppBar";
import { PageHead, usd } from "../../../ui";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { issued: "Open", partially_paid: "Part paid", paid: "Paid" };

export default async function InvoicePage({ params }: { params: Promise<{ number: string }> }) {
  const me = await requirePerson();
  const { number } = await params;
  const v = await invoiceFor(me.id, decodeURIComponent(number));
  if (!v) notFound();
  const { invoice: i } = v;
  const left = Math.max(0, i.totalCents - i.paidCents);

  return (
    <>
      <AppBar who={me} current="account" />
      <main className="page">
        <PageHead eyebrow={`${v.club} · Invoice`} title={`Invoice ${i.number}`}
          sub={`${v.account}. Charges from ${monthDay(i.periodStart)} to ${monthDay(i.periodEnd)}.`}>
          <Link className="rq-btn" href="/account">Back to Account</Link>
        </PageHead>
        <div className="grid grid--5">
          {([["Issued", monthDay(i.issuedOn)], ["Due", monthDay(i.dueOn)], ["Total", usd(i.totalCents)], ["Paid", usd(i.paidCents)], ["Left to pay", usd(left)]] as const).map(([k, val]) => (
            <div key={k} className="rq-card"><span className="rq-label">{k}</span><span className="stat rq-reading">{val}</span></div>
          ))}
        </div>
        <section className="section" aria-labelledby="lines">
          <div className="section__head">
            <h2 id="lines" className="section__title">Charges</h2>
            <span className="rq-badge">{STATUS[i.status] ?? i.status}</span>
            {v.demo && <span className="rq-badge">Demo</span>}
          </div>
          <div className="rq-table-wrap">
            <table className="rq-table" aria-labelledby="lines">
              <thead><tr><th>Date</th><th>What</th><th>For</th><th className="rq-num">Amount</th></tr></thead>
              <tbody>
                {v.lines.map((l, n) => (
                  <tr key={n}><td className="rq-reading">{monthDay(l.day)}</td><td>{l.description}</td><td>{l.person ?? "—"}</td><td className="rq-num rq-reading">{usd(l.cents)}</td></tr>
                ))}
                <tr><td colSpan={3}><strong>Total</strong></td><td className="rq-num rq-reading"><strong>{usd(i.totalCents)}</strong></td></tr>
              </tbody>
            </table>
          </div>
          <p className="small muted">In the real system this invoice would also be emailed.</p>
        </section>
      </main>
    </>
  );
}
