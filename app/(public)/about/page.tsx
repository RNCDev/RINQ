import type { Metadata } from "next";
import Link from "next/link";
import { AboutTabs, PubHead } from "../bits";

export const metadata: Metadata = { title: "About the club" };

const MILESTONES: [string, string][] = [
  ["1954", "A group of Chestnut Hill families found the club, believing an ice rink belongs in their community."],
  ["1955", "Bonds are floated and construction begins."],
  ["1956", "The club opens in October, on a seven-month season."],
  ["1960", "New equipment allows summer operation: figure and hockey skaters train year-round."],
  ["1998", "WSC hosts the U.S. National Figure Skating Championships in Philadelphia."],
  ["2019", "Phase I renovation: a new rink and refrigeration under the original roof."],
  ["Today", "Phase II: a new rear locker room building."],
];

export default function About() {
  return (
    <div className="pubpage">
      <PubHead eyebrow="About" title="A club our families call home" sub="Founded in 1954 and on the ice since 1956: one of only five skating clubs in the United States that own and run their own rink." />
      <AboutTabs current="about" />

      <div className="pubsplit">
        <div className="prose">
          <h2>Our mission</h2>
          <p>The Wissahickon Skating Club is a private, not-for-profit, family-oriented skating club dedicated to the development of amateur skating.</p>
          <p>We provide programs for skaters of all ages and abilities, while supporting and developing amateur athletes for local, national and international competition. Membership options fit families and individuals interested in figure skating, recreational skating and ice hockey.</p>

          <h2>Our history</h2>
          <p>Wissahickon Skating Club was founded in the early 1950s by a group of Chestnut Hill families who felt strongly that an ice skating facility should be part of their community. Bonds were floated, construction began in 1955, and the club opened in October 1956.</p>
          <p>For more than seventy years the club has been committed to program excellence. In 1998 WSC hosted the U.S. National Figure Skating Championships in Philadelphia. Our best-known hockey alumnus is New York Rangers Stanley Cup champion goaltender Mike Richter, who represented the United States at the 1988, 1998 and 2002 Olympics.</p>
          <p>The club also runs year-round programs for the public: group skating lessons for all ages, Learn to Play Hockey, and weekly public skating.</p>

          <div className="article__actions">
            <Link className="rq-btn rq-btn--primary" href="/join">Become a member</Link>
            <Link className="rq-btn" href="/calendar">Come to a public skate</Link>
          </div>
        </div>

        <aside className="rq-card timeline" aria-label="Milestones">
          <span className="rq-label">Milestones</span>
          <ol>
            {MILESTONES.map(([y, t]) => (
              <li key={y}><span className="timeline__year">{y}</span><span>{t}</span></li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}
