"use client";
import { useActionState } from "react";
import { saveMedicalForm, type MedicalState, type MedicalValues } from "../../actions";

const FIELDS = [
  ["allergies", "Allergies", "e.g. peanuts, bee stings"],
  ["conditions", "Conditions", "e.g. asthma, diabetes"],
  ["medications", "Medications", "e.g. inhaler before practice"],
  ["doctorName", "Doctor", "Name"],
  ["doctorPhone", "Doctor's phone", "215-555-0100"],
] as const;

/** The medical and emergency form. A problem keeps what was typed (state.values) and says what to fix. */
export function MedicalForm({ person, initial }: { person: string; initial: MedicalValues }) {
  const [state, action, pending] = useActionState<MedicalState, FormData>(saveMedicalForm, { error: null, values: null, n: 0 });
  const v = state.values ?? initial;
  return (
    <form key={state.n} action={action} className="rq-card rq-stack" aria-label="Medical details">
      {state.error && <p className="formerror" role="alert">{state.error}</p>}
      <input type="hidden" name="person" value={person} />
      <span className="small muted">Sample form for the demo: please don&apos;t enter real medical information.</span>
      {FIELDS.map(([name, label, hint]) => (
        <label key={name} className="rq-field">
          <span className="rq-field__label">{label}</span>
          <input className="rq-input" name={name} maxLength={500} defaultValue={v[name] ?? ""} placeholder={hint} />
        </label>
      ))}
      <fieldset className="rq-field">
        <legend className="rq-field__label">Emergency contacts</legend>
        <span className="rq-field__hint">Up to three, each with a name and a phone. The player&apos;s coaches always see these.</span>
        {[1, 2, 3].map((i) => (
          <div key={i} className="forms__contact">
            <input className="rq-input" name={`c${i}name`} defaultValue={v[`c${i}name`] ?? ""} placeholder="Name" aria-label={`Contact ${i} name`} maxLength={500} />
            <input className="rq-input" name={`c${i}rel`} defaultValue={v[`c${i}rel`] ?? ""} placeholder="Relationship" aria-label={`Contact ${i} relationship`} maxLength={500} />
            <input className="rq-input" name={`c${i}phone`} defaultValue={v[`c${i}phone`] ?? ""} placeholder="Phone" aria-label={`Contact ${i} phone`} maxLength={500} />
          </div>
        ))}
      </fieldset>
      <button className="rq-btn rq-btn--primary" type="submit" disabled={pending}>These details are current</button>
    </form>
  );
}
