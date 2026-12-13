import Link from "next/link";
import { logOut } from "./actions";
import { Avatar } from "./ui";

type Current = "home" | "schedule" | "login" | "signup";

export function AppBar({ who, current }: { who?: { firstName: string; lastName: string; preferredName?: string | null }; current?: Current }) {
  return (
    <header className="rq-appbar">
      <div className="rq-appbar__row appbar">
        <Link href="/home" className="rq-appbar__logo appbar__logo">RINQ</Link>
        <nav className="rq-appbar__nav" aria-label="Main">
          {who && (
            <>
              <Link className="rq-appbar__link" href="/home" aria-current={current === "home" ? "page" : undefined}>Home</Link>
              <Link className="rq-appbar__link" href="/schedule" aria-current={current === "schedule" ? "page" : undefined}>Schedule</Link>
            </>
          )}
        </nav>
        {who ? (
          <div className="appbar__me">
            <Avatar first={who.preferredName ?? who.firstName} last={who.lastName} />
            <span className="appbar__name">{who.preferredName ?? who.firstName} {who.lastName}</span>
            <Link className="appbar__link" href="/login">Switch person</Link>
            <form action={logOut}><button className="appbar__link appbar__btn" type="submit">Log out</button></form>
          </div>
        ) : (
          <div className="appbar__me">
            {current !== "login" && <Link className="appbar__link" href="/login">Log in</Link>}
            {current !== "signup" && <Link className="rq-btn rq-btn--sm rq-btn--primary" href="/signup">Create an account</Link>}
          </div>
        )}
      </div>
      <div className="rq-strip" />
    </header>
  );
}
