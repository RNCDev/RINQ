/** Date, time and colour helpers shared by the home page and the schedule. Dates are local YYYY-MM-DD strings. */
export const TZ = "America/New_York";
const DAY = 86_400_000;
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

/** Local date and minutes after midnight, right now, at the club. */
export function nowLocal() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).map((p) => [p.type, p.value]),
  );
  return { today: `${parts.year}-${parts.month}-${parts.day}`, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}
export const mondayOf = (ymd: string) => { const d = utc(ymd); return iso(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY)); };
export const addDays = (ymd: string, n: number) => iso(new Date(utc(ymd).getTime() + n * DAY));
export const weekdayOf = (ymd: string) => utc(ymd).getUTCDay();
export const dayNum = (ymd: string) => utc(ymd).getUTCDate();
export const monthDay = (ymd: string) => utc(ymd).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const isValidYmd = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

/** "Dec 7 – 13, 2026" or "Dec 28 – Jan 3, 2027". */
export function weekRange(monday: string) {
  const a = utc(monday), b = utc(addDays(monday, 6));
  const m = (d: Date) => d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${m(a)} ${a.getUTCDate()} – ${b.getUTCDate()}, ${b.getUTCFullYear()}`
    : `${m(a)} ${a.getUTCDate()} – ${m(b)} ${b.getUTCDate()}, ${b.getUTCFullYear()}`;
}

/** "Today", "Tomorrow", "Thursday", or "Dec 24". */
export function relativeDay(ymd: string, today: string) {
  if (ymd === today) return "Today";
  if (ymd === addDays(today, 1)) return "Tomorrow";
  if (ymd > today && ymd < addDays(today, 7)) return WEEKDAYS_LONG[weekdayOf(ymd)];
  return monthDay(ymd);
}

export const clock = (min: number, withMeridiem = true) => {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}${withMeridiem ? (h < 12 ? " am" : " pm") : ""}`;
};
export const timeSpan = (a: number, b: number) => ((a < 720) === (b < 720) ? `${clock(a, false)}–${clock(b)}` : `${clock(a)}–${clock(b)}`);
export const hourLabel = (h: number) => (h === 12 ? "Noon" : `${((h + 11) % 12) + 1} ${h < 12 ? "am" : "pm"}`);
export const hhmm = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

/** Division colours (the design system's program colour tokens). */
export const DIVISION_COLORS: { match: RegExp; color: string; name: string }[] = [
  { match: /mite/i, color: "teal", name: "Mite" },
  { match: /squirt/i, color: "blue", name: "Squirt" },
  { match: /peewee/i, color: "violet", name: "PeeWee" },
  { match: /bantam/i, color: "orange", name: "Bantam" },
  { match: /midget/i, color: "pink", name: "Midget" },
];
export const colorOf = (division: string | null | undefined) =>
  DIVISION_COLORS.find((d) => d.match.test(division ?? ""))?.color ?? "slate";

/** Which part of the sheet a space is: the whole rink, or its east or west half. */
export const sheetPart = (space: string): "full" | "east" | "west" =>
  /east half/i.test(space) ? "east" : /west half/i.test(space) ? "west" : "full";

/** Short session name: drop the season tag and the trailing kind ("practice"). */
export const shortTitle = (title: string) =>
  title.replace(/\s*\('\d\d\s*-\s*'\d\d\)/g, "").replace(/\s+'\d\d\s*-\s*'\d\d/g, "").replace(/ (practice|league game)$/, "").trim();
