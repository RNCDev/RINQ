import Link from "next/link";
import { accountBilling, catchUpFor } from "@/lib/billing-data";
import { monthDay } from "@/lib/cal";
import { accountDetail } from "@/lib/commerce";
import { myReports } from "@/lib/facility-data";
import { myForms } from "@/lib/forms";
import { STATUS } from "./forms/labels";
import { organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { Avatar, Insight, PageHead, usd } from "../ui";
import { payBalance } from "./actions";

export const dynamic = "force-dynamic";

const standingBadge: Record<string, string> = { good: "rq-badge--ok", reminded: "rq-badge--warn", charging_blocked: "rq-badge--bad", closed: "" };
const standingText: Record<string, string> = { good: "Good standing", reminded: "Reminder sent", charging_blocked: "Charging paused", closed: "Closed" };
const INVOICE: Record<string, { text: string; badge: string }> = {
  issued: { text: "Open", badge: "" }, partially_paid: { text: "Part paid", badge: "rq-badge--warn" }, paid: { text: "Paid", badge: "rq-badge--ok" },
};
const when = (d: Date) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const me = await requirePerson();
  const { paid } = await searchParams;
  await catchUpFor(me.id);
  const [org, { account, lines, members }, forms, billing, reports] = await Promise.all([organizationName(me.organizationId), accountDetail(me.id), myForms(me.id), accountBilling(me.id), myReports(me.id)]);
  const paidCents = Number(paid) || 0;

  return (
    <>
      <AppBar who={me} current="account" />
      <main className="page">
        <PageHead eyebrow={`${org} · Account`} title="House account"
          sub="Snack bar, pro shop, programs and memberships, all on one monthly bill for your household. Demo history: these charges are made up." />

        {paidCents > 0 && (
          <div className="insights">
            <Insight tone="ok" icon="spark" eyebrow="Payment recorded" title={`Thanks: ${usd(paidCents)} paid`} text="Demo only: no card was charged." />
          </div>
        )}

        {!account ? (
          <div className="split">
            <div className="rq-card"><span className="empty">No house account yet. The front desk sets one up when your household joins.</span></div>
            <aside className="section"><FormsCard forms={forms} /><ReportsCard reports={reports} /></aside>
          </div>
        ) : (
          <div className="split">
            <section className="section" aria-labelledby="activity">
              <div className="section__head"><h2 id="activity" className="section__title">Recent activity</h2></div>
              {lines.length === 0 ? <div className="rq-card"><span className="empty">Nothing on the account yet.</span></div> : (
                <div className="rq-table-wrap">
                  <table className="rq-table">
                    <thead><tr><th>Date</th><th>What</th><th>For</th><th className="rq-num">Amount</th></tr></thead>
                    <tbody>{lines.map((l, i) => (
                      <tr key={i}>
                        <td className="rq-reading">{when(l.at)}</td>
                        <td>{l.description}</td>
                        <td>{l.person ?? "—"}</td>
                        <td className={`rq-num rq-reading${l.kind === "payment" ? " amount--credit" : ""}`}>{usd(l.amountCents)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              <div className="section__head"><h2 id="invoices" className="section__title">Invoices</h2></div>
              {!billing || billing.invoices.length === 0 ? (
                <div className="rq-card"><span className="empty">No invoices yet. Charges are billed on the 1st of the month after they happen, due by the 15th.</span></div>
              ) : (
                <div className="rq-table-wrap">
                  <table className="rq-table" aria-labelledby="invoices">
                    <thead><tr><th>Invoice</th><th>For</th><th>Due</th><th className="rq-num">Total</th><th className="rq-num">Left to pay</th><th>Status</th></tr></thead>
                    <tbody>{billing.invoices.map((i) => (
                      <tr key={i.number}>
                        <td><Link href={`/account/invoices/${i.number}`}>{i.number}</Link>{i.demo && <> <span className="rq-badge">Demo</span></>}</td>
                        <td>{monthDay(i.periodStart)}–{monthDay(i.periodEnd)}</td>
                        <td className="rq-reading">{monthDay(i.dueOn)}</td>
                        <td className="rq-num rq-reading">{usd(i.totalCents)}</td>
                        <td className="rq-num rq-reading">{usd(Math.max(0, i.totalCents - i.paidCents))}</td>
                        <td><span className={`rq-badge ${INVOICE[i.status]?.badge ?? ""}`}>{INVOICE[i.status]?.text ?? i.status}</span></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </section>

            <aside className="section" style={{ gap: "var(--space-4)" }} aria-label="Balance and household">
              <form action={payBalance} className="rq-card">
                <span className="rq-label">Balance</span>
                <div className="row">
                  <span className="stat grow rq-reading">{usd(account.balanceCents)}</span>
                  <span className={`rq-badge ${standingBadge[account.standing] ?? ""}`}>{standingText[account.standing] ?? account.standing}</span>
                </div>
                {billing?.reason && <div className="small">{billing.reason}</div>}
                {billing?.lastReminder && <div className="small muted">{`Last reminder ${monthDay(billing.lastReminder)}`}</div>}
                <div className="small muted">{account.name}</div>
                {account.balanceCents > 0 ? (
                  <>
                    <button className="rq-btn rq-btn--primary" type="submit">{`Pay ${usd(account.balanceCents)} now`}</button>
                    <span className="small muted">Demo: no card is charged.</span>
                  </>
                ) : <span className="small muted">Nothing due. Thanks!</span>}
              </form>
              <FormsCard forms={forms} />
              <ReportsCard reports={reports} />
              <div className="rq-card">
                <span className="rq-label">Household</span>
                {members.map((m) => (
                  <div key={m.id} className="row">
                    <Avatar first={m.firstName} last={m.lastName} size="sm" />
                    <span className="grow">{m.firstName} {m.lastName}</span>
                    <span className="small muted">{m.relationship === "dependent" ? "Dependent" : "Adult"}</span>
                  </div>
                ))}
                <Link className="small" href="/register">Register someone for a program →</Link>
              </div>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}

function FormsCard({ forms }: { forms: Awaited<ReturnType<typeof myForms>> }) {
  return (
    <div className="rq-card">
      <span className="rq-label">{`Forms${forms.season ? ` · ${forms.season.name}` : ""}`}</span>
      {forms.people.map((p) => (
        <div key={p.id} className="row">
          <span className="grow">{p.name}</span>
          {p.asked ? <span className={`rq-badge ${STATUS[p.status].badge}`}>{STATUS[p.status].text}</span> : <span className="small muted">Not on a roster</span>}
        </div>
      ))}
      <Link className="small" href="/account/forms">Waivers and medical forms →</Link>
    </div>
  );
}

const REPORT_STATUS: Record<string, string> = { open: "Open", assigned: "Being fixed", waiting: "Waiting on parts", done: "Fixed", cancelled: "Closed" };

function ReportsCard({ reports }: { reports: Awaited<ReturnType<typeof myReports>> }) {
  if (reports.length === 0) return null;
  return (
    <div className="rq-card">
      <span className="rq-label">Your reports</span>
      {reports.slice(0, 5).map((r) => (
        <div key={r.number} className="row">
          <Link className="grow" href={`/facility/work-orders/${r.number}`}>{`#${r.number} ${r.title}`}</Link>
          <span className={`rq-badge${r.status === "done" ? " rq-badge--ok" : ""}`}>{REPORT_STATUS[r.status] ?? r.status}</span>
        </div>
      ))}
      <Link className="small" href="/facility/report">Report a problem →</Link>
    </div>
  );
}
