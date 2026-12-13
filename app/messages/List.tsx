import Link from "next/link";
import type { Conv } from "@/lib/messages";

/** The conversation list: Club office, club announcements, then group chats; the inbox for staff. */
export function ConversationList({ convs, current, waiting }: { convs: Conv[]; current?: string; waiting: number | null }) {
  return (
    <nav className="msgs__list rq-card" aria-label="Conversations">
      {waiting !== null && (
        <Link href="/messages/inbox" className="msgs__item" aria-current={current === "inbox" ? "page" : undefined}>
          <span className="grow"><strong>Club inbox</strong><span className="small muted msgs__preview">{waiting ? `${waiting} waiting` : "Nothing waiting"}</span></span>
          {waiting > 0 && <span className="rq-badge rq-badge--warn">{waiting}</span>}
        </Link>
      )}
      {convs.map((c) => (
        <Link key={c.id} href={`/messages/${c.id}`} className="msgs__item" aria-current={current === c.id ? "page" : undefined}>
          <span className="grow">
            <strong>{c.title}</strong>
            <span className="small muted msgs__preview">{c.last ?? (c.kind === "group" ? "No messages yet" : "")}</span>
          </span>
          {c.unread > 0 && <span className="rq-badge rq-badge--info">{c.unread}</span>}
        </Link>
      ))}
    </nav>
  );
}
