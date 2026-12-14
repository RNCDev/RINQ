import type { MedicalView } from "@/lib/forms";

const LABELS = [["allergies", "Allergies"], ["conditions", "Conditions"], ["medications", "Medications"], ["doctorName", "Doctor"], ["doctorPhone", "Doctor's phone"]] as const;

/** Medical details (or why they're hidden) and emergency contacts, read-only. */
export function MedicalCards({ m }: { m: MedicalView }) {
  const hasDetails = m.details && LABELS.some(([k]) => m.details![k]);
  return (
    <div className="split">
      <section className="rq-card" aria-label="Medical details">
        <span className="rq-label">Medical details</span>
        {m.hidden ? <span className="small muted">On file, not shared with coaches. Ask the club office if you need them.</span>
          : !hasDetails ? <span className="empty">No medical notes.</span>
          : LABELS.filter(([k]) => m.details![k]).map(([k, label]) => (
            <div key={k} className="rq-kv"><span>{label}</span><span>{m.details![k]}</span></div>
          ))}
        {hasDetails && <span className="small muted">This look is recorded in the change log.</span>}
      </section>
      <aside className="rq-card" aria-label="Emergency contacts">
        <span className="rq-label">Emergency contacts</span>
        {m.contacts.length === 0 ? <span className="empty">None on file.</span> : m.contacts.map((c, i) => (
          <div key={i} className="rq-kv"><span>{c.name}{c.relationship ? ` · ${c.relationship}` : ""}</span><span className="rq-reading">{c.phone}</span></div>
        ))}
      </aside>
    </div>
  );
}
