import { listPersonas } from "@/lib/personas";
import { currentPerson, devLoginEnabled } from "@/lib/session";
import { logInAs } from "../actions";
import { AppBar } from "../AppBar";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (!devLoginEnabled()) {
    return (
      <>
        <AppBar />
        <main className="page"><h1 className="rq-h display-lg">Sign-in is not set up yet.</h1></main>
      </>
    );
  }
  const [{ personas, source }, me] = await Promise.all([listPersonas(), currentPerson()]);

  return (
    <>
      <AppBar who={me ?? undefined} />
      <main className="page">
        <div className="page__head">
          <div>
            <div className="rq-label page__eyebrow">Development · log in as</div>
            <h1 className="rq-h display-lg">Who are you today?</h1>
          </div>
        </div>
        {error === "unknown" && <p className="rq-badge rq-badge--bad">That person isn&apos;t in this database.</p>}
        <div className="grid grid--3">
          {personas.map((p) => (
            <form key={`${p.firstName} ${p.lastName}`} action={logInAs}>
              <input type="hidden" name="personId" value={p.personId ?? ""} />
              <button
                type="submit"
                className={`rq-card persona${p.personId ? "" : " rq-card--locked"}${me?.id === p.personId ? " rq-card--selected" : ""}`}
                disabled={!p.personId}
              >
                <span className="rq-label">{p.label}</span>
                <span className="rq-card__title">{p.firstName} {p.lastName}</span>
                <span className="muted">{p.personId ? p.blurb : "Not in this database. Load the matching data first."}</span>
              </button>
            </form>
          ))}
        </div>
        <p className="muted section">
          {source === "private"
            ? "Using data/private/personas.json with the TeamSnap import (pnpm db:import)."
            : "Using the demo personas. Run pnpm db:seed if they show as missing."}{" "}
          No password: this page only exists in development.
        </p>
      </main>
    </>
  );
}
