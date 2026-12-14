import type { Metadata } from "next";
import Link from "next/link";
import { nowLocal, relativeDay, timeSpan } from "@/lib/cal";
import { currentPerson } from "@/lib/session";
import { effective, headcount, household, MAX_HEADS, money } from "@/lib/tickets";
import { longDate, PubHead } from "../../../bits";
import { BuyForm } from "./BuyForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Buy tickets" };

export default async function Buy({ params }: { params: Promise<{ session: string }> }) {
  const { session } = await params;
  const e = await effective(session);
  const { today } = nowLocal();
  if (!e) {
    return (
      <div className="pubpage">
        <PubHead eyebrow="Tickets" title="Buy tickets" sub="That session isn't selling tickets." />
        <Link className="rq-btn" href="/calendar">Back to the calendar</Link>
      </div>
    );
  }
  const s = e.session;
  const [me, hc] = await Promise.all([currentPerson(), headcount(session)]);
  const people = me ? await household(me.id, s.day) : [];
  const when = `${relativeDay(s.day, today) === "Today" ? "Today" : longDate(s.day)} · ${timeSpan(s.startMin, s.endMin)}`;
  const memberLine = e.memberDiscountPct === 100 ? "Members skate free" : e.memberDiscountPct > 0 ? `Members save ${e.memberDiscountPct}% on admission` : null;
  return (
    <div className="pubpage">
      <PubHead eyebrow="Buy tickets" title={s.title}
        sub={`${when}. ${money(e.admissionCents)} a skater, ${money(e.rentalCents)} skate rental, under 4 free.${memberLine ? ` ${memberLine}${me ? "." : ": log in to get the member price."}` : ""}`}>
        <Link className="rq-btn" href={`/calendar?start=${s.day}`}>Back to the calendar</Link>
      </PubHead>
      {s.ended ? <div className="rq-card"><span className="empty">Sales for this session have closed.</span></div>
        : hc.left === 0 ? <div className="rq-card"><span className="empty">Sold out. Tickets may still be at the door if someone doesn&apos;t come.</span></div>
        : <BuyForm sessionId={s.id} admission={e.admissionCents} rental={e.rentalCents} discount={e.memberDiscountPct} left={hc.left}
            max={Math.min(MAX_HEADS, hc.left)} people={people} guest={!me} />}
    </div>
  );
}
