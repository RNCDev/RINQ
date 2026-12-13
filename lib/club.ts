/**
 * Public content for the Wissahickon Skating Club preview site, taken from wissskating.com
 * (December 2026). Plain data, no database: the news, events and schedules here are what the
 * club's WordPress site publishes today. When the Club tab lets staff post news, this moves
 * into the database.
 */
import { addDays, weekdayOf } from "./cal";

export const CLUB = {
  name: "Wissahickon Skating Club",
  short: "WSC",
  founded: 1956,
  street: "550 West Willow Grove Avenue",
  city: "Philadelphia, PA 19118",
  phone: "(215) 247-1759",
  tel: "+12152471759",
  email: "connect@wissskating.com",
  mapUrl: "https://www.google.com/maps/search/?api=1&query=Wissahickon+Skating+Club+550+W+Willow+Grove+Ave+Philadelphia+PA+19118",
  source: "https://www.wissskating.com",
};

/** Who to ask, as listed on the club's Contact Us page. */
export const CONTACTS = [
  { topic: "General questions", who: "Front desk", phone: "(215) 247-1759", email: "connect@wissskating.com" },
  { topic: "Birthday parties & ice rentals", who: "Jon Buehler, General Manager", phone: "(215) 247-1759 ext. 101", email: "jonb@wissskating.com" },
  { topic: "Group lessons, figure skating, Learn to Play", who: "Lisa Abramowitz, Registration & Membership", phone: "(215) 247-1759 ext. 111", email: "lisaa@wissskating.com" },
  { topic: "Membership", who: "Lisa Abramowitz", phone: "(215) 247-1759 ext. 111", email: "lisaa@wissskating.com" },
  { topic: "Hockey programs", who: "Wally Muehlbronner, Director of Hockey", email: "muehlbronnerw@lschs.org" },
  { topic: "Pro shop", who: "Xavier Lofton, Pro Shop Manager", phone: "(215) 247-1759 ext. 105", email: "xavierl@wissskating.com" },
];

export type NewsItem = {
  slug: string;
  date: string; // YYYY-MM-DD, when the club posted it
  title: string;
  summary: string;
  body: string[];
  facts?: [string, string][];
  link?: { href: string; text: string };
  image?: string;
  tag: "Public" | "Members" | "Club";
};

