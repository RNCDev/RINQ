import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sqlClient as sql } from "@/db/client";
import { DEMO_COOKIE, demoCredentials, demoGateOn, demoToken, safeNext, sameText } from "@/lib/demo-gate";
import { EnterForm } from "./EnterForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "RINQ · Wissahickon Skating Club demo" };

async function signedIn() {
  if (!demoGateOn()) return true;
  const creds = demoCredentials();
  const cookie = (await cookies()).get(DEMO_COOKIE)?.value;
  return Boolean(creds && cookie && sameText(cookie, await demoToken(creds)));
}

/** Counts only, so nothing personal shows before sign-in. */
async function clubNumbers() {
  try {
    const [row] = await sql<{ people: number; teams: number; sessions: number }[]>`
      select (select count(*)::int from person) as people,
             (select count(*)::int from person_group where kind = 'team') as teams,
             (select count(*)::int from scheduled_session where status <> 'cancelled') as sessions`;
    return row;
  } catch {
    return null;
  }
}

export default async function Welcome({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await signedIn()) redirect(next);
  const n = await clubNumbers();
  const fmt = (v: number) => v.toLocaleString("en-US");

  return (
    <main className="welcome">
      <img className="welcome__photo" src="/hero/wsc-rink.jpg" alt="The ice at Wissahickon Skating Club, seen from behind the boards" />
      <div className="welcome__shade" aria-hidden="true" />
      <div className="welcome__body">
        <div className="welcome__brand">
          <span className="welcome__logo">RINQ</span>
          <span className="welcome__for">for Wissahickon Skating Club</span>
        </div>
        <div className="welcome__pitch">
          <p className="welcome__eyebrow">Chestnut Hill, Philadelphia · on ice since 1956</p>
          <h1 className="welcome__title">The whole rink, in one place.</h1>
          <p className="welcome__sub">
            Ice time, teams, households and open skates, for the people who run the club and the families who skate here.
          </p>
        </div>
        <EnterForm next={next} />
        {n && (
          <dl className="welcome__stats">
            <div><dt>Skaters and families</dt><dd>{fmt(n.people)}</dd></div>
            <div><dt>Teams</dt><dd>{fmt(n.teams)}</dd></div>
            <div><dt>Sessions this season</dt><dd>{fmt(n.sessions)}</dd></div>
          </dl>
        )}
      </div>
      <p className="welcome__credit">
        Photo: <a href="https://commons.wikimedia.org/wiki/File:Wissahickon_Skating_Club_interior.jpg">Peetlesnumber1</a>,{" "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, via Wikimedia Commons
      </p>
    </main>
  );
}
