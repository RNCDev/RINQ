import Link from "next/link";
import { notFound } from "next/navigation";
import { clock, nowLocal, relativeDay, timeSpan } from "@/lib/cal";
import { clubOrgId, publicSkates } from "@/lib/public-skating";
import { can } from "@/lib/rbac";
import { requirePerson } from "@/lib/session";
import { byCode, deskSessions, memberLookup, money, sessionOrders, type TicketView } from "@/lib/tickets";
import { AppBar } from "../AppBar";
import { SubTabs } from "../SubTabs";
import { Insight, PageHead } from "../ui";
import { checkInAction, memberAction, voidAction, walkInAction } from "./actions";

export const dynamic = "force-dynamic";

type Tone = "ok" | "info" | "warn" | "bad";
const RESULTS: Record<string, [Tone, string]> = {
  ok: ["ok", "Checked in"],
  sold: ["ok", "Sold and checked in"],
  member: ["ok", "Member checked in"],
  voided: ["info", "Ticket voided: its places are free again"],
  already: ["warn", "Already checked in"],
  void: ["bad", "This ticket was voided"],
  othersession: ["bad", "This ticket is for another session"],
  unknown: ["bad", "We can't find that code"],
  soldout: ["bad", "Not enough places left for that many"],
  closed: ["bad", "This session has ended"],
  invalid: ["bad", "Check the numbers: 1 to 20 people, and no more rentals than people"],
  notmember: ["bad", "Not checked in: they aren't a member, or already have a ticket for this session"],
  cantvoid: ["bad", "Only a ticket nobody has used can be voided"],
  notfound: ["bad", "That session isn't selling tickets"],
  notallowed: ["bad", "You can't sell tickets"],
};

const covers = (t: TicketView) => t.lines.map((l) => (l.kind === "member" ? `member ${l.name ?? ""}` : `${l.quantity} ${l.kind === "under4" ? "under 4" : l.kind === "rental" ? (l.quantity === 1 ? "rental" : "rentals") : l.quantity === 1 ? "skater" : "skaters"}`)).join(", ");
const at = (d: Date | null) => (d ? new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) : "");

