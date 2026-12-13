import Link from "next/link";
import { unreadTotal } from "@/lib/messages";
import { TAB_HREF, TAB_LABEL, tabsFor, type Tab } from "@/lib/nav";
import { logOut } from "./actions";
import { Avatar } from "./ui";

type Current = Tab | "login" | "signup";

export async function AppBar({ who, current, tabs }: { who?: { id: string; firstName: string; lastName: string; preferredName?: string | null }; current?: Current; tabs?: Tab[] }) {
  const shown = who ? tabs ?? (await tabsFor(who.id)) : [];
  const unread = who && shown.includes("messages") ? await unreadTotal(who.id) : 0;
  return (
    <header className="rq-appbar">
      <div className="rq-appbar__row appbar">
        <Link href="/home" className="rq-appbar__logo appbar__logo">RINQ</Link>
        <nav className="rq-appbar__nav" aria-label="Main">
          {shown.map((t) => (
            <Link key={t} className="rq-appbar__link" href={TAB_HREF[t]} aria-current={current === t ? "page" : undefined}>{TAB_LABEL[t]}{t === "messages" && unread > 0 && <span className="rq-badge rq-badge--info appbar__count" aria-label={`${unread} unread`}>{unread}</span>}</Link>
          ))}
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
