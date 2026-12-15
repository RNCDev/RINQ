"use client";
import { useActionState, useState } from "react";
import { enterDemo, type EnterState } from "./actions";

export function EnterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<EnterState, FormData>(enterDemo, {});
  const [show, setShow] = useState(false);
  return (
    <form action={action} className="rq-card enter">
      <div>
        <h2 className="enter__title">Sign in to the demo</h2>
        <p className="small muted">Use the username and password you were given.</p>
      </div>
      {state.error && <p className="formerror" role="alert">{state.error}</p>}
      <input type="hidden" name="next" value={next} />
      <label className="rq-field">
        <span className="rq-field__label">Username</span>
        <input className="rq-input" name="user" autoComplete="username" required autoFocus
          defaultValue={state.user} key={`u-${state.user ?? ""}`} aria-invalid={state.error ? true : undefined} />
      </label>
      <label className="rq-field">
        <span className="rq-field__label">Password</span>
        <span className="enter__pw">
          <input className="rq-input" name="password" type={show ? "text" : "password"} autoComplete="current-password" required
            autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={state.error ? true : undefined} />
          <button type="button" className="enter__show" onClick={() => setShow((v) => !v)} aria-pressed={show}>{show ? "Hide" : "Show"}</button>
        </span>
      </label>
      <button className="rq-btn rq-btn--primary enter__go" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Enter the demo"}
      </button>
    </form>
  );
}