export default async function Desk({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requirePerson();
  if (!(await can(me.id, "tickets.sell"))) notFound();
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const { today, minute } = nowLocal();

  // Today's sessions, or the next day with public skating, so the desk always has something to work on.
  let day = today;
  let sessions = (await deskSessions(me.id, today)) ?? [];
  if (!sessions.length) {
    const org = await clubOrgId();
    const next = org ? (await publicSkates(org, today, 14)).find((s) => s.status !== "cancelled" && !s.ended) : null;
    if (next) { day = next.day; sessions = (await deskSessions(me.id, day)) ?? []; }
  }
  const chosen = sessions.find((s) => s.id === one("s")) ?? sessions.find((s) => !s.ended && (day > today || s.endMin > minute)) ?? sessions.at(-1);
  const r = Object.hasOwn(RESULTS, one("r")) ? RESULTS[one("r")] : null;
  const t = one("t") ? await byCode(one("t")) : null;
  const search = one("q").trim().slice(0, 60);
  const [found, orders] = chosen ? await Promise.all([search.length >= 2 ? memberLookup(me.id, chosen.id, search) : [], sessionOrders(me.id, chosen.id)]) : [[], []];

  return (
    <>
      <AppBar who={me} current="desk" />
      <main className="page">
        <PageHead eyebrow="Front desk" title={chosen ? chosen.title : "Front desk"}
          sub={chosen ? `${relativeDay(day, today)} · ${timeSpan(chosen.startMin, chosen.endMin)}. Scan or type a ticket code, sell walk-ins, check members in.` : "No public skating in the next two weeks."}>
          {sessions.length > 1 && sessions.map((s) => (
            <Link key={s.id} className={`rq-btn rq-btn--sm${s.id === chosen?.id ? " rq-btn--primary" : ""}`} href={`/desk?s=${s.id}`}>{clock(s.startMin)}</Link>
          ))}
        </PageHead>
        {chosen && (
          <>
            <div className="deskstats">
              <div className="rq-card"><span className="rq-label">Sold</span><strong>{chosen.sold}</strong></div>
              <div className="rq-card"><span className="rq-label">Checked in</span><strong>{chosen.checkedIn}</strong></div>
              <div className="rq-card"><span className="rq-label">Capacity</span><strong>{chosen.capacity}</strong></div>
              <div className="rq-card"><span className="rq-label">Places left</span><strong>{chosen.left}</strong></div>
            </div>

            {r && (
              <div className="insights" role="status">
                <Insight tone={r[0]} icon={r[0] === "ok" ? "spark" : "shield"} eyebrow="Ticket" title={r[1]}
                  text={t ? `${t.code} · ${covers(t)} · ${money(t.totalCents)} · for ${t.buyerFirstName}${one("r") === "already" && t.checkedInAt ? ` · at ${at(t.checkedInAt)}` : ""}${one("r") === "othersession" ? ` · ${t.title}, ${relativeDay(t.day, today)} ${clock(t.startMin)}` : ""}` : undefined} />
              </div>
            )}

            <SubTabs label="Front desk" tabs={[
              { id: "checkin", label: "Check in" },
              { id: "walkin", label: "Walk-in" },
              { id: "tickets", label: "Tickets", count: chosen.sold },
            ]}>
              <div className="split">
                <div className="rq-stack">
                  <h2 className="section__title">Ticket code</h2>
                  <form action={checkInAction} className="rq-card rq-stack">
                  <input type="hidden" name="session" value={chosen.id} />
                  <label className="rq-field"><span className="rq-field__label">Scan or type the code, then press Enter</span>
                    <input className="rq-input deskcode" name="code" autoFocus autoComplete="off" spellCheck={false} maxLength={20} placeholder="ABCDE 12345" /></label>
                  <button className="rq-btn rq-btn--primary" type="submit">Check in</button>
                </form>
                </div>
                <div className="rq-stack">
                  <h2 className="section__title">Find a member</h2>
                  <form method="get" className="rq-card rq-stack">
                  <input type="hidden" name="s" value={chosen.id} />
                  <label className="rq-field"><span className="rq-field__label">Name</span><input className="rq-input" name="q" defaultValue={search} minLength={2} maxLength={60} /></label>
                  <button className="rq-btn" type="submit">Search</button>
                </form>
                {search.length >= 2 && <div className="rq-card rq-stack">
                  {search.length >= 2 && found.length === 0 && <span className="empty">Nobody by that name.</span>}
                  {found.map((p) => (
                    <div key={p.id} className="rq-kv">
                      <span>{p.name}</span>
                      {p.checkedIn ? <span className="rq-badge rq-badge--info">Has a ticket</span>
                        : !p.member ? <span className="small muted">Not a member: sell a walk-in</span>
                        : (
                          <form action={memberAction}>
                            <input type="hidden" name="session" value={chosen.id} />
                            <input type="hidden" name="person" value={p.id} />
                            <button className="rq-btn rq-btn--sm rq-btn--primary" type="submit">Check in</button>
                          </form>
                        )}
                    </div>
                  ))}
                </div>}
                </div>
              </div>
              <div className="fp-tabcard">
                <form action={walkInAction} className="rq-card rq-stack">
                  <input type="hidden" name="session" value={chosen.id} />
                  <div className="fields">
                    <label className="rq-field"><span className="rq-field__label">Skaters</span><input className="rq-input" type="number" name="adults" min={0} max={20} defaultValue={1} /></label>
                    <label className="rq-field"><span className="rq-field__label">Under 4 (free)</span><input className="rq-input" type="number" name="under4" min={0} max={20} defaultValue={0} /></label>
                    <label className="rq-field"><span className="rq-field__label">Rentals</span><input className="rq-input" type="number" name="rentals" min={0} max={20} defaultValue={0} /></label>
                    <label className="rq-field"><span className="rq-field__label">Name (optional)</span><input className="rq-input" name="name" maxLength={80} /></label>
                  </div>
                  <button className="rq-btn" type="submit">Sell and check in</button>
                </form>
              </div>
              <div>
                <div className="tabhead"><span className="small muted">{`${chosen.checkedIn} of ${chosen.sold} checked in · ${chosen.left} places left`}</span></div>
                {!orders?.length ? <div className="rq-card"><span className="empty">No tickets sold yet.</span></div> : (
                <div className="rq-table-wrap">
                  <table className="rq-table">
                    <thead><tr><th>Code</th><th>Name</th><th>Where</th><th className="rq-num">People</th><th className="rq-num">Total</th><th>State</th><th /></tr></thead>
                    <tbody>{orders.map((o) => (
                      <tr key={o.code}>
                        <td className="rq-reading">{o.code}</td>
                        <td>{o.buyer}{o.demo && <span className="rq-badge" style={{ marginLeft: 8 }}>demo</span>}</td>
                        <td>{o.channel === "door" ? "Door" : "Online"}</td>
                        <td className="rq-num">{o.heads}</td>
                        <td className="rq-num">{money(o.totalCents)}</td>
                        <td>{o.status === "checked_in" ? "Checked in" : o.status === "void" ? "Void" : "Not yet"}</td>
                        <td>{o.status === "valid" && (
                          <form action={voidAction}>
                            <input type="hidden" name="session" value={chosen.id} />
                            <input type="hidden" name="code" value={o.code} />
                            <button className="rq-btn rq-btn--sm" type="submit">Void</button>
                          </form>
                        )}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              </div>
            </SubTabs>
          </>
        )}
      </main>
    </>
  );
}
