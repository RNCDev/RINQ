"use client";
import { useActionState } from "react";
import { enterDemo, type EnterState } from "./actions";

export function EnterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<EnterState, FormData>(enterDemo, {});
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
        <input className="rq-input" name="password" type="password" autoComplete="current-password" required
          aria-invalid={state.error ? true : undefined} />
      </label>
      <button className="rq-btn rq-btn--primary enter__go" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Enter the demo"}
      </button>
    </form>
  );
}