export const NEWS: NewsItem[] = [
  {
    slug: "golf-classic-2027",
    date: "2026-12-09",
    tag: "Club",
    title: "2027 WSC Golf Classic: save the date",
    summary: "Monday, April 12 at North Hills Country Club. Registration and sponsorships open in January.",
    body: [
      "Mark your calendars for our annual WSC Golf Classic at beautiful North Hills Country Club. Enjoy a day of golf, camaraderie and fun with fellow club members and friends.",
      "Individual golfer and foursome registrations, as well as sponsorship opportunities, open in January. More details to follow.",
    ],
    facts: [["Registration & breakfast", "9:30 am"], ["Golf", "11:00 am – 4:00 pm"], ["Happy hour", "4:00 pm"], ["Dinner", "5:00 pm"]],
  },
  {
    slug: "winter-holidays-2026",
    date: "2026-12-08",
    tag: "Public",
    title: "Winter holiday public skating, December 26–31",
    summary: "Extra afternoon public skates every day from December 26 to 31, 12:30–2:30 pm, at holiday prices.",
    body: [
      "Come skate with us during the winter holidays. We've added an afternoon public session every day from December 26 through December 31, open to the public and to club members.",
      "Club members also have special holiday programming that week: see the club member holiday schedule.",
      "Birthday parties can be booked during any holiday session.",
    ],
    facts: [["When", "Dec 26 – 31, 12:30 – 2:30 pm"], ["Admission", "$8"], ["Skate rental", "$4"], ["Under 4", "Free"]],
    link: { href: "https://www.wissskating.com/wp-content/uploads/2026/12/2026_WSC_Club_Winter_Holiday_Schedule.pdf", text: "Club member winter holiday schedule (PDF)" },
    image: "/club/public-skating.jpg",
  },
  {
    slug: "phase-ii-capital-campaign",
    date: "2026-11-16",
    tag: "Club",
    title: "Help build our future: the Phase II Capital Campaign",
    summary: "The final phase of our renovation replaces the rear locker room building. The goal is $1.5 million.",
    body: [
      "The WSC Board of Directors has approved a capital campaign to complete the final phase of our club renovations: tearing down and replacing the entire rear locker room structure. The plans call for an enlarged and improved three-locker-room addition, including an oversized double locker room and enlarged restrooms.",
      "To reach the $1.5 million goal we need 100% club-wide participation. Every gift of $2,500 or more earns an engraved brick in the new donor wall beside the main entrance.",
      "Wissahickon Skating Club is a 501(c)(3) tax-exempt organization, and every donor receives an acknowledgement letter.",
    ],
    image: "/club/phase2-exterior.jpg",
  },
  {
    slug: "thanksgiving-weekend-2026",
    date: "2026-11-02",
    tag: "Members",
    title: "Thanksgiving weekend schedule",
    summary: "Added public skating on Black Friday and special holiday programming for members.",
    body: [
      "Thanksgiving weekend brings added public skating and special holiday programming for club members.",
      "Group lessons skip Thanksgiving week: no Thursday class on November 26, and no Friday, Saturday or Sunday classes that weekend.",
    ],
  },
  {
    slug: "black-friday-skate-2026",
    date: "2026-10-31",
    tag: "Public",
    title: "Black Friday public skating",
    summary: "An added afternoon public session on Friday, November 27, 12:30–2:30 pm.",
    body: ["Come skate with us on Black Friday. We've added an afternoon public session with reduced holiday pricing. The regular Friday night session runs too."],
    facts: [["When", "Fri, Nov 27, 12:30 – 2:30 pm"], ["Admission", "$8"], ["Skate rental", "$4"]],
  },
  {
    slug: "welcome-back-members-2026",
    date: "2026-08-19",
    tag: "Members",
    title: "Welcome back, WSC club members",
    summary: "The 2026–27 club season runs from the Tuesday after Labor Day through mid-March.",
    body: [
      "Welcome to the 2026–27 club season. Group lessons, hockey and important club dates are posted, and registration is open.",
      "Base membership includes one club group lesson a week, Family Hockey and Family Skating on Sundays, and free admission to every public skating session. Youth hockey members also get Friday power skating and the June hockey camp.",
    ],
    facts: [["Family Hockey", "Sundays 1:40 – 2:30 pm"], ["Family Skating", "Sundays 2:40 – 3:40 pm"], ["Youth power skating", "Fridays 5:00 – 5:50 pm"]],
  },
  {
    slug: "public-programs-2026-27",
    date: "2026-08-18",
    tag: "Public",
    title: "Public skating and lessons are back for 2026–27",
    summary: "Friday night and Saturday afternoon public skating, 8-week group lessons and Learn to Play Hockey.",
    body: [
      "We're excited to welcome everyone back for the 2026–27 season. Public skating tickets are sold at the door; there are no online sales.",
      "Group ice skating lessons run in 8-week series for $215 and include rental skates. Please arrive at least 20 minutes before class to allow for parking and skate rental.",
      "Youth Learn to Play Hockey, for boys and girls ages 4–12, runs Sundays 12:40–1:40 pm in 8-week sessions for $215. Players must wear full hockey protective equipment.",
    ],
    facts: [["Friday night skate", "8:30 – 10:30 pm · $10 + $4 rental"], ["Saturday afternoon skate", "12:45 – 2:15 pm · $8 + $4 rental"], ["Under 4", "Free"]],
    image: "/club/group-lesson.jpg",
  },
];

export const newsBySlug = (slug: string) => NEWS.find((n) => n.slug === slug);

/* ── The public calendar ─────────────────────────────────────────────── */

export type PublicKind = "skate" | "lesson" | "hockey" | "event";
export type PublicSession = { id: string; day: string; startMin: number; endMin: number; kind: PublicKind; title: string; note?: string; price?: string };

