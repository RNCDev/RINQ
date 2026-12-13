"use client";
import { useState } from "react";

const INTERESTS = ["Youth hockey", "Adult hockey", "Figure skating", "Group lessons", "Family skating"];

/** An application, reviewed by the club before an account is set up. Demo only, nothing is sent. */
export function JoinForm() {
  const [done, setDone] = useState<string | null>(null);
  if (done) {
    return (
      <div className="rq-card booking__form" role="status">
        <span className="rq-label">Application received</span>
        <h3 className="newslead__title">Welcome aboard, {done}.</h3>
        <p>The membership office reviews new households within a week. Once approved, you&apos;ll get an email to set up your family account, choose programs and pay your deposit, all in one place.</p>
        <p className="small muted">This is a preview: nothing was sent.</p>
        <button type="button" className="rq-btn" onClick={() => setDone(null)}>Start over</button>
      </div>
    );
  }
  return (
    <form className="rq-card booking__form" onSubmit={(e) => { e.preventDefault(); setDone(String(new FormData(e.currentTarget).get("first") ?? "")); }}>
      <h3 className="newslead__title">Apply for membership</h3>
      <div className="fields">
        <label className="rq-field"><span className="rq-field__label">First name</span><input className="rq-input" name="first" autoComplete="given-name" required /></label>
        <label className="rq-field"><span className="rq-field__label">Last name</span><input className="rq-input" name="last" autoComplete="family-name" required /></label>
        <label className="rq-field"><span className="rq-field__label">Email</span><input className="rq-input" type="email" name="email" autoComplete="email" required /></label>
        <label className="rq-field"><span className="rq-field__label">Phone</span><input className="rq-input" type="tel" name="phone" autoComplete="tel" /></label>
        <label className="rq-field"><span className="rq-field__label">Adults skating</span><input className="rq-input" type="number" name="adults" min={0} defaultValue={1} /></label>
        <label className="rq-field"><span className="rq-field__label">Kids skating</span><input className="rq-input" type="number" name="kids" min={0} defaultValue={0} /></label>
      </div>
      <fieldset className="pickset">
        <legend className="rq-field__label">Interested in</legend>
        <div className="chips">
          {INTERESTS.map((i) => <label key={i} className="pick pick--chip"><input type="checkbox" name="interest" value={i} />{i}</label>)}
        </div>
      </fieldset>
      <label className="rq-field"><span className="rq-field__label">How did you hear about us? <span className="optional">(optional)</span></span><input className="rq-input" name="heard" /></label>
      <button className="rq-btn rq-btn--primary" type="submit">Send application</button>
    </form>
  );
}
