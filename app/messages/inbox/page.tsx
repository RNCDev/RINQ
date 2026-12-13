import Link from "next/link";
import { redirect } from "next/navigation";
import { inbox, myConversations } from "@/lib/messages";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { PageHead } from "../../ui";
import { ConversationList } from "../List";
import { Poll } from "../Poll";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  const me = await requirePerson();
  const box = await inbox(me.id);
  if (!box) redirect("/messages");
  const convs = await myConversations(me.id);
  const waiting = box.threads.filter((t) => t.waiting).length;
  return (
    <>
      <AppBar who={me} current="messages" />
      <main className="page">
        <PageHead eyebrow="Messages" title="Club inbox"
          sub="Every member's Club office thread. It's shared: when anyone answers, it stops waiting for everyone." />
        <div className="msgs">
          <ConversationList convs={convs} current="inbox" waiting={waiting} />
          <section className="rq-card msgs__pane">
            <Poll every={10000} />
            {box.threads.length === 0 ? <span className="empty">No member has written to the office yet.</span> : (
              <ul className="msgs__threads">{box.threads.map((t) => (
                <li key={t.id}>
                  <Link href={`/messages/${t.id}`} className="msgs__item">
                    <span className="grow"><strong>{t.member}</strong><span className="small muted msgs__preview">{t.last}</span></span>
                    <span className="small muted">{t.at}</span>
                    {t.waiting && <span className="rq-badge rq-badge--warn">Waiting</span>}
                  </Link>
                </li>
              ))}</ul>
            )}
            {box.groups.length > 0 && (
              <details className="msgs__all">
                <summary className="rq-label">All group chats ({box.groups.length})</summary>
                <p className="small muted">You moderate or announce for the whole club, so you can open any team or division chat.</p>
                <ul className="chips">{box.groups.map((g) => <li key={g.id}><Link className="rq-chip" href={`/messages/${g.id}`}>{g.title}</Link></li>)}</ul>
              </details>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
