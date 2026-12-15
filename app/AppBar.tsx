import Link from "next/link";
import { CLUB } from "@/lib/club";
import { unreadTotal } from "@/lib/messages";
import { TAB_HREF, TAB_LABEL, tabsFor, type Tab } from "@/lib/nav";
import { leaveDemo, logOut } from "./actions";
import { MoreMenu } from "./MoreMenu";
import { Avatar, Icon } from "./ui";

type Current = Tab | "login" | "signup";

/** On a phone, these sit in the bottom tab bar; every other tab goes under More. */
const PHONE_TABS: Partial<Record<Tab, string>> = { home: "home", schedule: "calendar", messages: "chat" };

export async function AppBar({ who, current, tabs }: { who?: { id: string; firstName: string; lastName: string; preferredName?: string | null }; current?: Current; tabs?: Tab[] }) {
  const shown = who ? tabs ?? (await tabsFor(who.id)) : [];
  const unread = who && shown.includes("messages") ? await unreadTotal(who.id) : 0;
  const count = (t: Tab, cls: string) => t === "messages" && unread > 0 && <span className={cls} aria-label={`${unread} unread`}>{unread}</span>;
  const onBar = shown.filter((t) => PHONE_TABS[t]);
  const more = shown.filter((t) => !PHONE_TABS[t]);
  const inMore = more.some((t) => t === current);
  return (
    <header className="rq-appbar">
      <div className="rq-appbar__row appbar">
        <Link href="/home" className="appbar__brand" aria-label={`${CLUB.name} on RINQ: Home`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/wsc-seal.png" alt="" width={34} height={34} />
          <span className="appbar__words">
            <span className="appbar__club">{CLUB.name}</span>
            <span className="rq-appbar__logo appbar__logo">RINQ</span>
          </span>
        </Link>
        <nav className="rq-appbar__nav appbar__wide" aria-label="Main">
          {shown.map((t) => (
            <Link key={t} className="rq-appbar__link" href={TAB_HREF[t]} aria-current={current === t ? "page" : undefined}>{TAB_LABEL[t]}{count(t, "rq-badge rq-badge--info appbar__count")}</Link>
          ))}
        </nav>
        {who ? (
          <div className="appbar__me">
            <Avatar first={who.preferredName ?? who.firstName} last={who.lastName} />
            <span className="appbar__name">{who.preferredName ?? who.firstName} {who.lastName}</span>
            <Link className="appbar__link appbar__wide" href="/login">Switch person</Link>
            <form className="appbar__wide" action={logOut}><button className="appbar__link appbar__btn" type="submit">Log out</button></form>
            <form className="appbar__wide" action={leaveDemo}><button className="appbar__link appbar__btn" type="submit">Leave the demo</button></form>
          </div>
        ) : (
          <div className="appbar__me">
            {current !== "login" && <Link className="appbar__link" href="/login">Log in</Link>}
            {current !== "signup" && <Link className="rq-btn rq-btn--sm rq-btn--primary" href="/signup">Create an account</Link>}
          </div>
        )}
      </div>
      {who && shown.length > 0 && (
        <nav className="tabbar" aria-label="Main">
          {onBar.map((t) => (
            <Link key={t} className="tabbar__item" href={TAB_HREF[t]} aria-current={current === t ? "page" : undefined}>
              <span className="tabbar__icon"><Icon name={PHONE_TABS[t]!} size={22} />{count(t, "tabbar__count")}</span>
              {TAB_LABEL[t]}
            </Link>
          ))}
          {/* Keyed by page so the sheet starts closed after moving to another tab. */}
          <MoreMenu key={current ?? "none"} className="tabbar__more">
            <summary className={`tabbar__item${inMore ? " is-current" : ""}`}>
              <span className="tabbar__icon"><Icon name="more" size={22} /></span>
              More
            </summary>
            <div className="tabbar__sheet">
              {more.map((t) => (
                <Link key={t} className="tabbar__link" href={TAB_HREF[t]} aria-current={current === t ? "page" : undefined}>{TAB_LABEL[t]}</Link>
              ))}
              <div className="tabbar__me">
                <span>{who.preferredName ?? who.firstName} {who.lastName}</span>
                <Link className="tabbar__link" href="/login">Switch person</Link>
                <form action={logOut}><button className="tabbar__link tabbar__btn" type="submit">Log out</button></form>
                <form action={leaveDemo}><button className="tabbar__link tabbar__btn" type="submit">Leave the demo</button></form>
              </div>
            </div>
          </MoreMenu>
        </nav>
      )}
    </header>
  );
}
