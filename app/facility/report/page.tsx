import Link from "next/link";
import { reportableRooms } from "@/lib/facility-data";
import { organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { Insight, PageHead } from "../../ui";
import { reportAction } from "../actions";

export const dynamic = "force-dynamic";

/** Anyone at the club can report a problem. */
export default async function Report({ searchParams }: { searchParams: Promise<{ made?: string; error?: string }> }) {
  const me = await requirePerson();
  const q = await searchParams;
  const [org, rooms] = await Promise.all([organizationName(me.organizationId), reportableRooms(me.id)]);
  const made = Number(q.made) || 0;

  return (
    <>
      <AppBar who={me} />
      <main className="page">
        <PageHead eyebrow={`${org} · Facility`} title="Report a problem"
          sub="A leak, a broken light, a door that won't lock. It goes straight to the people who look after the building." />
        {made > 0 && (
          <div className="insights">
            <Insight tone="ok" icon="spark" eyebrow="Thanks" title={`Reported as work order #${made}`}
              text={<>You can follow it under <Link href="/account">Your reports</Link> on your Account.</>} />
          </div>
        )}
        {q.error && <div className="insights"><Insight tone="warn" icon="alert" eyebrow="Report" title="That didn't go through" text="Pick a room and say what's wrong." /></div>}
        <form action={reportAction} className="rq-card rq-stack fp-report">
          <input type="hidden" name="from" value="report" />
          <label className="rq-field"><span className="rq-field__label">Where</span>
            <select className="rq-input" name="space" required defaultValue="">
              <option value="" disabled>Pick a room</option>
              {[1, 2].map((f) => (
                <optgroup key={f} label={f === 1 ? "Ice level" : "Second floor"}>
                  {rooms.filter((r) => r.floor === f).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </optgroup>
              ))}
            </select></label>
          <label className="rq-field"><span className="rq-field__label">What&apos;s wrong</span><input className="rq-input" name="title" required maxLength={120} placeholder="Women's room sink leaking" /></label>
          <label className="rq-field"><span className="rq-field__label">Details (optional)</span><textarea className="rq-input" name="description" rows={4} maxLength={2000} /></label>
          <button className="rq-btn rq-btn--primary" type="submit">Report it</button>
        </form>
      </main>
    </>
  );
}
