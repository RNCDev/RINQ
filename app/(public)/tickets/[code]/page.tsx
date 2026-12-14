import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { timeSpan } from "@/lib/cal";
import { byCode, money, type TicketView } from "@/lib/tickets";
import { longDate, PubHead } from "../../bits";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your ticket" };

const LINE: Record<TicketView["lines"][number]["kind"], string> = { admission: "Skater", member: "Member", under4: "Under 4", rental: "Skate rental" };
const STATE: Record<TicketView["status"], [string, string]> = { valid: ["Valid", "rq-badge--ok"], checked_in: ["Checked in", "rq-badge--info"], void: ["Void", "rq-badge--bad"] };

export default async function Ticket({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await byCode(code);
  if (!t) {
    return (
      <div className="pubpage">
        <PubHead eyebrow="Tickets" title="Your ticket" sub="We can't find that ticket. Check the code, or ask at the front desk." />
        <Link className="rq-btn" href="/calendar">Back to the calendar</Link>
      </div>
    );
  }
  const svg = await QRCode.toString(t.code, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const [label, badge] = STATE[t.status];
  return (
    <div className="pubpage">
      <PubHead eyebrow="Your ticket" title={t.title} sub={`${longDate(t.day)} · ${timeSpan(t.startMin, t.endMin)}`}>
        <Link className="rq-btn" href="/calendar">Back to the calendar</Link>
      </PubHead>
      <div className="rq-card ticket">
        <div className="ticket__qr" aria-label={`QR code for ticket ${t.code}`} role="img" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="ticket__body">
          <span className={`rq-badge ${badge}`}>{label}{t.status === "checked_in" && t.checkedInAt ? ` · ${new Date(t.checkedInAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })}` : ""}</span>
          <p className="ticket__code">{t.code.slice(0, 5)} {t.code.slice(5)}</p>
          <p>For {t.buyerFirstName || "you"}. Show this at the front desk.</p>
          <ul className="ticket__lines">
            {t.lines.map((l, i) => (
              <li key={i}><span>{l.kind === "member" ? `${LINE.member}: ${l.name ?? ""}` : `${l.quantity} × ${LINE[l.kind]}`}</span><span>{money(l.amountCents)}</span></li>
            ))}
            <li className="ticket__total"><span>Total</span><span>{money(t.totalCents)}</span></li>
          </ul>
          <p className="small muted">In the real system this ticket would be emailed to you. This is a demo: no card was charged.</p>
          {t.demo && <p className="small muted">Demo ticket.</p>}
        </div>
      </div>
    </div>
  );
}
