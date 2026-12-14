import Link from "next/link";
import { medicalFor } from "@/lib/forms";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../../../AppBar";
import { PageHead } from "../../../../ui";
import { saveMedicalForm, shareMedical } from "../../actions";
import { NOT_YOURS, errorText } from "../../labels";

export const dynamic = "force-dynamic";

const FIELDS = [
  ["allergies", "Allergies", "e.g. peanuts, bee stings"],
  ["conditions", "Conditions", "e.g. asthma, diabetes"],
  ["medications", "Medications", "e.g. inhaler before practice"],
  ["doctorName", "Doctor", "Name"],
  ["doctorPhone", "Doctor's phone", "215-555-0100"],
] as const;

export default async function MedicalPage({ params, searchParams }: { params: Promise<{ person: string }>; searchParams: Promise<{ error?: string | string[]; shared?: string }> }) {
  const me = await requirePerson();
  const { person } = await params;
  const { error, shared } = await searchParams;
  const m = await medicalFor(me.id, person, { editorsOnly: true });
  const view = m?.canEdit ? m : null;
  const err = errorText(error);
  const contacts = [0, 1, 2].map((i) => view?.contacts[i] ?? { name: "", relationship: "", phone: "" });

  return (
    <>
      <AppBar who={me} current="account" />
      <main className="page">
        <PageHead eyebrow="Account · Forms" title="Medical and emergency form"
          sub={view ? `For ${view.name}. Saving confirms these details are current for the season.` : undefined}>
          <Link className="rq-btn" href="/account/forms">All forms</Link>
        </PageHead>
        {!view ? (
          <div className="rq-card"><span className="empty">{NOT_YOURS}</span></div>
        ) : (
          <div className="split">
            <form action={saveMedicalForm} className="rq-card rq-stack" aria-label="Medical details">
              {err && <p className="formerror" role="alert">{err}</p>}
              <input type="hidden" name="person" value={person} />
              <span className="small muted">Sample form for the demo: please don&apos;t enter real medical information.</span>
              {FIELDS.map(([name, label, hint]) => (
                <label key={name} className="rq-field">
                  <span className="rq-field__label">{label}</span>
                  <input className="rq-input" name={name} maxLength={500} defaultValue={view.details?.[name] ?? ""} placeholder={hint} />
                </label>
              ))}
              <fieldset className="rq-field">
                <legend className="rq-field__label">Emergency contacts</legend>
                <span className="rq-field__hint">Up to three. The player&apos;s coaches always see these.</span>
                {contacts.map((c, i) => (
                  <div key={i} className="forms__contact">
                    <input className="rq-input" name={`c${i + 1}name`} defaultValue={c.name} placeholder="Name" aria-label={`Contact ${i + 1} name`} maxLength={500} />
                    <input className="rq-input" name={`c${i + 1}rel`} defaultValue={c.relationship} placeholder="Relationship" aria-label={`Contact ${i + 1} relationship`} maxLength={500} />
                    <input className="rq-input" name={`c${i + 1}phone`} defaultValue={c.phone} placeholder="Phone" aria-label={`Contact ${i + 1} phone`} maxLength={500} />
                  </div>
                ))}
              </fieldset>
              <button className="rq-btn rq-btn--primary" type="submit">These details are current</button>
            </form>
            <aside className="section" aria-label="Sharing">
              <form action={shareMedical} className="rq-card rq-stack">
                <input type="hidden" name="person" value={person} />
                <input type="hidden" name="share" value={view.share ? "0" : "1"} />
                <span className="rq-label">Share with coaches</span>
                <span className="small">{view.share
                  ? "Coaches can see these medical details on the roster. Each look is recorded."
                  : "Coaches see only that details are on file and to ask the office. Club staff with access can see them; each look is recorded."}</span>
                {shared && <span className="small muted">Saved.</span>}
                <button className="rq-btn" type="submit">{view.share ? "Stop sharing with coaches" : "Share with coaches"}</button>
              </form>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}
