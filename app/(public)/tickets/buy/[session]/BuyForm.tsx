"use client";
import { useActionState, useState } from "react";
import { buyAction, type BuyState } from "./actions";

type Person = { id: string; name: string; member: boolean };
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

/** Counts, member tick boxes for a logged-in buyer, name and email for a guest, and a running total. */
export function BuyForm({ sessionId, admission, rental, discount, left, max, people, guest }:
  { sessionId: string; admission: number; rental: number; discount: number; left: number; max: number; people: Person[]; guest: boolean }) {
  const [state, action, pending] = useActionState<BuyState, FormData>(buyAction, { error: null, n: 0, values: null });
  const v = state.values;
  const [adults, setAdults] = useState(Number(v?.adults) || (guest ? 1 : 0));
  const [under4, setUnder4] = useState(Number(v?.under4) || 0);
  const [rentals, setRentals] = useState(Number(v?.rentals) || 0);
  const [picked, setPicked] = useState<string[]>(v?.members ?? []);
  const memberPrice = Math.round(admission * (100 - discount) / 100);
  const total = adults * admission + picked.length * memberPrice + rentals * rental;
  const heads = adults + under4 + picked.length;
  const n = (set: (x: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) => set(Math.max(0, Math.min(max, Number(e.target.value) || 0)));

  return (
    <form key={state.n} action={action} className="rq-card booking__form" aria-label="Buy tickets">
      {state.error && <p className="formerror" role="alert">{state.error}</p>}
      <input type="hidden" name="sessionId" value={sessionId} />
      {people.length > 0 && (
        <fieldset className="rq-field">
          <legend className="rq-field__label">Your household</legend>
          {people.map((p) => p.member ? (
            <label key={p.id} className="row small">
              <input type="checkbox" name="member" value={p.id} checked={picked.includes(p.id)}
                onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />
              <span>{p.name} · member price {usd(memberPrice)}</span>
            </label>
          ) : (
            <span key={p.id} className="small muted">{p.name} isn&apos;t a member: count them as a skater below.</span>
          ))}
        </fieldset>
      )}
      <div className="fields">
        <label className="rq-field"><span className="rq-field__label">{people.length ? "Other skaters" : "Skaters"} ({usd(admission)})</span>
          <input className="rq-input" type="number" name="adults" min={0} max={max} value={adults} onChange={n(setAdults)} /></label>
        <label className="rq-field"><span className="rq-field__label">Under 4 (free)</span>
          <input className="rq-input" type="number" name="under4" min={0} max={max} value={under4} onChange={n(setUnder4)} /></label>
        <label className="rq-field"><span className="rq-field__label">Skate rentals ({usd(rental)})</span>
          <input className="rq-input" type="number" name="rentals" min={0} max={max} value={rentals} onChange={n(setRentals)} /></label>
      </div>
      <div className="fields">
        <label className="rq-field"><span className="rq-field__label">Your name</span>
          <input className="rq-input" name="name" maxLength={80} required={guest} defaultValue={v?.name ?? ""} placeholder={guest ? "" : "Leave blank to use yours"} autoComplete="name" /></label>
        <label className="rq-field"><span className="rq-field__label">Email</span>
          <input className="rq-input" type="email" name="email" maxLength={254} required={guest} defaultValue={v?.email ?? ""} placeholder={guest ? "" : "Leave blank to use yours"} autoComplete="email" /></label>
      </div>
      <div className="row">
        <strong>Total {usd(total)}</strong>
        <span className="small muted">{heads} of {left} tickets left{heads > 20 ? " · at most 20 per order" : ""}</span>
      </div>
      <button className="rq-btn rq-btn--primary" type="submit" disabled={pending || heads < 1 || heads > Math.min(20, left)}>Pay {usd(total)}</button>
      <p className="small muted">This is a demo: no card is charged.</p>
    </form>
  );
}
