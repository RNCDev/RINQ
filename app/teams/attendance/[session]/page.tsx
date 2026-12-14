import Link from "next/link";
import { clock, relativeDay, nowLocal } from "@/lib/cal";
import { sheet, type Mark } from "@/lib/rsvp";
import { requirePerson } from "@/lib/session";
import { AppBar } from "../../../AppBar";
import { PageHead } from "../../../ui";
import { ANSWER_TEXT } from "../../../schedule/Answers";
import { attendanceAction } from "../../actions";

export const dynamic = "force-dynamic";

const MARKS: [Mark, string][] = [["present", "Present"], ["absent", "Absent"], ["excused", "Excused"]];
const ERRORS: Record<string, string> = {
  invalid: "Mark every player Present, Absent or Excused, then save.",
  closed: "Attendance for this session is closed: it opens 30 minutes before the start and closes a week after.",
  notfound: "That isn't a session you take attendance for.",
};

export default async function AttendancePage({ params, searchParams }: { params: Promise<{ session: string }>; searchParams: Promise<{ error?: string | string[]; team?: string | string[] }> }) {
  const me = await requirePerson();
  const { session } = await params;
  const { error, team } = await searchParams;
  const sh = await sheet(me.id, session);
  const err = typeof error === "string" && Object.hasOwn(ERRORS, error) ? ERRORS[error] : null;
  const teamId = typeof team === "string" && /^[0-9a-f-]{36}$/i.test(team) ? team : "";
  const { today } = nowLocal();
  return (
    <>
      <AppBar who={me} current="teams" />
      <main className="page">
        <PageHead eyebrow="Teams · Attendance" title={sh ? sh.title : "Attendance"}
          sub={sh ? `${relativeDay(sh.day, today)} · ${clock(sh.startMin)}. ${sh.taken ? "Attendance taken; you can correct it while the window is open." : "Starts from the family's answers: check who actually came."}` : undefined}>
          <Link className="rq-btn" href={teamId ? `/teams?team=${teamId}` : "/teams"}>Back to the team</Link>
        </PageHead>
        {!sh ? (
          <div className="rq-card"><span className="empty">That isn&apos;t a session you take attendance for, or the link is broken.</span></div>
        ) : (
          <form action={attendanceAction} className="rq-card rq-stack">
            {err && <p className="formerror" role="alert">{err}</p>}
            {!sh.open && <p className="small muted">Attendance is open from 30 minutes before the start until a week after. This sheet is read-only now.</p>}
            <input type="hidden" name="sessionId" value={sh.id} />
            <input type="hidden" name="team" value={teamId} />
            <div className="rq-table-wrap">
              <table className="rq-table">
                <thead><tr><th>Player</th><th>Answer</th>{MARKS.map(([, l]) => <th key={l} className="rq-num">{l}</th>)}</tr></thead>
                <tbody>{sh.rows.map((r) => {
                  const pick = r.mark ?? r.suggested;
                  return (
                    <tr key={r.id}>
                      <td>{r.name}{r.demo && <span className="rq-badge" style={{ marginLeft: 8 }}>demo</span>}</td>
                      <td className="small">{r.answer ? ANSWER_TEXT[r.answer] : <span className="muted">No reply</span>}{r.note ? ` · “${r.note}”` : ""}{r.answerDemo ? " · demo" : ""}</td>
                      {MARKS.map(([m, l]) => (
                        <td key={m} className="rq-num">
                          <input type="radio" name={`mark_${r.id}`} value={m} defaultChecked={pick === m} required disabled={!sh.open} aria-label={`${r.name}: ${l}`} />
                        </td>
                      ))}
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            {sh.open && <button className="rq-btn rq-btn--primary" type="submit">Save attendance</button>}
          </form>
        )}
      </main>
    </>
  );
}
