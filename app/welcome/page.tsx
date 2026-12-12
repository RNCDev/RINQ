import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sqlClient as sql } from "@/db/client";
import { addDays, clock, colorOf, mondayOf, nowLocal, relativeDay, sheetPart, shortTitle } from "@/lib/cal";
import { DEMO_COOKIE, demoCredentials, demoGateOn, demoToken, safeNext, sameText } from "@/lib/demo-gate";
import { teamWeek, type CalSession } from "@/lib/schedule";
import { EnterForm } from "./EnterForm";
import { Icon } from "../ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "RINQ · Wissahickon Skating Club demo" };

async function signedIn() {
  if (!demoGateOn()) return true;
  const creds = demoCredentials();
  const cookie = (await cookies()).get(DEMO_COOKIE)?.value;
  return Boolean(creds && cookie && sameText(cookie, await demoToken(creds)));
}

/** Counts and the club's ice plan only: nothing about a person shows before sign-in. */
async function rinkPreview() {
  try {
    const [row] = await sql<{ org: string; people: number; teams: number; households: number }[]>`
      select (select id from organization order by created_at limit 1) as org,
             (select count(*)::int from person) as people,
             (select count(*)::int from person_group where kind = 'team') as teams,
             (select count(*)::int from household) as households`;
    if (!row?.org) return null;
    const { today, minute } = nowLocal();
    const monday = mondayOf(today);
    const [thisWeek, nextWeek] = await Promise.all([teamWeek(row.org, monday, null), teamWeek(row.org, addDays(monday, 7), null)]);
    const live = (s: CalSession) => s.status !== "cancelled" && (s.day > today || (s.day === today && s.endMin > minute));
    const upcoming = [...thisWeek, ...nextWeek].filter(live);
    const week = upcoming.filter((s) => s.day < addDays(today, 7));
    return {
      ...row,
      today,
      next: upcoming.slice(0, 3),
      weekCount: week.length,
      needHost: week.filter((s) => s.minHosts > s.hosts).length,
    };
  } catch {
    return null;
  }
}

/**
 * Public screen, before sign-in: team names can hold a coach's or player's name, so keep
 * only words known to be safe (ages, levels, colours, programme words) and drop the rest.
 */
const SAFE = new Set(["aa", "a", "b", "c", "ot", "red", "white", "blue", "advanced", "intermediate", "cross", "half", "full",
  "ice", "senior", "mixed", "skates", "skate", "adult", "hockey", "clinic", "learn", "to", "play", "open", "public"]);
const label = (s: CalSession) => {
  const words = shortTitle(s.title).replace(/\s*\([^)]*\)/g, "").split(/\s+/)
    .filter((w) => /^\d+U?$/i.test(w) || SAFE.has(w.toLowerCase()))
    .map((w) => (/^\d+$/.test(w) ? `${w}U` : w));
  const t = words.join(" ") || "Ice time";
  return /league game$/i.test(s.title) ? `${t} · game` : t;
};

export default async function Welcome({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await signedIn()) redirect(next);
  const r = await rinkPreview();
  const fmt = (v: number) => v.toLocaleString("en-US");

  return (
    <main className="welcome">
      <div className="hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="hero__img" src="/hero/wsc-rink-illustrated-bond.jpg" alt="An illustrated, empty Wissahickon rink at dusk, warm light through the far windows" />
        <div className="hero__shade" aria-hidden="true" />
        <p className="hero__credit">
          Illustration adapted from a photo by{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Wissahickon_Skating_Club_interior.jpg">Peetlesnumber1</a>,{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
        </p>
      </div>
      <div className="welcome__body">
        <div className="welcome__rink" aria-hidden="true" />
        <div className="welcome__club">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="welcome__seal" src="/brand/wsc-seal.png" alt="Wissahickon Skating Club, established 1956" width={120} height={120} />
          <p className="welcome__place">Chestnut Hill, PA</p>
        </div>
        <EnterForm next={next} />
        <div className="welcome__for">
          <span className="welcome__label">Built for</span>
          <ul className="welcome__roles">
            <li><Icon name="shield" size={16} /> Club office</li>
            <li><Icon name="users" size={16} /> Team managers</li>
            <li><Icon name="car" size={16} /> Families</li>
          </ul>
        </div>
        {r && (
          <dl className="welcome__stats">
            <div><dt>Skaters and families</dt><dd>{fmt(r.people)}</dd></div>
            <div><dt>Households</dt><dd>{fmt(r.households)}</dd></div>
            <div><dt>Teams</dt><dd>{fmt(r.teams)}</dd></div>
          </dl>
        )}
      </div>

      {r && r.next.length > 0 && (
        <aside className="glimpse" aria-label="Coming up at the rink">
          <div className="glimpse__head">
            <span className="glimpse__live" aria-hidden="true" />
            <span className="glimpse__eyebrow">Live from the ice plan</span>
          </div>
          <p className="glimpse__title">
            {r.weekCount} sessions in the next 7 days
            {r.needHost > 0 && <span className="glimpse__warn"> · {r.needHost} need{r.needHost === 1 ? "s" : ""} a host</span>}
          </p>
          <ul className="glimpse__list">
            {r.next.map((s) => {
              const open = s.minSignups > 0;
              const pct = open ? Math.min(100, Math.round((s.signups / s.minSignups) * 100)) : 0;
              const part = sheetPart(s.space);
              return (
                <li key={s.id} className="glimpse__row">
                  <span className={`glimpse__bar glimpse__bar--${colorOf(s.division)}`} aria-hidden="true" />
                  <span className="glimpse__when">
                    <strong>{relativeDay(s.day, r.today)}</strong>
                    <span>{clock(s.startMin)}</span>
                  </span>
                  <span className="glimpse__what">
                    <strong>{label(s)}</strong>
                    <span>{part === "full" ? "Full sheet" : `${part === "east" ? "East" : "West"} half`}{s.status === "tentative" ? " · tentative" : ""}</span>
                  </span>
                  {open && (
                    <span className="rq-ring-wrap glimpse__ring" title={`${s.signups} of ${s.minSignups} signed up`}>
                      <span className="rq-ring" style={{ ["--value" as string]: pct }} />
                      <span className="rq-ring__count">{s.signups}/{s.minSignups}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </aside>
      )}
    </main>
  );
}
