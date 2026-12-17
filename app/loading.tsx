/** Shown while the next page loads, so a click on a tab or "Switch person" answers at once. */
export default function Loading() {
  return (
    <div className="pageload" role="status" aria-live="polite">
      <div className="pageload__bar" />
      <span className="pageload__text">Loading…</span>
    </div>
  );
}
