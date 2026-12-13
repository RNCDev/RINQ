import type { Metadata } from "next";
import { CLUB } from "@/lib/club";
import { PubHead } from "../bits";
import { DonateForm } from "./DonateForm";

export const metadata: Metadata = { title: "Donate" };

export default function Donate() {
  return (
    <div className="pubpage">
      <PubHead eyebrow="Donate" title="Help build our future" sub="Support the final phase of our rink renovations and leave a lasting legacy at Wissahickon Skating Club." />

      <div className="donate">
        <div className="section">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="donate__img" src="/club/phase2-exterior.jpg" alt="Architect's rendering of the Phase II addition" />
          <div className="prose">
            <h2>The Phase II Capital Campaign</h2>
            <p>The Board of Directors has approved a capital campaign to complete the final phase of our renovations: tearing down and replacing the entire rear locker room structure with an enlarged three-locker-room addition, including an oversized double locker room and bigger restrooms.</p>
            <div className="goal">
              <div><span className="rq-label">Goal</span><span className="stat">$1.5M</span></div>
              <div><span className="rq-label">Participation needed</span><span className="stat">100%</span></div>
              <div><span className="rq-label">Engraved donor brick</span><span className="stat">$2,500+</span></div>
            </div>
            <h2>Other ways to give</h2>
            <ul>
              <li><strong>By check:</strong> payable to &ldquo;Wissahickon Skating Club Capital Campaign&rdquo;, with a <a href="https://www.wissskating.com/wp-content/uploads/2026/11/WSC-Final-2026-Pledge-Form.pdf">pledge form</a>.</li>
              <li><strong>Gifts of securities:</strong> contact Jon Buehler at {CLUB.phone} ext. 101 or <a href="mailto:jonb@wissskating.com">jonb@wissskating.com</a>.</li>
              <li><strong>Matching gifts:</strong> many employers match charitable gifts. Ask your HR department.</li>
            </ul>
            <p className="small muted">Wissahickon Skating Club is a 501(c)(3) tax-exempt organization. Every donor receives an acknowledgement letter.</p>
          </div>
        </div>
        <DonateForm />
      </div>
    </div>
  );
}
