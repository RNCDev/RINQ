import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { sqlClient as sql } from "@/db/client";
import { addDays, clock, colorOf, timeSpan, mondayOf, nowLocal, relativeDay, sheetPart, shortTitle, WEEKDAYS_LONG, weekdayOf, monthDay } from "@/lib/cal";
import { DEMO_COOKIE, demoCredentials, demoGateOn, demoToken, safeNext, sameText } from "@/lib/demo-gate";
import { teamWeek, type CalSession } from "@/lib/schedule";
import { NEWS, nextPublicSkate } from "@/lib/club";
import { clubOrgId, nextPublicSkateFromDb } from "@/lib/public-skating";
import { leaveDemo } from "./actions";
import { EnterForm } from "./welcome/EnterForm";
import { NewsTicker } from "./welcome/NewsTicker";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "RINQ · Wissahickon Skating Club demo" };

async function signedIn() {
  if (!demoGateOn()) return true;
  const creds = demoCredentials();
  const cookie = (await cookies()).get(DEMO_COOKIE)?.value;
  return Boolean(creds && cookie && sameText(cookie, await demoToken(creds)));
}

/** The club's ice plan for today and tomorrow: nothing about a person shows before sign-in. */
async function rinkPreview() {
  try {
    const [row] = await sql<{ org: string }[]>`select id as org from organization order by created_at limit 1`;
    if (!row?.org) return null;
    const { today, minute } = nowLocal();
    const tomorrow = addDays(today, 1);
    const monday = mondayOf(today);
    const weeks = mondayOf(tomorrow) === monday ? [monday] : [monday, mondayOf(tomorrow)];
    const all = (await Promise.all(weeks.map((m) => teamWeek(row.org, m, null)))).flat()
      .filter((s) => s.status !== "cancelled" && (s.day === today || s.day === tomorrow))
      .sort((a, b) => a.day.localeCompare(b.day) || a.startMin - b.startMin);
    return {
      today,
      minute,
      days: [today, tomorrow].map((day) => ({ day, sessions: all.filter((s) => s.day === day) })),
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

type Preview = NonNullable<Awaited<ReturnType<typeof rinkPreview>>>;

/** Today's and tomorrow's ice, as a list. */
function IcePlan({ r }: { r: Preview }) {
  return (
    <section className="plan" aria-label="Today and tomorrow at the rink">
      <div className="plan__scroll">
        {r.days.map((d, i) => (
          <div key={d.day} className={`plan__day plan__day--${i === 0 ? "today" : "tomorrow"}`}>
            <h2 className="plan__head">
              <span>{relativeDay(d.day, r.today)}</span>
              <span className="plan__date">{WEEKDAYS_LONG[weekdayOf(d.day)]}, {monthDay(d.day)}</span>
            </h2>
            {d.sessions.length === 0 ? (
              <p className="plan__none">No ice booked.</p>
            ) : (
              <ul className="plan__list">
                {d.sessions.map((s) => {
                  const part = sheetPart(s.space);
                  const done = d.day === r.today && s.endMin <= r.minute;
                  const now = d.day === r.today && s.startMin <= r.minute && s.endMin > r.minute;
                  return (
                    <li key={s.id} className={`plan__row prog--${colorOf(s.division)}${done ? " is-done" : ""}${now ? " is-now" : ""}`}>
                      <span className="plan__time">{clock(s.startMin)}</span>
                      <span className="plan__what">
                        <strong>{label(s)}</strong>
                        <span>{part === "full" ? "Full sheet" : `${part === "east" ? "East" : "West"} half`}{now ? ", on the ice now" : ""}{s.status === "tentative" ? ", tentative" : ""}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export default async function Welcome({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  // The hero is also the club's public front page, so it shows to everyone; signed-in visitors get a way in instead of the form.
  const inside = await signedIn();
  const r = await rinkPreview();
  const { today, minute } = nowLocal();
  const org = await clubOrgId();
  const skate = inside && org ? await nextPublicSkateFromDb(org, today, minute) : nextPublicSkate(today, minute);
  const news = NEWS.slice(0, 5).map((n) => ({ slug: n.slug, title: n.title, tag: n.tag, when: monthDay(n.date) }));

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

      <aside className="side" data-theme="night">
        <header className="side__club">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="side__seal" src="/brand/wsc-seal.png" alt="Wissahickon Skating Club seal" width={180} height={180} />
          <div className="side__name">
            <p className="side__title">Wissahickon Skating Club</p>
            <p className="side__place">Chestnut Hill <span className="side__star" aria-hidden="true">★</span><span className="sr-only">, since</span> 1956</p>
            <Link href="/about" className="side__more">About the club →</Link>
          </div>
        </header>

        <div className="side__body">
          {skate && (
            <Link href={`/calendar${skate.day === today ? "" : `?start=${skate.day}`}`} className="side__next">
              <span className="side__label">Next public skate</span>
              <span className="side__nextday">{relativeDay(skate.day, today)}<span className="side__nextdate">, {monthDay(skate.day)}</span></span>
              <span className="side__nexttime">{timeSpan(skate.startMin, skate.endMin)} · {inside ? "buy online or at the door" : "tickets at the door"}</span>
              <span className="side__arrow" aria-hidden="true">→</span>
            </Link>
          )}
          <NewsTicker items={news} />
          {r && <IcePlan r={r} />}
        </div>

        <nav className="side__actions" aria-label="Support the club">
          <Link href="/donate" className="rq-btn side__donate">Donate</Link>
          <Link href="/calendar#book" className="rq-btn side__ghost">Book a party</Link>
        </nav>
      </aside>

      <div className="welcome__enter">
        {inside ? (
          <div className="rq-card enter">
            <div>
              <h2 className="enter__title">You&apos;re signed in</h2>
              <p className="small muted">Pick up where you left off, or look around the club&apos;s public pages.</p>
            </div>
            <Link className="rq-btn rq-btn--primary enter__go" href={next}>Continue to the demo</Link>
            <form action={leaveDemo}><button className="rq-btn rq-btn--quiet enter__go" type="submit">Leave the demo</button></form>
          </div>
        ) : (
          <EnterForm next={next} />
        )}
      </div>

    </main>
  );
}