const t = (h: number, m = 0) => h * 60 + m;
const HOLIDAY_SKATES = ["2026-10-12", "2026-11-27", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-18", "2027-02-15"];
const HOLIDAY_NAMES: Record<string, string> = { "2026-10-12": "Columbus Day", "2026-11-27": "Black Friday", "2027-01-18": "MLK Day", "2027-02-15": "Presidents Day" };

type Series = { weekday: number; from: string; to: string; skip?: string[] };
const LESSONS: { startMin: number; endMin: number; series: Series[] }[] = [
  { startMin: t(12, 45), endMin: t(13, 45), series: [
    { weekday: 2, from: "2026-09-15", to: "2026-11-03" }, { weekday: 2, from: "2026-11-10", to: "2027-01-12", skip: ["2026-12-22", "2026-12-29"] }, { weekday: 2, from: "2027-01-19", to: "2027-03-09" },
    { weekday: 4, from: "2026-09-10", to: "2026-10-29" }, { weekday: 4, from: "2026-11-05", to: "2027-01-14", skip: ["2026-11-26", "2026-12-24", "2026-12-31"] }, { weekday: 4, from: "2027-01-21", to: "2027-03-11" },
  ] },
  { startMin: t(16, 40), endMin: t(17, 40), series: [
    { weekday: 2, from: "2026-09-15", to: "2026-11-03" }, { weekday: 2, from: "2026-11-10", to: "2027-01-12", skip: ["2026-12-22", "2026-12-29"] }, { weekday: 2, from: "2027-01-19", to: "2027-03-09" },
  ] },
  { startMin: t(18), endMin: t(19), series: [
    { weekday: 5, from: "2026-09-11", to: "2026-10-30" }, { weekday: 5, from: "2026-11-06", to: "2027-01-15", skip: ["2026-11-27", "2026-12-25", "2027-01-01"] }, { weekday: 5, from: "2027-01-22", to: "2027-03-19", skip: ["2027-02-12"] },
  ] },
  { startMin: t(11, 45), endMin: t(12, 45), series: [
    { weekday: 6, from: "2026-09-12", to: "2026-10-31" }, { weekday: 6, from: "2026-11-07", to: "2027-01-16", skip: ["2026-11-28", "2026-12-26", "2027-01-02"] }, { weekday: 6, from: "2027-01-23", to: "2027-03-20", skip: ["2027-02-13"] },
  ] },
];
const LEARN_TO_PLAY: Series[] = [
  { weekday: 0, from: "2026-09-13", to: "2026-11-01" },
  { weekday: 0, from: "2026-11-08", to: "2027-01-17", skip: ["2026-11-29", "2026-12-27", "2027-01-03"] },
  { weekday: 0, from: "2027-01-24", to: "2027-03-21", skip: ["2027-02-14"] },
];
const inSeries = (day: string, s: Series) => weekdayOf(day) === s.weekday && day >= s.from && day <= s.to && !s.skip?.includes(day);

export const EVENTS: { day: string; title: string; where: string; note: string; href: string }[] = [
  { day: "2026-12-26", title: "Winter holiday public skating", where: "At the rink", note: "Every afternoon Dec 26 – 31, 12:30 – 2:30 pm", href: "/news/winter-holidays-2026" },
  { day: "2027-01-18", title: "MLK Day public skating", where: "At the rink", note: "12:30 – 2:30 pm, holiday prices", href: "/calendar?start=2027-01-18" },
  { day: "2027-02-15", title: "Presidents Day public skating", where: "At the rink", note: "12:30 – 2:30 pm, holiday prices", href: "/calendar?start=2027-02-15" },
  { day: "2027-04-12", title: "WSC Golf Classic", where: "North Hills Country Club", note: "Registration and sponsorships open in January", href: "/news/golf-classic-2027" },
];

/** Every public session on one day. */
export function publicDay(day: string): PublicSession[] {
  const out: PublicSession[] = [];
  const wd = weekdayOf(day);
  const holiday = HOLIDAY_SKATES.includes(day);
  if (holiday) {
    out.push({ id: `hol-${day}`, day, startMin: t(12, 30), endMin: t(14, 30), kind: "skate", title: `${HOLIDAY_NAMES[day] ?? "Holiday"} public skating`, price: "$8 · $4 rental", note: "Added holiday session" });
  }
  if (wd === 5 && day >= "2026-09-11" && day <= "2027-06-18") {
    out.push({ id: `fri-${day}`, day, startMin: t(20, 30), endMin: t(22, 30), kind: "skate", title: "Friday night public skating", price: "$10 · $4 rental" });
  }
  if (wd === 6 && !holiday && day >= "2026-09-12" && day <= "2027-05-22") {
    out.push({ id: `sat-${day}`, day, startMin: t(12, 45), endMin: t(14, 15), kind: "skate", title: "Saturday afternoon public skating", price: "$8 · $4 rental", note: "Pushers for skaters 7 and under" });
  }
  for (const l of LESSONS) {
    if (l.series.some((s) => inSeries(day, s))) out.push({ id: `les-${day}-${l.startMin}`, day, startMin: l.startMin, endMin: l.endMin, kind: "lesson", title: "Group skating lessons", note: "Registered skaters · 8-week series" });
  }
  if (LEARN_TO_PLAY.some((s) => inSeries(day, s))) {
    out.push({ id: `ltp-${day}`, day, startMin: t(12, 40), endMin: t(13, 40), kind: "hockey", title: "Youth Learn to Play Hockey", note: "Ages 4–12 · registered players" });
  }
  for (const e of EVENTS.filter((e) => e.day === day && e.where !== "At the rink")) {
    out.push({ id: `evt-${day}`, day, startMin: t(9, 30), endMin: t(17), kind: "event", title: e.title, note: e.where });
  }
  return out.sort((a, b) => a.startMin - b.startMin);
}

export const publicDays = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i)).map((day) => ({ day, sessions: publicDay(day) }));

