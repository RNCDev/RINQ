import type { FamilySession, Answer } from "@/lib/rsvp";
import { answerAction } from "./rsvp-actions";

export const ANSWER_TEXT: Record<Answer, string> = { going: "Going", maybe: "Maybe", not_going: "Can't go" };
const MARK_TEXT = { present: "Marked present", absent: "Marked absent", excused: "Marked excused" } as const;
export const RSVP_ERRORS: Record<string, string> = {
  closed: "Answers for that session are closed: it has started.",
  invalid: "Keep the note to 140 characters and try again.",
  notfound: "That isn't a session you can answer for.",
};

/** Three answer buttons and a note, for one person and one session. */
export function AnswerForm({ sessionId, personId, current, note, back, compact }: { sessionId: string; personId: string; current: Answer | null; note: string | null; back: string; compact?: boolean }) {
  return (
    <form action={answerAction} className="rsvp__form">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="personId" value={personId} />
      <input type="hidden" name="back" value={back} />
      <div className="rsvp__buttons" role="group" aria-label="Are you coming?">
        {(Object.keys(ANSWER_TEXT) as Answer[]).map((a) => (
          <button key={a} className={`rq-btn rq-btn--sm${current === a ? " rq-btn--primary" : ""}`} type="submit" name="answer" value={a} aria-pressed={current === a}>{ANSWER_TEXT[a]}</button>
        ))}
      </div>
      {!compact && <input className="rq-input rsvp__note" name="note" maxLength={140} defaultValue={note ?? ""} placeholder="Note for the coach (optional)" aria-label="Note for the coach" />}
    </form>
  );
}

/** "Are you coming?" for each upcoming team session and each person the viewer answers for. */
export function Answers({ sessions, back, label }: { sessions: FamilySession[]; back: string; label: (s: FamilySession) => string }) {
  return (
    <div className="rsvp">
      {sessions.map((s) => (
        <div key={s.id} className="rq-card rsvp__session">
          <div className="small muted">{label(s)}</div>
          {s.people.map((p) => (
            <div key={p.id} className="rsvp__person">
              <span className="rsvp__who">{p.name.split(" ")[0]}</span>
              {s.past
                ? <span className="small muted">{p.attendance ? `${MARK_TEXT[p.attendance]}${p.attendanceDemo ? " · demo" : ""}` : p.answer ? `${ANSWER_TEXT[p.answer]} · answers closed` : "Answers closed"}</span>
                : <AnswerForm sessionId={s.id} personId={p.id} current={p.answer} note={p.note} back={back} />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
