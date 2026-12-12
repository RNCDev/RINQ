import Link from "next/link";
import { logOut } from "./actions";

export function AppBar({ who, current }: { who?: { firstName: string; lastName: string }; current?: "home" | "schedule" }) {
  return (
    <header className="rq-appbar">
      <div className="rq-appbar__row">
        <span className="rq-appbar__logo">RINQ</span>
        <nav className="rq-appbar__nav" aria-label="Main">
          {who && <Link className="rq-appbar__link" href="/" aria-current={current === "home" ? "page" : undefined}>My club</Link>}
          {who && <Link className="rq-appbar__link" href="/schedule" aria-current={current === "schedule" ? "page" : undefined}>Schedule</Link>}
        </nav>
        {who && (
          <div className="appbar-right">
            <span className="rq-appbar__role">Signed in as <strong>{who.firstName} {who.lastName}</strong></span>
            <Link className="appbar-switch" href="/login">Switch person</Link>
            <form action={logOut}><button className="rq-btn rq-btn--quiet rq-btn--sm appbar-switch" type="submit">Log out</button></form>
          </div>
        )}
      </div>
      <div className="rq-strip" />
    </header>
  );
}