/** The next public skate on or after a day. */
export function nextPublicSkate(from: string, afterMin = 0) {
  for (let i = 0; i < 21; i++) {
    const day = addDays(from, i);
    const s = publicDay(day).find((x) => x.kind === "skate" && (i > 0 || x.endMin > afterMin));
    if (s) return s;
  }
  return null;
}

/* ── Membership and lessons ──────────────────────────────────────────── */

export const PUBLIC_VS_MEMBER = {
  public: ["$215 per 8-week lesson series", "Enroll in any series: club season, spring or summer", "Best for new skaters getting started"],
  member: ["Membership runs September to mid-March", "Tots and youth: one lesson a week for 24 weeks", "Adults: one Sunday evening lesson a week", "Free public skating sessions", "Free Sunday Family Hockey and Family Skating", "Best for families with several skaters, or a skater in more than one program"],
};

export const PROGRAMS = [
  { name: "Snowplow Sam", ages: "Ages 2½ – under 6", what: "A first skating experience for young children." },
  { name: "Youth Basic Skills", ages: "Ages 6 – 16", what: "Core skating fundamentals for beginner youth skaters." },
  { name: "Hockey Basic Skills", ages: "Ages 4 – 13", what: "After Basic 1 or Snowplow 1." },
  { name: "Pre-Freeskate / Freeskate", ages: "After Basic 6", what: "Youth and adult skaters moving into spins, jumps and footwork." },
  { name: "Adult Lessons", ages: "Age 16+", what: "Beginner through intermediate skating for adults." },
  { name: "Learn to Play Hockey", ages: "Youth, middle/high school, adult", what: "Full protective equipment required." },
];

export const PARTY = {
  steps: [["12:00 pm", "Arrive to set up and decorate"], ["12:30 pm", "Guests arrive"], ["12:45 – 2:15 pm", "Skating"], ["Until 3:00 pm", "Food, cake and gifts in the lounge"]] as [string, string][],
  prices: [["Room rental", "$300, which holds your date"], ["Skating", "$10 per skater, paid on the day"], ["Minimum", "$150 (15 skaters)"], ["Skate rental", "Included"]] as [string, string][],
  notes: "Parties are in the upstairs Members Lounge, reserved for your group, with the kitchen, TV area and sound system. Bring your own food and drinks; no alcohol. Skates come off to go upstairs, so younger groups usually skate first.",
};
