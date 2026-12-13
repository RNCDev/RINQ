import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CLUB } from "@/lib/club";
import { PublicNav } from "./PublicNav";
import "./public.css";

export const metadata: Metadata = { title: { template: "%s · Wissahickon Skating Club", default: "Wissahickon Skating Club" } };

/** The club's public site: no sign-in, the same header and footer on every page. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="pub">
      <header className="pub__bar" data-theme="night">
        <div className="pub__row">
          <Link href="/welcome" className="pub__club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/wsc-seal.png" alt="" width={40} height={40} />
            <span>
              <span className="pub__name">{CLUB.name}</span>
              <span className="pub__since">Chestnut Hill · since {CLUB.founded}</span>
            </span>
          </Link>
          <PublicNav />
          <Link href="/welcome" className="pub__signin">Member sign in</Link>
        </div>
      </header>

      <main className="pub__main">{children}</main>

      <footer className="pub__foot" data-theme="night">
        <div className="pub__footrow">
          <div>
            <p className="pub__footname">{CLUB.name}</p>
            <p>{CLUB.street}<br />{CLUB.city}</p>
            <p><a href={`tel:${CLUB.tel}`}>{CLUB.phone}</a> · <a href={`mailto:${CLUB.email}`}>{CLUB.email}</a></p>
          </div>
          <nav className="pub__footnav" aria-label="Footer">
            <Link href="/about">About the club</Link>
            <Link href="/about/rink">The rink</Link>
            <Link href="/about/visit">Visit &amp; contact</Link>
            <Link href="/calendar">Public skating</Link>
            <Link href="/calendar#book">Parties &amp; ice rental</Link>
            <Link href="/join">Lessons &amp; membership</Link>
            <Link href="/donate">Donate</Link>
          </nav>
          <p className="pub__fine">
            A private, not-for-profit 501(c)(3) skating club, one of only five in the United States that own their own rink.
            <br />Preview built with RINQ. Content from <a href={CLUB.source}>wissskating.com</a>.
          </p>
        </div>
      </footer>
    </div>
  );
}
