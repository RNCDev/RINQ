import Link from "next/link";
import { inbox, myConversations, openConversation } from "@/lib/messages";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../AppBar";
import { PageHead } from "../../ui";
import { pin, remove, send } from "../actions";
import { ConversationList } from "../List";
import { Poll } from "../Poll";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  notfound: "That conversation or message isn't here any more.",
  denied: "You can't do that here.",
  invalid: "Write something (up to 2,000 characters) and try again.",
};

export default async function ConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string | string[] }> }) {
  const me = await requirePerson();
  const { id } = await params;
  const { error } = await searchParams;
  const view = await openConversation(me.id, id);
  const [convs, box] = await Promise.all([myConversations(me.id), inbox(me.id)]);
  const waiting = box ? box.threads.filter((t) => t.waiting).length : null;
  const err = typeof error === "string" && Object.hasOwn(ERRORS, error) ? ERRORS[error] : null;

  return (
    <>
      <AppBar who={me} current="messages" />
      <main className="page">
        <PageHead eyebrow="Messages" title={view?.conv.title ?? "Messages"}
          sub={view ? subtitle(view.conv.kind) : undefined} />
        <div className="msgs">
          <ConversationList convs={convs} current={view?.conv.id} waiting={waiting} />
          {!view ? (
            <section className="rq-card msgs__pane"><span className="empty">That isn&apos;t a conversation you&apos;re part of, or the link is broken.</span></section>
          ) : (
            <section className="rq-card msgs__pane" aria-label={view.conv.title}>
              <Poll />
              {err && <p className="formerror" role="alert">{err}</p>}
              {view.messages.some((m) => m.pinned) && (
                <div className="msgs__pinned">
                  {view.messages.filter((m) => m.pinned).reverse().map((m) => (
                    <div key={m.id} className="msg msg--pinned">
                      <span className="rq-label">{m.announcement ? "Announcement" : "Pinned"} · {m.author} · {m.at}</span>
                      <p className="msg__body">{m.body}</p>
                    </div>
                  ))}
                </div>
              )}
              <ol className="msgs__log">
                {view.messages.length === 0 && <li className="empty">No messages yet. Say hello.</li>}
                {view.messages.map((m) => (
                  <li key={m.id} className={`msg${m.mine ? " msg--mine" : ""}${m.asOffice ? " msg--office" : ""}`}>
                    <div className="row msg__head">
                      <strong className="grow">{m.mine && !m.asOffice ? "You" : m.author}{m.announcement && <span className="rq-badge rq-badge--info msg__tag">Announcement</span>}</strong>
                      <span className="small muted">{m.at}</span>
                    </div>
                    {m.removed ? <p className="msg__body muted"><em>Removed by a moderator</em></p> : <p className="msg__body">{m.body}</p>}
                    {!m.removed && (view.can.pin || view.can.moderate) && (
                      <div className="row msg__tools">
                        {view.can.pin && (
                          <form action={pin}>
                            <input type="hidden" name="conversationId" value={view.conv.id} /><input type="hidden" name="messageId" value={m.id} />
                            <input type="hidden" name="pinned" value={m.pinned ? "0" : "1"} />
                            <button className="rq-btn rq-btn--sm rq-btn--quiet" type="submit">{m.pinned ? "Unpin" : "Pin"}</button>
                          </form>
                        )}
                        {view.can.moderate && (
                          <form action={remove}>
                            <input type="hidden" name="conversationId" value={view.conv.id} /><input type="hidden" name="messageId" value={m.id} />
                            <button className="rq-btn rq-btn--sm rq-btn--quiet" type="submit">Remove</button>
                          </form>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              <div id="end" />
              {view.can.post ? (
                <form action={send} className="rq-stack msgs__composer">
                  <input type="hidden" name="conversationId" value={view.conv.id} />
                  <label className="rq-field">
                    <span className="rq-field__label">{view.can.asOffice ? "Reply as the club office" : "Write a message"}</span>
                    <textarea className="rq-input" name="body" rows={3} maxLength={2000} required placeholder={view.conv.kind === "group" ? "Who can drive to Saturday's game?" : "Write a message…"} />
                  </label>
                  <div className="row">
                    {view.can.announce && <label className="row small"><input type="checkbox" name="announcement" /> Post as an announcement (pinned)</label>}
                    <span className="grow" />
                    <button className="rq-btn rq-btn--primary" type="submit">Send</button>
                  </div>
                  <span className="small muted">{view.reach > 0 && `Would also reach ${view.reach} ${view.reach === 1 ? "person" : "people"} by email or text (demo: not sent). `}Demo messages are made up.</span>
                </form>
              ) : (
                <p className="small muted">Only people who post announcements for the whole club write here. Demo messages are made up.</p>
              )}
            </section>
          )}
        </div>
      </main>
    </>
  );
}

function subtitle(kind: string) {
  if (kind === "office") return "Private between you and the club office. Anyone who answers for the office sees it.";
  if (kind === "club") return "Announcements to everyone in the club.";
  return "Everyone on the roster, guardians of the kids on it, and the people who run it.";
}
