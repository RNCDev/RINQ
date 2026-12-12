"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { signUp, type Kid, type SignupState } from "./actions";

type Row = Kid & { id: number };
let nextId = 1;
const row = (k: Kid = { first: "", last: "", dob: "" }): Row => ({ ...k, id: nextId++ });

export function SignupForm() {
  const [state, action, pending] = useActionState<SignupState, FormData>(signUp, {});
  const v = state.values ?? {};
  const [who, setWho] = useState<"me" | "family">((v.who as "me" | "family") ?? "family");
  const [kids, setKids] = useState<Row[]>(() => (state.kids?.length ? state.kids.map(row) : [row()]));
  const [lastName, setLastName] = useState(v.last ?? "");
  // React resets the form after each submit; reload what the server echoed back after an error.
  const [seen, setSeen] = useState(state);
  const [ver, setVer] = useState(0);
  if (state !== seen) {
    setSeen(state);
    if (state.kids?.length) setKids(state.kids.map(row));
    if (state.values?.who) setWho(state.values.who as "me" | "family");
    setLastName(state.values?.last ?? lastName);
    setVer(ver + 1);
  }

  return (
    <form action={action} className="rq-card signup__form" noValidate>
      {state.error && <p className="formerror" role="alert" aria-live="polite">{state.error}</p>}

      <fieldset className="signup__group">
        <legend>About you</legend>
        <div className="fields">
          <label className="rq-field"><span className="rq-field__label">First name</span>
            <input className="rq-input" name="first" autoComplete="given-name" required defaultValue={v.first} key={`f${v.first}`} /></label>
          <label className="rq-field"><span className="rq-field__label">Last name</span>
            <input className="rq-input" name="last" autoComplete="family-name" required value={lastName} onChange={(e) => setLastName(e.target.value)} /></label>
          <label className="rq-field"><span className="rq-field__label">Email</span>
            <input className="rq-input" name="email" type="email" autoComplete="email" required defaultValue={v.email} key={`e${v.email}`} />
            <span className="rq-field__hint">For schedule changes, receipts and your log-in.</span></label>
          <label className="rq-field"><span className="rq-field__label">Mobile <span className="optional">(optional)</span></span>
            <input className="rq-input" name="phone" type="tel" autoComplete="tel" defaultValue={v.phone} key={`p${v.phone}`} />
            <span className="rq-field__hint">Only for same-day cancellations.</span></label>
          <label className="rq-field"><span className="rq-field__label">Date of birth <span className="optional">(optional)</span></span>
            <input className="rq-input rq-input--reading" name="dob" type="date" autoComplete="bday" defaultValue={v.dob} key={`d${v.dob}`} /></label>
        </div>
      </fieldset>

      <fieldset className="signup__group">
        <legend>Who&apos;s skating?</legend>
        <input type="hidden" name="who" value={who} />
        <div className="rq-segmented" role="radiogroup" aria-label="Who's skating">
          <button type="button" role="radio" aria-checked={who === "me"} aria-selected={who === "me"} className="rq-segmented__item" onClick={() => setWho("me")}>Just me</button>
          <button type="button" role="radio" aria-checked={who === "family"} aria-selected={who === "family"} className="rq-segmented__item" onClick={() => setWho("family")}>Me and my kids</button>
        </div>
        {who === "family" && (
          <div className="rq-stack">
            {kids.map((k, i) => (
              <div key={`${ver}-${k.id}`} className="kid">
                <label className="rq-field"><span className="rq-field__label">Child {i + 1} first name</span>
                  <input className="rq-input" name="kidFirst" defaultValue={k.first} /></label>
                <label className="rq-field"><span className="rq-field__label">Last name</span>
                  <input className="rq-input" name="kidLast" defaultValue={k.last} placeholder={lastName || "Same as yours"} /></label>
                <label className="rq-field"><span className="rq-field__label">Date of birth</span>
                  <input className="rq-input rq-input--reading" name="kidDob" type="date" defaultValue={k.dob} /></label>
                <button type="button" className="rq-btn rq-btn--quiet rq-btn--sm" onClick={() => setKids(kids.length > 1 ? kids.filter((x) => x.id !== k.id) : [row()])}
                  aria-label={`Remove child ${i + 1}`}>Remove</button>
              </div>
            ))}
            {kids.length < 8 && (
              <div><button type="button" className="rq-btn rq-btn--sm" onClick={() => setKids([...kids, row()])}>Add another child</button></div>
            )}
            <span className="rq-field__hint">You become each child&apos;s guardian, so you can register them, sign waivers and get their messages.</span>
          </div>
        )}
      </fieldset>

      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <span className="small muted">Already at the club? <Link href="/login">Log in</Link></span>
        <button type="submit" className="rq-btn rq-btn--primary" disabled={pending}>{pending ? "Creating your account…" : "Create account"}</button>
      </div>
    </form>
  );
}
