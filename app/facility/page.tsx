import Link from "next/link";
import { notFound } from "next/navigation";
import { facilityCatchUpFor, facilityView, workOrders, type Room, type RoomPanel } from "@/lib/facility-data";
import { organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { Insight, PageHead } from "../ui";
import { closeAction, endClosureAction, lockerAction, readingAction, reportAction } from "./actions";
import { FloorPlan } from "./FloorPlan";
import { WO_STATUS } from "./labels";
import { CloseConfirm } from "./CloseConfirm";
import { SubTabs } from "../SubTabs";
import { WorkOrderTable } from "./work-orders/Table";
import { RoomModalLinks } from "./RoomModalLinks";

export const dynamic = "force-dynamic";

const STATE: Record<string, { text: string; badge: string }> = {
  closed: { text: "Out of service", badge: "rq-badge--bad" }, work: { text: "Work order open", badge: "rq-badge--warn" },
  busy: { text: "In use", badge: "rq-badge--info" }, ok: { text: "Fine", badge: "rq-badge--ok" },
};

type Q = { view?: string; room?: string; reported?: string; closed?: string; reopened?: string; logged?: string; locker?: string; error?: string };

function flash(q: Q): { tone: "ok" | "warn"; title: string; text?: string } | null {
  if (q.reported) return { tone: "ok", title: `Work order #${q.reported} opened`, text: "Facilities staff will see it on the work orders list." };
  if (q.closed) {
    const [c, r, m] = q.closed.split(".").map((n) => Number(n) || 0);
    return { tone: "ok", title: "Closed", text: `${c} session${c === 1 ? "" : "s"} cancelled, ${r} ticket${r === 1 ? "" : "s"} refunded, ${m} ${m === 1 ? "person" : "people"} messaged. The office handles programs and contracts.` };
  }
  if (q.reopened) return { tone: "ok", title: "Reopened", text: "Nothing that was cancelled comes back on its own." };
  if (q.logged) return { tone: "ok", title: "Reading logged" };
  if (q.locker) return { tone: "ok", title: "Locker room set", text: "The team sees it on its calendar." };
  if (q.error === "locker-taken") return { tone: "warn", title: "That locker room is taken then", text: "Another team has it, or it's closed. Pick another." };
  if (q.error) return { tone: "warn", title: "That didn't go through", text: "Check the details and try again." };
  return null;
}

const shortAt = (d: Date, tz: string) => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz });
/** Now in the club's zone, as a datetime-local value. */
const localNow = (tz: string, plusHours = 0) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(Date.now() + plusHours * 3600_000)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

type View = "plan" | "rooms" | "work";
const FLOOR_NAME: Record<number, string> = { 1: "Ice level", 2: "Second floor" };
// Rooms that need someone first, then the rest by name.
const RANK: Record<Room["state"], number> = { closed: 0, work: 1, busy: 2, ok: 3 };

/**
 * The building in three tabs: the plan (both floors, full width; a room opens in a modal), the rooms (each one's
 * today, work orders, equipment, lockers, report and close), and, for staff, the work orders. The tab is in the URL
 * (?view=), so actions come back to it.
 */
