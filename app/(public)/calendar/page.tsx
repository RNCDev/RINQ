import type { Metadata } from "next";
import Link from "next/link";
import { addDays, isValidYmd, nowLocal, relativeDay, timeSpan } from "@/lib/cal";
import { EVENTS, PARTY, publicDays, type PublicKind, type PublicSession } from "@/lib/club";
import { clubOrgId, publicSkates, type PublicSkate } from "@/lib/public-skating";
import { hasDemoPass } from "@/lib/demo-pass";
import { Facts, longDate, PubHead, shortDate } from "../bits";
import { BookForm } from "./BookForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Calendar" };

const KIND_LABEL: Record<PublicKind, string> = { skate: "Public skating", lesson: "Lessons", hockey: "Learn to Play", event: "Event" };
const DAYS = 14;
const isCancelled = (s: PublicSession | PublicSkate) => "status" in s && s.status === "cancelled";
const buyable = (s: PublicSession | PublicSkate): s is PublicSkate => "sessionId" in s && s.status !== "cancelled" && !s.ended;

export default async function Calendar({ searchParams }: { searchParams: Promise<{ start?: string; show?: string }> }) {
  const { start, show } = await searchParams;
  const { today, minute } = nowLocal();
  const from = isValidYmd(start) && start >= today ? start : today;
  const all = show === "all";
  const [org, pass] = await Promise.all([clubOrgId(), hasDemoPass()]);
  // Past the demo password, public skating comes from the rink schedule (prices, seats, Buy tickets); lessons, Learn to
  // Play and events from the website's list. Strangers see the website's own calendar, untouched by demo activity.
  const skates = org && pass ? await publicSkates(org, from, DAYS) : null;
  const days = publicDays(from, DAYS).map((d) => {
    const merged = skates ? [...d.sessions.filter((s) => s.kind !== "skate"), ...skates.filter((s) => s.day === d.day)].sort((a, b) => a.startMin - b.startMin) : d.sessions;
    return { ...d, sessions: all ? merged : merged.filter((s) => s.kind === "skate" || s.kind === "event") };
  });
  const q = (o: { start?: string; show?: boolean }) => {
    const p = new URLSearchParams();
    if (o.start && o.start !== today) p.set("start", o.start);
    if (o.show) p.set("show", "all");
    const s = p.toString();
    return s ? `/calendar?${s}` : "/calendar";
  };
  const upcoming = EVENTS.filter((e) => e.day >= today).slice(0, 4);

  return (
    <div className="pubpage">
      <PubHead eyebrow="Calendar" title="Public skating & events" sub={pass ? "Everyone is welcome. Buy online or at the door, and skaters under 4 are free." : "Everyone is welcome. Tickets at the door: no online sales, and skaters under 4 are free."}>
        <a className="rq-btn rq-btn--primary" href="#book">Book a party or ice</a>
      </PubHead>

      {upcoming.length > 0 && (
        <section className="section" aria-labelledby="soon">
          <h2 id="soon" className="section__title">Coming up</h2>
          <div className="eventrow">
            {upcoming.map((e) => (
              <Link key={e.day + e.title} href={e.href} className="rq-card rq-card--link eventcard">
                <span className="eventcard__date"><span>{new Date(`${e.day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}</span><strong>{Number(e.day.slice(8))}</strong></span>
                <span className="eventcard__text"><strong>{e.title}</strong><span className="small muted">{e.note}</span><span className="small muted">{e.where}</span></span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="section" aria-labelledby="days">
        <div className="toolbar">
          <h2 id="days" className="section__title">{shortDate(from)} – {shortDate(addDays(from, DAYS - 1))}</h2>
          <div className="row">
            <div className="rq-segmented" role="group" aria-label="What to show">
              <Link className="rq-segmented__item" href={q({ start: from })} aria-current={!all ? "page" : undefined}>Public skating</Link>
              <Link className="rq-segmented__item" href={q({ start: from, show: true })} aria-current={all ? "page" : undefined}>Everything</Link>
            </div>
            <div className="weeknav">
              <Link className="rq-btn rq-btn--sm" href={q({ start: addDays(from, -DAYS), show: all })} aria-disabled={from <= today}>← Earlier</Link>
              <Link className="rq-btn rq-btn--sm" href={q({ start: addDays(from, DAYS), show: all })}>Later →</Link>
            </div>
          </div>
        </div>

        <ol className="agenda">
          {days.filter((d) => d.sessions.length).map((d) => (
            <li key={d.day} className={`agenda__day${d.day === today ? " agenda__day--today" : ""}`}>
              <h3 className="agenda__date">
                <span>{relativeDay(d.day, today) === "Today" || relativeDay(d.day, today) === "Tomorrow" ? relativeDay(d.day, today) : longDate(d.day).split(",")[0]}</span>
                <span className="small muted">{longDate(d.day).split(", ")[1]}</span>
              </h3>
              <ul className="agenda__list">
                {d.sessions.map((s) => (
                  <li key={s.id} className={`agenda__row agenda__row--${s.kind}${d.day === today && s.endMin <= minute ? " is-past" : ""}`}>
                    <span className="agenda__time">{timeSpan(s.startMin, s.endMin)}</span>
                    <span className="agenda__what"><strong>{s.title}</strong>{s.note && <span className="small muted">{s.note}</span>}</span>
                    <span className="agenda__tag">{isCancelled(s) ? <span className="rq-badge rq-badge--bad">Cancelled</span> : <span className={`rq-badge ${s.kind === "skate" ? "rq-badge--ok" : s.kind === "event" ? "rq-badge--warn" : "rq-badge--info"}`}>{KIND_LABEL[s.kind]}</span>}{s.price && <span className="small muted">{s.price}</span>}{buyable(s) && (s.seatsLeft > 0
                      ? <Link className="rq-btn rq-btn--sm rq-btn--primary agenda__buy" href={`/tickets/buy/${s.sessionId}`}>Buy tickets</Link>
                      : <span className="rq-badge rq-badge--warn">Sold out</span>)}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
          {days.every((d) => !d.sessions.length) && <li className="empty">Nothing public on the ice in these two weeks.</li>}
        </ol>
        <p className="small muted">Holiday weeks can change. See <Link href="/news/winter-holidays-2026">the winter holiday schedule</Link>. Club members&apos; ice is on the member calendar after you sign in.</p>
      </section>

      <section id="book" className="booking">
        <div className="section">
          <span className="rq-label">Parties & ice rental</span>
          <h2 className="pubhead__title">Celebrate on the ice</h2>
          <p className="muted">Birthday parties run during Saturday public skating and the added holiday sessions. Private ice for a group or team can be booked too.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="booking__img" src="/club/birthday.jpg" alt="Children at a birthday party at the rink" />
          <div className="rq-card"><span className="rq-label">How a party works</span><Facts rows={PARTY.steps} /></div>
          <div className="rq-card"><span className="rq-label">Prices</span><Facts rows={PARTY.prices} /></div>
          <p className="small muted">{PARTY.notes}</p>
        </div>
        <BookForm today={today} />
      </section>
    </div>
  );
}
