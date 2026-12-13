"use client";
import { useState } from "react";

/** A request, not a booking: the front desk confirms the date. Demo only, nothing is sent. */
export function BookForm({ today }: { today: string }) {
  const [kind, setKind] = useState<"party" | "ice">("party");
  const [sent, setSent] = useState<{ name: string; date: string } | null>(null);

  if (sent) {
    return (
      <div className="rq-card booking__form booking__done" role="status">
        <span className="rq-label">Request received</span>
        <h3 className="newslead__title">Thanks, {sent.name.split(" ")[0] || "there"}.</h3>
        <p>The front desk will confirm {sent.date ? `${new Date(`${sent.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}` : "your date"} within two business days. {kind === "party" ? "Your $300 room fee holds the date once it's confirmed." : "They'll send a quote for the ice time."}</p>
        <p className="small muted">This is a preview: nothing was sent.</p>
        <button type="button" className="rq-btn" onClick={() => setSent(null)}>Make another request</button>
      </div>
    );
  }

  return (
    <form
      className="rq-card booking__form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setSent({ name: String(f.get("name") ?? ""), date: String(f.get("date") ?? "") });
      }}
    >
      <h3 className="newslead__title">Request a date</h3>
      <div className="rq-segmented" role="radiogroup" aria-label="What to book">
        <button type="button" className="rq-segmented__item" role="radio" aria-checked={kind === "party"} aria-selected={kind === "party"} onClick={() => setKind("party")}>Birthday party</button>
        <button type="button" className="rq-segmented__item" role="radio" aria-checked={kind === "ice"} aria-selected={kind === "ice"} onClick={() => setKind("ice")}>Private ice</button>
      </div>
      <div className="fields">
        <label className="rq-field"><span className="rq-field__label">Date</span><input className="rq-input" type="date" name="date" min={today} required /></label>
        {kind === "party" ? (
          <label className="rq-field"><span className="rq-field__label">Session</span>
            <select className="rq-input" name="session" defaultValue="sat"><option value="sat">Saturday 12:45 – 2:15 pm</option><option value="holiday">Holiday afternoon 12:30 – 2:30 pm</option></select>
          </label>
        ) : (
          <label className="rq-field"><span className="rq-field__label">How long</span>
            <select className="rq-input" name="length" defaultValue="60"><option value="60">1 hour</option><option value="90">1½ hours</option><option value="120">2 hours</option></select>
          </label>
        )}
        <label className="rq-field"><span className="rq-field__label">{kind === "party" ? "Skaters (minimum 15)" : "Skaters"}</span><input className="rq-input" type="number" name="skaters" min={1} defaultValue={kind === "party" ? 15 : 20} required /></label>
        <label className="rq-field"><span className="rq-field__label">Your name</span><input className="rq-input" name="name" autoComplete="name" required /></label>
        <label className="rq-field"><span className="rq-field__label">Email</span><input className="rq-input" type="email" name="email" autoComplete="email" required /></label>
        <label className="rq-field"><span className="rq-field__label">Phone</span><input className="rq-input" type="tel" name="phone" autoComplete="tel" /></label>
      </div>
      <label className="rq-field"><span className="rq-field__label">Anything else? <span className="optional">(optional)</span></span><textarea className="rq-input" name="notes" rows={3} /></label>
      <button className="rq-btn rq-btn--primary" type="submit">Send request</button>
      <p className="small muted">The front desk confirms every date. No payment now.</p>
    </form>
  );
}
