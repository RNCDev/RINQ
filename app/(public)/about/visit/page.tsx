import type { Metadata } from "next";
import Link from "next/link";
import { CLUB, CONTACTS } from "@/lib/club";
import { hasDemoPass } from "@/lib/demo-pass";
import { AboutTabs, PubHead } from "../../bits";

export const metadata: Metadata = { title: "Visit & contact" };

export const dynamic = "force-dynamic";

export default async function Visit() {
  const pass = await hasDemoPass();
  return (
    <div className="pubpage">
      <PubHead eyebrow="About" title="Visit & contact" sub="On Willow Grove Avenue in Chestnut Hill, on the edge of the Wissahickon." />
      <AboutTabs current="visit" />

      <div className="grid grid--3">
        <div className="rq-card visitcard">
          <span className="rq-label">Address</span>
          <p className="visitcard__big">{CLUB.street}<br />{CLUB.city}</p>
          <a className="rq-btn rq-btn--sm" href={CLUB.mapUrl}>Open in Maps</a>
        </div>
        <div className="rq-card visitcard">
          <span className="rq-label">Call or write</span>
          <p className="visitcard__big"><a href={`tel:${CLUB.tel}`}>{CLUB.phone}</a></p>
          <p><a href={`mailto:${CLUB.email}`}>{CLUB.email}</a></p>
        </div>
        <div className="rq-card visitcard">
          <span className="rq-label">Public skating</span>
          <p className="visitcard__big">Fri 8:30 – 10:30 pm<br />Sat 12:45 – 2:15 pm</p>
          <Link className="rq-btn rq-btn--sm" href="/calendar">This week&apos;s calendar</Link>
        </div>
      </div>

      <section className="section">
        <h2 className="section__title">Who to ask</h2>
        <div className="rq-table-wrap">
          <table className="rq-table">
            <thead><tr><th>About</th><th>Contact</th><th>Phone</th><th>Email</th></tr></thead>
            <tbody>
              {CONTACTS.map((c) => (
                <tr key={c.topic}>
                  <td>{c.topic}</td><td>{c.who}</td><td>{c.phone ?? "—"}</td>
                  <td><a href={`mailto:${c.email}`}>{c.email}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h2 className="section__title">Before your first visit</h2>
        <ul className="prose">
          <li>Arrive 20–30 minutes early to park, check in and get skates on.</li>
          <li>Dress in warm layers with gloves or mittens. Skaters under 7 should wear a bicycle helmet.</li>
          <li>Thin socks work best inside skates. Rental skates are $4.</li>
          <li>{pass ? "Public skating tickets are sold online and at the door." : "Public skating tickets are sold at the door only."} Skaters under 4 are free.</li>
        </ul>
      </section>
    </div>
  );
}
