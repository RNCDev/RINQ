import Link from "next/link";
import { notFound } from "next/navigation";
import { addDays, monthDay, TZ } from "@/lib/cal";
import { accountingView, askedRange, clubToday, fileName, rangeLabel } from "@/lib/accounting-data";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { Insight, PageHead, usd } from "../../ui";
import { mappingAction } from "./actions";

export const dynamic = "force-dynamic";

const madeOn = (at: Date | string) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: TZ });
const madeAt = (at: Date | string) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const FILES = [
  ["journal", "Journal entries to import into QuickBooks (Settings › Import data › Journal entries). Accrual basis."],
  ["transactions", "One row per money event, marked Accrual, Cash or Both, for analysis on either basis."],
  ["customers", "The customer names the journal uses. Import these first so QuickBooks knows them."],
] as const;

export default async function Accounting({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requirePerson();
  const q = await searchParams;
  const today = await clubToday(me.id);
  const { range, changed } = askedRange(q.from, q.to, today);
  const yesterday = addDays(today, -1);
  const v = await accountingView(me.id, range);
  if (!v) notFound();
  const qs = `from=${range.from}&to=${range.to}`;
  const saved = typeof q.saved === "string" ? v.mapping.find((m) => m.key === q.saved) : undefined;
  const s = v.skipped;
  const latest = v.overlaps[0]; // newest first
  const left = [
    s.voidedCharges && `${plural(s.voidedCharges, "voided charge", "voided charges")}`,
    s.pendingCharges && `${plural(s.pendingCharges, "pending charge", "pending charges")}, not posted yet`,
    s.pendingPayments && `${plural(s.pendingPayments, "pending payment", "pending payments")}`,
    s.failedPayments && `${plural(s.failedPayments, "failed payment", "failed payments")}`,
    s.refundedPayments && `${plural(s.refundedPayments, "refunded payment", "refunded payments")}: RINQ keeps no refund date, so they can't be posted`,
    s.undatedPayments && `${plural(s.undatedPayments, "payment", "payments")} marked paid with no date received, so they can't be posted`,
    s.freeOrders && `${plural(s.freeOrders, "ticket order", "ticket orders")} with nothing to pay (in transactions.csv only)`,
  ].filter((x): x is string => Boolean(x));

  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow="Club · Accounting" title="Export to QuickBooks"
          sub="Pick the dates (up to yesterday: today isn't over yet), check the numbers, then download the files QuickBooks imports. Every download and every account change goes in the change log.">
          <Link className="rq-btn" href="/club">Back to Club</Link>
        </PageHead>

        <form className="row club__search" method="get">
          <label className="rq-field"><span className="rq-field__label">From</span><input className="rq-input" type="date" name="from" defaultValue={range.from} max={yesterday} /></label>
          <label className="rq-field"><span className="rq-field__label">To</span><input className="rq-input" type="date" name="to" defaultValue={range.to} max={yesterday} /></label>
          <button className="rq-btn rq-btn--primary" type="submit">Show</button>
        </form>

        <div className="insights">
          {changed === "capped" && <Insight tone="info" icon="spark" eyebrow="Dates" title={`Those dates run into today or later, so this shows ${rangeLabel(range)}.`}
            text="Today isn't over yet, so the journal can't include it." />}
          {changed === "invalid" && <Insight tone="warn" icon="shield" eyebrow="Dates" title={`Those dates didn't work, so this shows ${rangeLabel(range)}.`}
            text="Pick a start and end date, the end on or after the start and before today, at most a year apart." />}
          {v.demo && <Insight tone="info" icon="spark" eyebrow="Demo" title="The money shown is demo data."
            text="Demo rows say so in transactions.csv, and every demo entry in the journal starts DEMO-." />}
          {latest && (
            <Insight tone="warn" icon="shield" eyebrow="Already exported"
              title={`${rangeLabel(range)} overlaps an export ${latest.by} made on ${madeOn(latest.at)}.`}
              text={`That export covered ${rangeLabel(latest)}${v.overlaps.length > 1 ? `, and ${plural(v.overlaps.length - 1, "earlier journal export overlaps", "earlier journal exports overlap")} too` : ""}. Importing both into QuickBooks would post those entries twice.`} />
          )}
          {v.totals.unbalanced.length > 0 && <Insight tone="bad" icon="shield" eyebrow="Journal" title="Some entries don't balance"
            text={`Don't import this journal. Entries: ${v.totals.unbalanced.join(", ")}.`} />}
          {saved && <Insight tone="ok" icon="spark" eyebrow="Accounts" title={`Saved: ${saved.label} goes to “${saved.account}”`} />}
          {q.error && <Insight tone="bad" icon="shield" eyebrow="Accounts" title="Not saved" text="Account names need 1–100 characters, no colons, and can't start with =, +, - or @." />}
        </div>

        <section className="section" aria-labelledby="files">
          <div className="section__head"><h2 id="files" className="section__title">Download {rangeLabel(range)}</h2></div>
          {v.demo && <p className="small"><strong>This journal holds demo entries. Don&apos;t import it into the club&apos;s real QuickBooks company file.</strong></p>}
          <div className="rq-card rq-stack">
            {FILES.map(([key, text]) => {
              const name = fileName(key, v.demo, range);
              return (
                <div key={key}>
                  {/* A plain link: a download is logged, so nothing may prefetch it. */}
                  <a className="rq-btn" href={`/club/accounting/${key}.csv?${qs}`} download={name}>{name}</a>
                  <span className="small" style={{ marginLeft: 8 }}>{text}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="section" aria-labelledby="summary">
          <div className="section__head"><h2 id="summary" className="section__title">Summary</h2></div>
          <div className="grid grid--3">
            <div className="rq-card"><span className="rq-label">Debits</span><span className="stat">{usd(v.totals.debit)}</span></div>
            <div className="rq-card"><span className="rq-label">Credits</span><span className="stat">{usd(v.totals.credit)}</span></div>
            <div className="rq-card"><span className="rq-label">Journal</span><span className="stat">{v.totals.unbalanced.length ? "Not balanced" : "Balanced"}</span></div>
          </div>
        </section>

        <section className="section" aria-labelledby="revenue">
          <div className="section__head"><h2 id="revenue" className="section__title">Revenue by category</h2></div>
          {v.byCategory.length === 0 ? <div className="rq-card"><span className="empty">No money moved in these dates.</span></div> : (
            <div className="rq-table-wrap">
              <table className="rq-table">
                <thead><tr><th>Category</th><th>QuickBooks account</th><th className="rq-num">Accrual (GAAP)</th><th className="rq-num">Cash</th></tr></thead>
                <tbody>{v.byCategory.map((c) => (
                  <tr key={c.label}><td>{c.label}</td><td>{c.account}</td><td className="rq-num">{usd(c.accrual)}</td><td className="rq-num">{usd(c.cash)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <p className="small">Accrual counts a charge when it&apos;s made and a ticket on its skate day. Cash counts money when it comes in; a house-account payment pays the oldest charges first. Unapplied is money paid beyond what was owed.</p>
        </section>

        <section className="section" aria-labelledby="left">
          <div className="section__head"><h2 id="left" className="section__title">Left out</h2></div>
          <div className="rq-card rq-stack">
            {left.length === 0 ? <span className="small">Nothing left out in these dates.</span> : <ul>{left.map((l) => <li key={l}>{l}</li>)}</ul>}
            {s.cancelledDeferred.length > 0 && (
              <div className="small">
                Tickets sold ahead for a session that was cancelled stay as unearned income until someone voids or refunds them:
                <ul>{s.cancelledDeferred.map((c) => <li key={c.code}>{c.code}, {monthDay(c.sessionDay)}, {usd(c.cents)}</li>)}</ul>
              </div>
            )}
            <span className="small">RINQ won&apos;t post corrections for records changed after they were exported.</span>
          </div>
        </section>

        <section className="section" aria-labelledby="mapping">
          <div className="section__head"><h2 id="mapping" className="section__title">QuickBooks accounts</h2></div>
          <div className="rq-card">
            <p className="small">The account each kind of money posts to. Names must match accounts in your QuickBooks chart of accounts exactly, and be top-level accounts (no colons).</p>
            {v.mapping.map((m) => (
              <form key={m.key} action={mappingAction} className="maprow">
                <input type="hidden" name="key" value={m.key} />
                <input type="hidden" name="from" value={range.from} />
                <input type="hidden" name="to" value={range.to} />
                <span className="small"><strong>{m.label}</strong>{m.changed && <span className="rq-badge rq-badge--info" style={{ marginLeft: 8 }}>Changed</span>}
                  {m.key === "undeposited" && <><br />Newer QuickBooks companies call this Payments to deposit.</>}</span>
                <input className="rq-input" name="account" defaultValue={m.account} aria-label={`QuickBooks account for ${m.label}`} required maxLength={100} />
                <button className="rq-btn rq-btn--sm" type="submit">Save</button>
              </form>
            ))}
          </div>
        </section>

        <section className="section" aria-labelledby="history">
          <div className="section__head"><h2 id="history" className="section__title">Earlier exports</h2></div>
          {v.exports.length === 0 ? <div className="rq-card"><span className="empty">No downloads yet.</span></div> : (
            <div className="rq-table-wrap">
              <table className="rq-table">
                <thead><tr><th>When</th><th>Who</th><th>File</th><th>Dates</th></tr></thead>
                <tbody>{v.exports.map((e, i) => (
                  <tr key={i}><td>{madeAt(e.at)}</td><td>{e.by}</td><td>{e.file}.csv{e.demo ? " (demo)" : ""}</td><td>{rangeLabel(e)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
