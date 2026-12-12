import Link from "next/link";
import { listPersonas } from "@/lib/personas";
import { currentPerson, devLoginEnabled } from "@/lib/session";
import { logInAs } from "../actions";
import { AppBar } from "../AppBar";
import { Avatar, Icon, PageHead } from "../ui";

export const dynamic = "force-dynamic";

const COLORS = ["blue", "orange", "pink", "teal", "violet"];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (!devLoginEnabled()) {
    return (
      <>
        <AppBar current="login" />
        <main className="page"><PageHead eyebrow="Log in" title="Sign-in is not set up yet." /></main>
      </>
    );
  }
  const [{ personas, source }, me] = await Promise.all([listPersonas(), currentPerson()]);

  return (
    <>
      <AppBar who={me ?? undefined} current="login" />
      <main className="page">
        <PageHead eyebrow="Demo · log in as" title="Who are you today?"
          sub="Pick a person to see RINQ the way they do: the club office, a player who runs a team, or a parent with kids on the ice." />
        {error === "unknown" && <p className="formerror" role="alert">That person isn&apos;t in this database.</p>}
        <div className="grid grid--2">
          {personas.map((p, i) => (
            <form key={`${p.firstName} ${p.lastName}`} action={logInAs}>
              <input type="hidden" name="personId" value={p.personId ?? ""} />
              <button
                type="submit"
                className={`rq-card persona${p.personId ? " rq-card--link" : " rq-card--locked"}${me?.id === p.personId ? " rq-card--selected" : ""}`}
                disabled={!p.personId}
              >
                <span className="row">
                  <Avatar first={p.firstName} last={p.lastName} color={COLORS[i % COLORS.length]} />
                  <span className="grow">
                    <span className="rq-label" style={{ display: "block" }}>{p.label}{me?.id === p.personId ? " · signed in" : ""}</span>
                    <span className="persona__name">{p.firstName} {p.lastName}</span>
                  </span>
                </span>
                <span className="muted">{p.personId ? p.blurb : "Not in this database. Load the matching data first."}</span>
              </button>
            </form>
          ))}
          <Link href="/signup" className="rq-card persona persona--new rq-card--link">
            <span className="row">
              <span className="rq-iconchip rq-iconchip--ok"><Icon name="users" /></span>
              <span className="grow">
                <span className="rq-label" style={{ display: "block" }}>New here</span>
                <span className="persona__name">Create an account</span>
              </span>
            </span>
            <span className="muted">Set up yourself and your household, then come straight in.</span>
          </Link>
        </div>
        {process.env.NODE_ENV !== "production" && <p className="small muted">
          {source === "private"
            ? "Using data/private/personas.json with the TeamSnap import (pnpm db:import)."
            : "Using the demo personas. Run pnpm db:seed if they show as missing."}
        </p>}
      </main>
    </>
  );
}
