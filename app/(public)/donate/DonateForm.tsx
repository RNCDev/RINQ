"use client";
import { useState } from "react";

const FUNDS = [
  { id: "phase2", label: "Phase II Capital Campaign" },
  { id: "general", label: "General fund" },
  { id: "staff", label: "Employee Holiday Fund" },
] as const;
const AMOUNTS = [100, 250, 500, 1000, 2500, 5000];
const PLANS = [
  { id: "once", label: "One-time gift", years: 1 },
  { id: "2y", label: "Pledge over 2 years", years: 2 },
  { id: "3y", label: "Pledge over 3 years", years: 3 },
] as const;
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** Choose a gift, then stop where payment would be taken. Demo only, nothing is charged. */
export function DonateForm() {
  const [fund, setFund] = useState<(typeof FUNDS)[number]["id"]>("phase2");
  const [amount, setAmount] = useState(500);
  const [other, setOther] = useState("");
  const [plan, setPlan] = useState<(typeof PLANS)[number]["id"]>("once");
  const [step, setStep] = useState<"choose" | "pay">("choose");
  const total = other ? Math.max(0, Math.round(Number(other) || 0)) : amount;
  const years = fund === "phase2" ? PLANS.find((p) => p.id === plan)!.years : 1;
  const brick = fund === "phase2" && total >= 2500;
  const fundLabel = FUNDS.find((f) => f.id === fund)!.label;

  if (step === "pay") {
    return (
      <div className="rq-card donate__form" role="status">
        <span className="rq-label">Checkout</span>
        <h3 className="newslead__title">{usd(total)} to the {fundLabel}</h3>
        <p>{years > 1 ? `${usd(Math.ceil(total / years))} a year for ${years} years. ` : ""}This is where you would pay by card or bank transfer and get your tax receipt by email.</p>
        <div className="paybox" aria-hidden="true"><span>Card number</span><span>MM / YY</span><span>CVC</span></div>
        <p className="small muted">This is a preview: nothing is charged.</p>
        <button type="button" className="rq-btn" onClick={() => setStep("choose")}>← Change gift</button>
      </div>
    );
  }

  return (
    <form className="rq-card donate__form" onSubmit={(e) => { e.preventDefault(); if (total > 0) setStep("pay"); }}>
      <h3 className="newslead__title">Make a gift</h3>
      <fieldset className="pickset">
        <legend className="rq-field__label">Give to</legend>
        {FUNDS.map((f) => (
          <label key={f.id} className="pick"><input type="radio" name="fund" checked={fund === f.id} onChange={() => setFund(f.id)} />{f.label}</label>
        ))}
      </fieldset>
      <fieldset className="pickset">
        <legend className="rq-field__label">Amount</legend>
        <div className="amounts">
          {AMOUNTS.map((a) => (
            <button key={a} type="button" className={`rq-btn amount${!other && amount === a ? " amount--on" : ""}`} aria-pressed={!other && amount === a} onClick={() => { setAmount(a); setOther(""); }}>{usd(a)}</button>
          ))}
        </div>
        <label className="rq-field"><span className="rq-field__label">Other amount</span><input className="rq-input" inputMode="numeric" placeholder="$" value={other} onChange={(e) => setOther(e.target.value.replace(/[^\d]/g, ""))} /></label>
      </fieldset>
      {fund === "phase2" && (
        <fieldset className="pickset">
          <legend className="rq-field__label">How</legend>
          {PLANS.map((p) => (
            <label key={p.id} className="pick"><input type="radio" name="plan" checked={plan === p.id} onChange={() => setPlan(p.id)} />{p.label}</label>
          ))}
        </fieldset>
      )}
      {brick && (
        <label className="rq-field"><span className="rq-field__label">Wording for your engraved brick</span><input className="rq-input" name="brick" maxLength={60} placeholder="The Rivera family, 2027" required /></label>
      )}
      <div className="fields">
        <label className="rq-field"><span className="rq-field__label">Name</span><input className="rq-input" name="name" autoComplete="name" required /></label>
        <label className="rq-field"><span className="rq-field__label">Email</span><input className="rq-input" type="email" name="email" autoComplete="email" required /></label>
      </div>
      <button className="rq-btn rq-btn--primary" type="submit" disabled={total <= 0}>
        Continue with {usd(total)}{years > 1 ? ` over ${years} years` : ""}
      </button>
      {fund === "phase2" && !brick && <p className="small muted">Gifts of $2,500 or more earn an engraved brick in the new donor wall.</p>}
    </form>
  );
}
