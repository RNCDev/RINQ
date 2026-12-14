import Link from "next/link";
import { notFound } from "next/navigation";
import { clock, nowLocal, relativeDay } from "@/lib/cal";
import { clubOrgId, ensurePublicSchedule } from "@/lib/public-skating";
import { requirePerson } from "@/lib/session";
import { seriesList, seriesSessions } from "@/lib/tickets";
import { AppBar } from "../../AppBar";
import { Insight, PageHead } from "../../ui";
import { overrideAction, seriesAction } from "./actions";

export const dynamic = "force-dynamic";

const dollars = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));

export default async function Tickets({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requirePerson();
  const org = await clubOrgId();
  if (org) await ensurePublicSchedule(org);
  const series = await seriesList(me.id);
  if (!series) notFound();
  const q = await searchParams;
  const saved = typeof q.saved === "string" ? series.find((s) => s.key === q.saved) : undefined;
  const failed = typeof q.error === "string" ? series.find((s) => s.key === q.error) : undefined;
  const sessions = await Promise.all(series.map((s) => seriesSessions(me.id, s.key)));
  const { today } = nowLocal();

  return (
    <>
      <AppBar who={me} current="club" />
      <main className="page">
        <PageHead eyebrow="Club · Tickets" title="Public skating tickets"
          sub="Prices, member discount and capacity for each series. A session can differ from its series; blank means the series value. Changes never re-price tickets already sold, and go in the change log.">
          <Link className="rq-btn" href="/club">Back to Club</Link>
        </PageHead>
        {(saved || failed) && (
          <div className="insights">
            {saved && <Insight tone="ok" icon="spark" eyebrow="Tickets" title={`Saved ${saved.name}`} />}
            {failed && <Insight tone="bad" icon="shield" eyebrow="Tickets" title="Not saved"
              text="Prices must be dollars and cents from 0 to 1,000, member discount 0–100%, capacity 1–2,000." />}
          </div>
        )}
        {series.map((s, i) => (
          <section key={s.key} id={s.key} className="section" aria-labelledby={`h-${s.key}`}>
            <div className="section__head"><h2 id={`h-${s.key}`} className="section__title">{s.name}</h2></div>
            <form action={seriesAction} className="rq-card rq-stack">
              <input type="hidden" name="key" value={s.key} />
              <div className="fields fields--4">
                <label className="rq-field"><span className="rq-field__label">Admission ($)</span><input className="rq-input" name="admission" inputMode="decimal" defaultValue={dollars(s.admissionCents)} required /></label>
                <label className="rq-field"><span className="rq-field__label">Skate rental ($)</span><input className="rq-input" name="rental" inputMode="decimal" defaultValue={dollars(s.rentalCents)} required /></label>
                <label className="rq-field"><span className="rq-field__label">Member discount (%)</span><input className="rq-input" name="discount" inputMode="numeric" defaultValue={s.memberDiscountPct} required /></label>
                <label className="rq-field"><span className="rq-field__label">Capacity</span><input className="rq-input" name="capacity" inputMode="numeric" defaultValue={s.capacity} required /></label>
              </div>
              <button className="rq-btn rq-btn--primary" type="submit">Save {s.name}</button>
            </form>
            <details className="rq-card">
              <summary className="small">Next sessions: change one</summary>
              {(sessions[i] ?? []).length === 0 && <span className="empty">No upcoming sessions.</span>}
              {(sessions[i] ?? []).map((x) => {
                const changed = x.admissionCents !== null || x.rentalCents !== null || x.memberDiscountPct !== null || x.capacity !== null;
                return (
                  <form key={x.id} action={overrideAction} className="overrow">
                    <input type="hidden" name="key" value={s.key} />
                    <input type="hidden" name="session" value={x.id} />
                    <span className="small"><strong>{relativeDay(x.day, today)}</strong> {clock(x.startMin)}{changed && <span className="rq-badge rq-badge--info" style={{ marginLeft: 8 }}>Changed</span>}</span>
                    <input className="rq-input" name="admission" inputMode="decimal" defaultValue={dollars(x.admissionCents)} placeholder={dollars(s.admissionCents)} aria-label="Admission ($)" />
                    <input className="rq-input" name="rental" inputMode="decimal" defaultValue={dollars(x.rentalCents)} placeholder={dollars(s.rentalCents)} aria-label="Skate rental ($)" />
                    <input className="rq-input" name="discount" inputMode="numeric" defaultValue={x.memberDiscountPct ?? ""} placeholder={`${s.memberDiscountPct}%`} aria-label="Member discount (%)" />
                    <input className="rq-input" name="capacity" inputMode="numeric" defaultValue={x.capacity ?? ""} placeholder={String(s.capacity)} aria-label="Capacity" />
                    <button className="rq-btn rq-btn--sm" type="submit">Save</button>
                    {changed ? <button className="rq-btn rq-btn--sm" type="submit" name="clear" value="1">Clear</button> : <span />}
                  </form>
                );
              })}
            </details>
          </section>
        ))}
      </main>
    </>
  );
}
