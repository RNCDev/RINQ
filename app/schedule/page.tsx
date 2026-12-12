import Link from "next/link";
import { organizationName } from "@/lib/queries";
import { myWeek, scheduledTeams, teamBlocks, teamWeek, type CalSession } from "@/lib/schedule";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../AppBar";
import { toggleSignup } from "./actions";
import { TeamPicker } from "./TeamPicker";

export const dynamic = "force-dynamic";

const TZ = "America/New_York";
const DAY = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const todayLocal = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
/** The Monday on or before a YYYY-MM-DD date. */
const mondayOf = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return iso(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY));
};
const addDays = (ymd: string, n: number) => iso(new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * DAY));
const dayLabel = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return { weekday: WEEKDAYS[d.getUTCDay()], date: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) };
};
const clock = (min: number, withMeridiem = true) => {
  const h = Math.floor(min / 60), m = min % 60;
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, "0")}${withMeridiem ? (h < 12 ? " am" : " pm") : ""}`;
};
const span = (a: number, b: number) => (a < 720) === (b < 720) ? `${clock(a, false)}–${clock(b)}` : `${clock(a)}–${clock(b)}`;
const hhmm = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

/** Colour by division (program colour tokens from the design system). */
const COLORS: [RegExp, string, string][] = [
  [/mite/i, "teal", "Mite 8U"], [/squirt/i, "blue", "Squirt 10U"], [/peewee/i, "violet", "PeeWee 12U"],
  [/bantam/i, "orange", "Bantam 14U"], [/midget/i, "pink", "Midget 16U–18U"],
];
const colorOf = (s: Pick<CalSession, "division">) => COLORS.find(([re]) => re.test(s.division ?? ""))?.[1] ?? "slate";

type Search = { view?: string; week?: string; team?: string };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requirePerson();
  const q = await searchParams;
  const view = q.view === "team" ? "team" : "my";
  const today = todayLocal();
  const monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(q.week ?? "") && !isNaN(Date.parse(q.week!)) ? q.week! : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const [org, teams] = await Promise.all([organizationName(me.organizationId), scheduledTeams(me.organizationId, me.id)]);
  const teamParam = q.team === "all" ? null : teams.find((t) => t.id === q.team)?.id;
  const teamId = view === "team" ? (teamParam !== undefined ? teamParam : teams.find((t) => t.mine)?.id ?? null) : null;
  const team = teams.find((t) => t.id === teamId) ?? null;

  const [sessions, blocks] = await Promise.all([
    view === "my" ? myWeek(me.id, me.organizationId, monday) : teamWeek(me.organizationId, monday, teamId),
    teamId ? teamBlocks(teamId) : Promise.resolve([]),
  ]);

  const href = (o: Partial<Search>) => {
    const p = new URLSearchParams({ view, week: monday, ...(view === "team" ? { team: teamId ?? "all" } : {}), ...o });
    return `/schedule?${p}`;
  };
  const live = sessions.filter((s) => s.status !== "cancelled");
  const hours = live.reduce((n, s) => n + (s.endMin - s.startMin), 0) / 60;
  const first = dayLabel(days[0]), last = dayLabel(days[6]);

  return (
    <>
      <AppBar who={me} current="schedule" />
      <main className="page">
        <div className="page__head">
          <div>
            <div className="rq-label page__eyebrow">{org} · Schedule</div>
            <h1 className="rq-h display-lg">
              {view === "my" ? "My week" : team ? team.name : "Whole rink"}
            </h1>
            <p className="muted" style={{ margin: "var(--space-2) 0 0" }}>
              {first.date} – {last.date}{" · "}
              {live.length} {live.length === 1 ? "session" : "sessions"}, {hours.toLocaleString("en-US", { maximumFractionDigits: 1 })} h of ice
              {sessions.length > live.length && ` · ${sessions.length - live.length} cancelled`}
            </p>
          </div>
          <nav className="weeknav" aria-label="Week">
            <Link className="rq-btn rq-btn--quiet rq-btn--sm" href={href({ week: addDays(monday, -7) })}>← Previous</Link>
            <Link className="rq-btn rq-btn--quiet rq-btn--sm" href={href({ week: mondayOf(today) })} aria-disabled={monday === mondayOf(today) || undefined}>This week</Link>
            <Link className="rq-btn rq-btn--quiet rq-btn--sm" href={href({ week: addDays(monday, 7) })}>Next →</Link>
          </nav>
        </div>

        <div className="rq-tabs" role="tablist">
          <Link role="tab" className="rq-tab" aria-selected={view === "my"} href={`/schedule?${new URLSearchParams({ view: "my", week: monday })}`}>My week</Link>
          <Link role="tab" className="rq-tab" aria-selected={view === "team"} href={`/schedule?${new URLSearchParams({ view: "team", week: monday })}`}>By team</Link>
        </div>

        {view === "team" && (
          <div className="teambar">
            <TeamPicker teams={teams} value={teamId ?? "all"} week={monday} />
            {blocks.length > 0 && (
              <div className="blocks">
                <span className="rq-label">Weekly ice</span>
                {blocks.map((b, i) => (
                  <span key={i} className="blocks__item">
                    <strong>{WEEKDAYS[b.weekday]}</strong> {span(hhmm(b.start), hhmm(b.end))} · {b.space.replace(/^Main rink, /, "")}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {view === "my" && sessions.length === 0 && (
          <p className="muted" style={{ marginTop: "var(--space-5)" }}>
            Nothing on your calendar this week: you, your family and your teams have no ice.{" "}
            <Link href={`/schedule?${new URLSearchParams({ view: "team", week: monday })}`}>See the whole rink</Link>.
          </p>
        )}

        <div className="week" role="region" aria-label={`Week of ${first.date}`}>
          {days.map((d) => {
            const label = dayLabel(d);
            const list = sessions.filter((s) => s.day === d);
            return (
              <section key={d} className={`week__day${d === today ? " week__day--today" : ""}`} aria-label={`${label.weekday} ${label.date}`}>
                <header className="week__head">
                  <span className="rq-label">{label.weekday}</span>
                  <span className="week__date">{label.date}</span>
                  {d === today && <span className="rq-badge rq-badge--ok">Today</span>}
                </header>
                <div className="week__list">
                  {list.length === 0 && <span className="empty">No ice</span>}
                  {list.map((s) => <Event key={s.id} s={s} view={view} showTeam={view === "my" || !teamId} />)}
                </div>
              </section>
            );
          })}
        </div>

        <div className="legend" aria-label="Colour key">
          {COLORS.map(([, c, name]) => <span key={c} className="legend__item"><i className={`legend__swatch rq-event--${c}`} />{name}</span>)}
          <span className="legend__item"><i className="legend__swatch rq-event--slate" />Senior and adult</span>
          <span className="legend__item"><i className="legend__swatch legend__swatch--tentative" />Tentative: needs sign-ups</span>
        </div>
        <p className="empty" style={{ marginTop: "var(--space-4)" }}>
          Ice times are a generated sample plan: TeamSnap gave us rosters, not ice.
        </p>
      </main>
    </>
  );
}

function whyText(why: string[]) {
  const out = why.map((w) => (w === "you" ? "You" : w === "manage" ? "You manage" : `For ${w}`));
  return out.join(" · ");
}

function Event({ s, view, showTeam }: { s: CalSession; view: "my" | "team"; showTeam: boolean }) {
  const shared = s.kind === "shared";
  const cls = [
    "rq-event", `rq-event--${colorOf(s)}`,
    s.status === "tentative" && "rq-event--tentative",
    s.past && "cal-past", s.status === "cancelled" && "cal-cancelled",
  ].filter(Boolean).join(" ");
  const signable = view === "my" && shared && !s.past && (s.status === "tentative" || s.status === "confirmed") && s.why.includes("you");
  return (
    <article className={cls}>
      <div className="rq-event__time">{span(s.startMin, s.endMin)}</div>
      <div className="rq-event__title">{showTeam ? s.title : s.title.replace(/^.* (practice|league game)$/, (_, k: string) => k[0].toUpperCase() + k.slice(1))}</div>
      <div className="cal-meta">{s.space.replace(/^Main rink, /, "")}</div>
      {view === "my" && s.why.length > 0 && <div className="cal-meta cal-why">{whyText(s.why)}</div>}
      {s.status === "cancelled" && <div className="cal-meta"><strong>Cancelled</strong>{s.cancelledReason ? `: ${s.cancelledReason}` : ""}</div>}
      {shared && s.status !== "cancelled" && (
        <div className="cal-meta">
          {s.signups} signed up (needs {s.minSignups}) · {s.hosts >= s.minHosts ? "host set" : "needs a host"}
          {s.status === "tentative" && !s.past && <><br /><strong>Tentative</strong></>}
        </div>
      )}
      {signable && (
        <div className="cal-actions">
          <form action={toggleSignup}>
            <input type="hidden" name="sessionId" value={s.id} />
            <button className={`rq-btn rq-btn--sm${s.mine.participant ? " rq-btn--quiet" : " rq-btn--primary"}`} type="submit">
              {s.mine.participant ? "Drop out" : "Sign up"}
            </button>
          </form>
          {(s.hosts < s.minHosts || s.mine.host) && (
            <form action={toggleSignup}>
              <input type="hidden" name="sessionId" value={s.id} />
              <input type="hidden" name="role" value="host" />
              <button className="rq-btn rq-btn--sm rq-btn--quiet" type="submit">{s.mine.host ? "Stop hosting" : "Host"}</button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}