export default async function FacilityPage({ searchParams }: { searchParams: Promise<Q> }) {
  const me = await requirePerson();
  const q = await searchParams;
  await facilityCatchUpFor(me.id);
  const v = await facilityView(me.id, q.room);
  if (!v) notFound();
  const view: View = q.view === "rooms" || (q.view === "work" && v.canManage) ? q.view : "plan";
  const [org, orders] = await Promise.all([organizationName(me.organizationId), view === "work" ? workOrders(me.id) : null]);
  const note = flash(q);
  const p = v.panel;
  const roomQ = p ? `&room=${p.room.id}` : "";
  const tabs: { id: View; label: string; href: string; count?: number }[] = [
    { id: "plan", label: "Plan", href: "/facility" },
    { id: "rooms", label: "Rooms", href: `/facility?view=rooms${roomQ}`, count: v.rooms.length },
    ...(v.canManage ? [{ id: "work" as const, label: "Work orders", href: "/facility?view=work", count: v.openWorkOrders }] : []),
  ];

  return (
    <>
      <AppBar who={me} current="facility" />
      <main className="page">
        <PageHead eyebrow={`${org} · Facility`} title="The building"
          sub="Pick a room on the plan to see what's on today and its work orders. Rooms has each room's equipment, lockers and reports.">
          <Link className="rq-btn" href="/facility/report">Report a problem</Link>
        </PageHead>

        {note && <div className="insights"><Insight tone={note.tone} icon={note.tone === "ok" ? "spark" : "alert"} eyebrow="Facility" title={note.title} text={note.text} /></div>}

        <nav className="rq-tabs subtabs__list fp-views" aria-label="Facility">
          {tabs.map((t) => (
            <Link key={t.id} className="rq-tab" href={t.href} aria-current={view === t.id ? "page" : undefined} scroll={false}>
              {t.label}
              {t.count ? <span className={`subtabs__count${t.id === "work" ? " subtabs__count--warn" : ""}`}>{t.count}</span> : null}
            </Link>
          ))}
        </nav>

        {view === "plan" && (
          <FloorPlan rooms={v.rooms} selected={p?.room.id ?? null} canEdit={v.canManage}
            detail={p ? <><RoomSummary p={p} canManage={v.canManage} /><RoomModalLinks id={p.room.id} canClose={v.canManage && !p.room.planned} /></> : null} />
        )}

        {view === "rooms" && (
          <div className="fp-rooms">
            <nav className="fp-rail" aria-label="Rooms">
              {[1, 2].map((n) => {
                const list = v.rooms.filter((r) => r.floor === n).sort((a, b) => (a.planned === b.planned ? 0 : a.planned ? 1 : -1) || RANK[a.state] - RANK[b.state] || a.name.localeCompare(b.name));
                return (
                  <div key={n}>
                    <div className="fp-rail__head"><span>{FLOOR_NAME[n]}</span><span className="muted">{list.length} rooms</span></div>
                    <ul className="fp-list">
                      {list.map((r) => (
                        <li key={r.id}>
                          <Link className={`fp-list__item${p?.room.id === r.id ? " is-sel" : ""}`} href={`/facility?view=rooms&room=${r.id}`} scroll={false}
                            aria-current={p?.room.id === r.id ? "true" : undefined}>
                            <i className={`fp-dot fp-dot--${r.planned ? "planned" : r.state}`} aria-hidden />
                            <span className="grow">{r.name}</span>
                            <span className="fp-list__state">{r.planned ? "Planned" : STATE[r.state].text}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </nav>
            <div className="fp-rooms__main">
              {p ? <>
                <div className="rq-card fp-rooms__summary"><RoomSummary p={p} canManage={v.canManage} /></div>
                <Panel p={p} canManage={v.canManage} tz={v.tz} />
              </> : <div className="rq-card"><span className="empty">Pick a room to see what&apos;s on today, its work orders and its equipment.</span></div>}
            </div>
          </div>
        )}

        {view === "work" && orders && <div className="section"><WorkOrderTable rows={orders} /></div>}
      </main>
    </>
  );
}

function Panel({ p, canManage, tz }: { p: RoomPanel; canManage: boolean; tz: string }) {
  const r = p.room;
  const lockers = canManage && p.lockerRows.length > 0 && p.lockerRooms.length > 0;
  return (
    <section className="section fp-more" id="room" aria-label={`${r.name}: equipment and actions`}>
      <SubTabs label={r.name} tabs={[
        { id: "equipment", label: "Equipment", count: p.equipment.length },
        ...(lockers ? [{ id: "lockers", label: "Locker rooms", count: p.lockerRows.length }] : []),
        { id: "report", label: "Report a problem" },
        ...(canManage && !r.planned ? [{ id: "close", label: "Close this room" }] : []),
      ]}>
      <div className="section">
        {p.equipment.length === 0 && (
          <div className="rq-card"><span className="empty">No equipment is tracked in this room.</span></div>
        )}
        {p.equipment.map((e) => (
          <div key={e.id} className="rq-card">
            <span className="rq-label">{e.name}</span>
            <div className="rq-table-wrap">
              <table className="rq-table">
                <thead><tr><th>Reading</th><th className="rq-num">Latest</th><th>Taken</th><th /></tr></thead>
                <tbody>{e.readings.map((x) => (
                  <tr key={x.key}>
                    <td>{x.label}</td>
                    <td className="rq-num rq-reading">{x.value === null ? "—" : `${x.value} ${x.unit}`}</td>
                    <td className="rq-reading small">{x.at ? shortAt(x.at, tz) : "—"}</td>
                    <td>{x.flagged && <span className="rq-badge rq-badge--bad">Out of range</span>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {canManage && (
              <form action={readingAction} className="row fp-inline">
                <input type="hidden" name="equipment" value={e.id} /><input type="hidden" name="space" value={r.id} />
                <select className="rq-input" name="key" aria-label="Reading">{e.readings.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
                <input className="rq-input" name="value" type="number" step="any" required aria-label="Value" placeholder="Value" />
                <button className="rq-btn rq-btn--sm" type="submit">Log reading</button>
              </form>
            )}
          </div>
        ))}

      </div>
        {lockers && (
          <div className="rq-card fp-tabcard">
            <span className="rq-label">Locker rooms for today&apos;s sessions</span>
            {p.lockerRows.map((l) => (
              <form key={`${l.sessionId}:${l.spaceId ?? "none"}`} action={lockerAction} className="row fp-inline">
                <input type="hidden" name="session" value={l.sessionId} /><input type="hidden" name="space" value={r.id} />
                {l.spaceId && <input type="hidden" name="from" value={l.spaceId} />}
                <span className="grow">{l.when} {l.title}{l.spaceId ? ` · ${l.label}` : ""}</span>
                <select className="rq-input" name="locker" aria-label="Locker room" defaultValue={l.spaceId ?? undefined}>{p.lockerRooms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                {l.spaceId ? <input type="hidden" name="label" value={l.label} />
                  : <input className="rq-input" name="label" defaultValue={l.label} maxLength={80} aria-label="For" />}
                <button className="rq-btn rq-btn--sm" type="submit">{l.spaceId ? "Move" : "Give a room"}</button>
              </form>
            ))}
          </div>
        )}
        <form action={reportAction} className="rq-card rq-stack fp-tabcard">
          <span className="rq-label">Tell the club office what is wrong in {r.name}. They see it on Work orders.</span>
          <input type="hidden" name="space" value={r.id} />
          <label className="rq-field"><span className="rq-field__label">What&apos;s wrong</span><input className="rq-input" name="title" required maxLength={120} /></label>
          <label className="rq-field"><span className="rq-field__label">Details (optional)</span><textarea className="rq-input" name="description" rows={3} maxLength={2000} /></label>
          <button className="rq-btn" type="submit">Report it</button>
        </form>
        {canManage && !r.planned && (
          <form action={closeAction} className="rq-card rq-stack fp-tabcard">
            <input type="hidden" name="space" value={r.id} />
            {p.parts.length > 0 && (
              <label className="rq-field"><span className="rq-field__label">Which part</span>
                <select className="rq-input" name="part" defaultValue="">
                  <option value="">{`All of ${r.name}`}</option>
                  {p.parts.map((x) => <option key={x.id} value={x.id}>{x.name.replace(`${r.name}, `, "")}</option>)}
                </select></label>
            )}
            <label className="rq-field"><span className="rq-field__label">From</span><input className="rq-input" type="datetime-local" name="starts" required defaultValue={localNow(tz)} /></label>
            <label className="rq-field"><span className="rq-field__label">Until</span><input className="rq-input" type="datetime-local" name="ends" defaultValue={localNow(tz, 4)} /></label>
            <label className="row small"><input type="checkbox" name="open" value="1" /> Until further notice</label>
            <label className="rq-field"><span className="rq-field__label">Reason (families see this)</span><input className="rq-input" name="reason" required maxLength={200} placeholder="a pipe is being repaired" /></label>
            {p.workOrders.length > 0 && (
              <label className="rq-field"><span className="rq-field__label">For work order</span>
                <select className="rq-input" name="workOrder"><option value="">None</option>{p.workOrders.map((w) => <option key={w.number} value={w.number}>{`#${w.number} ${w.title}`}</option>)}</select></label>
            )}
            <span className="small muted">Sessions here are cancelled{p.parts.length ? " (closing a half also cancels whole-rink sessions)" : ""}. Ticket holders are refunded and everyone affected gets one message. Until further notice cancels everything until you reopen.</span>
            <CloseConfirm />
          </form>
        )}
      </SubTabs>
    </section>
  );
}

/** The chosen room in the plan's rail: its state, closures, today and open work orders. */
function RoomSummary({ p, canManage }: { p: RoomPanel; canManage: boolean }) {
  const r = p.room, st = STATE[r.state];
  return (
    <div className="fp-summary">
      <div className="fp-summary__head">
        <h2 className="fp-summary__name">{r.name}</h2>
        <span className={`rq-badge ${r.planned ? "" : st.badge}`}>{r.planned ? "Planned" : st.text}</span>
      </div>
      {r.guess && <p className="small muted">Placed by guess from the architect&apos;s plans.</p>}

      {p.closures.length > 0 && (
        <div className="fp-summary__block fp-summary__block--bad">
          <h3>Closures</h3>
          {p.closures.map((c) => (
            <form key={c.id} action={endClosureAction} className="fp-summary__row">
              <input type="hidden" name="closure" value={c.id} /><input type="hidden" name="space" value={r.id} />
              <span className="grow"><strong>{c.now ? "Closed now" : "Closing"}</strong>{c.space !== r.name ? ` (${c.space.replace(`${r.name}, `, "")})` : ""} {c.when}: {c.reason}</span>
              {canManage && <button className="rq-btn rq-btn--sm" type="submit">{c.now ? "Reopen now" : "Call it off"}</button>}
            </form>
          ))}
        </div>
      )}

      <div className="fp-summary__block">
        <h3>Today</h3>
        {p.today.length === 0 ? <span className="empty">Nothing booked here today.</span> : (
          <ul className="fp-today">
            {p.today.map((t, i) => (
              <li key={i} className={t.cancelled ? "is-cancelled" : undefined}>
                <span className="rq-reading fp-when">{t.when}</span>
                <span className="grow">{t.kind === "locker" ? `Locker room: ${t.title}` : t.title}</span>
                {t.cancelled && <span className="rq-badge rq-badge--bad">Cancelled</span>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="fp-summary__block">
        <h3>Open work orders</h3>
        {p.workOrders.length === 0 ? <span className="empty">None.</span> : p.workOrders.map((w) => (
          <div key={w.number} className="fp-summary__row">
            <span className="grow">{canManage ? <Link href={`/facility/work-orders/${w.number}`}>{`#${w.number} ${w.title}`}</Link> : `#${w.number} ${w.title}`}</span>
            {w.priority === "urgent" && <span className="rq-badge rq-badge--bad">Urgent</span>}
            <span className="small muted">{WO_STATUS[w.status] ?? w.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
