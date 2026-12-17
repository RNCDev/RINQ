"use client";
import Link from "next/link";
import { useEffect } from "react";

/** A page that failed to load: say so, and let the person try again instead of leaving them on a dead screen. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <main className="page">
      <div className="page__head">
        <div>
          <div className="rq-label">Something went wrong</div>
          <h1 className="rq-h display-lg page__title">This page didn&apos;t load.</h1>
          <p className="page__sub">It&apos;s usually a passing hiccup. Try again, or go back to Home.</p>
        </div>
      </div>
      <div className="row">
        <button type="button" className="rq-btn rq-btn--primary" onClick={() => retry()}>Try again</button>
        <Link className="rq-btn" href="/home">Go to Home</Link>
      </div>
      {digest && <p className="small muted">Reference: {digest}</p>}
    </main>
  );
}
