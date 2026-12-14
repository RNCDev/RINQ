import Link from "next/link";
import { addDays, monthDay, nowLocal } from "@/lib/cal";
import { catalog, eligiblePeople, type Program } from "@/lib/commerce";
import { accounts, organizationName } from "@/lib/queries";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { Insight, PageHead, usd } from "../ui";
import { register } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  full: "That program is full. Pick another, or ask the front desk about the waitlist.",
  already: "They're already registered for that program.",
  who: "You can only register people in your own household.",
  gone: "That program isn't open for registration any more.",
  closed: "Registration for that program has closed.",
  paused: "Your house account is paused until the balance is paid. Pay it on the Account tab, then register.",
};

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ done?: string; who?: string; error?: string }> }) {
  const me = await requirePerson();
  const q = await searchParams;
  const { today } = nowLocal();
  const [org, programs, people, accts] = await Promise.all([organizationName(me.organizationId), catalog(me.organizationId, me.id), eligiblePeople(me.id), accounts(me.id)]);
  const done = q.done ? programs.find((p) => p.id === q.done) : undefined;
  const doneWho = people.find((p) => p.id === q.who);
  const lessons = programs.filter((p) => p.kind === "program_registration");
  const memberships = programs.filter((p) => p.kind === "membership");

  return (
    <>
      <AppBar who={me} current="register" />
      <main className="page" id="top">
        <PageHead eyebrow={`${org} · Register`} title="Programs and memberships"
          sub="The 2026–27 season. Demo prices: nothing is charged; the fee goes on your house account." />

        {(done || q.error) && (
          <div className="insights">
            {done && doneWho && (
              <Insight tone="ok" icon="spark" eyebrow="Registered" title={`${doneWho.firstName} is in ${done.name}`}
                text={accts.length ? `${usd(done.priceCents)} added to your house account.` : `${usd(done.priceCents)} is due at the front desk: you don't have a house account yet.`}
                action={accts.length ? <Link className="rq-btn" href="/account">See your account</Link> : undefined} />
            )}
            {q.error && <Insight tone="warn" icon="alert" eyebrow="Not registered" title={ERRORS[q.error] ?? "Something went wrong. Try again."} />}
          </div>
        )}

        {programs.length === 0 ? (
          <div className="rq-card"><span className="empty">Nothing is open for registration right now.</span></div>
        ) : (
          <>
            <section className="section" aria-labelledby="lessons">
              <div className="section__head"><h2 id="lessons" className="section__title">Lessons and programs</h2></div>
              <div className="grid grid--2">{lessons.map((p) => <ProgramCard key={p.id} p={p} people={people} today={today} />)}</div>
            </section>
            {memberships.length > 0 && (
              <section className="section" aria-labelledby="members">
                <div className="section__head"><h2 id="members" className="section__title">Memberships</h2></div>
                <div className="grid grid--2">{memberships.map((p) => <ProgramCard key={p.id} p={p} people={people} today={today} />)}</div>
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}

function ProgramCard({ p, people, today }: { p: Program; people: { id: string; firstName: string }[]; today: string }) {
  const left = p.capacity === null ? null : Math.max(0, p.capacity - p.taken);
  const full = left === 0;
  const closed = p.closes !== null && p.closes < today;
  const closingSoon = !closed && p.closes !== null && p.closes <= addDays(today, 7);
  const already = new Set(p.registered.map((r) => r.personId));
  // One membership covers the household: once someone holds it, nobody else is offered it.
  const open = p.kind === "membership" && already.size > 0 ? [] : people.filter((x) => !already.has(x.id));
  return (
    <form action={register} className="rq-card program">
      <input type="hidden" name="offeringId" value={p.id} />
      <div className="row">
        <div className="grow">
          <div className="persona__name">{p.name}</div>
          <div className="small muted">{[p.ages, p.description].filter(Boolean).join(" · ")}</div>
        </div>
        <span className="stat program__price">{usd(p.priceCents)}</span>
      </div>
      <div className="chips">
        {closed ? <span className="rq-badge">Closed</span> : full ? <span className="rq-badge rq-badge--bad">Full</span>
          : left !== null && <span className={`rq-badge${left <= 3 ? " rq-badge--warn" : ""}`}>{`${left} ${left === 1 ? "spot" : "spots"} left`}</span>}
        {p.closes && !closed && <span className={`rq-badge${closingSoon ? " rq-badge--warn" : ""}`}>{`Closes ${monthDay(p.closes)}`}</span>}
        {p.registered.map((r) => <span key={r.personId} className="rq-badge rq-badge--ok">{`${r.firstName} is registered`}</span>)}
      </div>
      {!full && !closed && open.length > 0 && (
        <div className="row program__go">
          <label className="rq-field grow">
            <span className="rq-field__label">Who</span>
            <select className="rq-input" name="personId" defaultValue={open[0].id}>
              {open.map((x) => <option key={x.id} value={x.id}>{x.firstName}</option>)}
            </select>
          </label>
          <button className="rq-btn rq-btn--primary" type="submit">Register</button>
        </div>
      )}
    </form>
  );
}
