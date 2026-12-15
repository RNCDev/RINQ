import type { Metadata } from "next";
import Link from "next/link";
import { AboutTabs, Facts, PubHead } from "../../bits";

export const metadata: Metadata = { title: "The rink" };

export default function Rink() {
  return (
    <div className="pubpage">
      <PubHead eyebrow="About" title="The great old barn" sub="Built in 1956, rebuilt underneath in 2019, and getting new locker rooms next." />
      <AboutTabs current="rink" />

      <div className="pubsplit">
        <div className="prose">
          <h2>Phase I: a new rink under the old roof</h2>
          <p>By 2018 the club was still running on the refrigeration system from the original build. Compressor parts had to be custom-machined, and the iron pipes carrying chilled brine through the sand bed under the ice had never been replaced.</p>
          <p>Members, alumni and neighbours funded a renovation that replaced the rink and its refrigeration, along with the concrete skirt around it. Work ran outside the club season, and the rink reopened in 2019.</p>

          <h2>Phase II: new locker rooms</h2>
          <p>The final phase tears down and replaces the rear locker room building with a larger three-locker-room addition, including an oversized double locker room and bigger restrooms. The goal is $1.5 million.</p>
          <div className="article__actions">
            <Link className="rq-btn rq-btn--primary" href="/donate">Support Phase II</Link>
            <Link className="rq-btn" href="/news/phase-ii-capital-campaign">Read the announcement</Link>
          </div>

          <h2>What&rsquo;s in the building</h2>
          <ul>
            <li>One sheet of ice, often split into east and west halves</li>
            <li>The upstairs Members Lounge, with kitchen, TV area and sound system: home of our birthday parties</li>
            <li>Pro shop and skate rental</li>
            <li>LED rink lighting and energy-efficient windows</li>
          </ul>
        </div>

        <aside className="section">
          <figure className="rq-card figure">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/club/phase2-exterior.jpg" alt="Architect's rendering of the Phase II addition: a brick building with a glass-walled upper deck and an outdoor stair" />
            <figcaption className="small muted">Phase II rendering, KD2 Architects</figcaption>
          </figure>
          <div className="rq-card">
            <Facts rows={[["Opened", "October 1956"], ["Phase I", "Completed 2019"], ["Phase II goal", "$1.5 million"], ["Status", "501(c)(3) not-for-profit"]]} />
          </div>
        </aside>
      </div>
    </div>
  );
}
