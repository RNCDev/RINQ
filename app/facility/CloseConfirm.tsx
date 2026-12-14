"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { previewCloseAction, type ClosePreview } from "./actions";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The close form's buttons. Closing cancels sessions, refunds tickets and messages families, so the first press
 * only shows what would happen; the second, on the red button, does it. Changing the form starts over.
 */
export function CloseConfirm() {
  const ref = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<ClosePreview | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const reset = () => setPreview(null);
    form.addEventListener("input", reset);
    form.addEventListener("change", reset);
    return () => { form.removeEventListener("input", reset); form.removeEventListener("change", reset); };
  }, []);

  const check = () => {
    const form = ref.current?.closest("form");
    if (!form || !form.reportValidity()) return;
    const data = new FormData(form);
    start(async () => setPreview(await previewCloseAction(data)));
  };

  const ready = preview && !("error" in preview) ? preview : null;
  return (
    <div ref={ref} className="closeconfirm">
      {preview && "error" in preview && <div className="formerror" role="alert">{preview.error}</div>}
      {ready && (
        <div className="closeconfirm__box" role="alert">
          <strong>Close {ready.space}?</strong>
          <p>
            {ready.sessions.length === 0
              ? "Nothing is booked in this window, so no session is cancelled."
              : <>This cancels {plural(ready.sessions.length, "session", "sessions")}
                {ready.tickets > 0 ? ` and refunds ${plural(ready.tickets, "ticket order", "ticket orders")}` : ""}.
                Everyone affected gets one message.</>}
          </p>
          {ready.sessions.length > 0 && (
            <ul>
              {ready.sessions.slice(0, 4).map((s, i) => <li key={i}>{s.title} <span className="muted">· {s.when}</span></li>)}
              {ready.sessions.length > 4 && <li className="muted">and {ready.sessions.length - 4} more</li>}
            </ul>
          )}
        </div>
      )}
      {ready ? (
        <div className="closeconfirm__actions">
          <button className="rq-btn rq-btn--danger" type="submit">
            {ready.sessions.length ? `Close it and cancel ${plural(ready.sessions.length, "session", "sessions")}` : "Close it"}
          </button>
          <button className="rq-btn rq-btn--quiet" type="button" onClick={() => setPreview(null)}>Keep it open</button>
        </div>
      ) : (
        <button className="rq-btn rq-btn--danger-outline" type="button" onClick={check} disabled={pending}>
          {pending ? "Checking…" : "Close it…"}
        </button>
      )}
    </div>
  );
}
