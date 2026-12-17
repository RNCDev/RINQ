import Link from "next/link";
import { tryThis } from "@/lib/nav";
import { holdingsOf } from "@/lib/rbac";
import { listPersonas } from "@/lib/personas";
import { kids, managedTeams } from "@/lib/queries";
import { currentPerson, devLoginEnabled } from "@/lib/session";
import { demoReloadAllowed } from "@/lib/demo-data";
import { logInAs, resetDemo } from "../actions";
import { AppBar } from "../AppBar";
import { Avatar, Icon, PageHead } from "../ui";

export const dynamic = "force-dynamic";

const COLORS = ["blue", "orange", "pink", "teal", "violet"];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string }> }) {
  const { error, reset } = await searchParams;
  if (!devLoginEnabled()) {
    return (
      <>
        <AppBar current="login" />
        <main className="page"><PageHead eyebrow="Log in" title="Sign-in is not set up yet." /></main>
      </>
    );
  }
  const [{ personas, source }, me, canReset] = await Promise.all([listPersonas(), currentPerson(), demoReloadAllowed()]);
  // One "try this" line per persona, from their roles, for board members exploring alone.
  // One roles query and one kids query per persona; teams only for those who may run one. Personas go one at a time
  // so this page never takes the whole connection pool from everyone else.
  const hints = new Map<string, string>();
  for (const p of personas) {
    if (!p.personId) continue;
    const id = p.personId;
    const [held, k] = await Promise.all([holdingsOf(id, ["roles.manage", "club.view", "team.manage"]), kids(id)]);
    const manages = held.get("team.manage")!.length > 0 && (await managedTeams(id)).length > 0;
    hints.set(id, tryThis({ admin: held.get("roles.manage")!.includes(null), staff: held.get("club.view")!.includes(null), hasKids: k.length > 0, manages }).title);
  }

  return (
    <>
      <AppBar who={me ?? undefined} current="login" />
      <main className="page">
        <PageHead eyebrow="Demo · log in as" title="Pick a User Profile"
          sub="Pick a person to see RINQ the way they do: the club office, a player who runs a team, or a parent with kids on the ice." />
        {error === "unknown" && <p className="formerror" role="alert">That person isn&apos;t in this database.</p>}
        {error === "reset" && <p className="formerror" role="alert">The demo can&apos;t be reset on this server.</p>}
        {error === "resetfailed" && <p className="formerror" role="alert">The demo reset didn&apos;t finish. Try it again in a moment.</p>}
        {reset === "1" && <p className="small" role="status">The demo is back to how it started: registrations, payments and role changes made since are gone.</p>}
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
                {p.personId && hints.get(p.personId) && <span className="small persona__try">{`Try: ${hints.get(p.personId)}`}</span>}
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
        {canReset && (
          <form action={resetDemo} className="row">
            <button className="rq-btn rq-btn--sm" type="submit">Reset the demo</button>
            <span className="small muted">Someone else may have tried things first. This puts programs, registrations and balances back to the start.</span>
          </form>
        )}
        {process.env.NODE_ENV !== "production" && <p className="small muted">
          {source === "private"
            ? "Using data/private/personas.json with the TeamSnap import (pnpm db:import)."
            : "Using the demo personas. Run pnpm db:seed if they show as missing."}
        </p>}
      </main>
    </>
  );
}
