import Link from "next/link";

/** The room modal's way on: everything about the room lives in the Rooms tab, opened at the right sub-tab. */
export function RoomModalLinks({ id, canClose }: { id: string; canClose: boolean }) {
  const to = `/facility?view=rooms&room=${id}`;
  return (
    <div className="fp-modal__actions">
      <Link className="rq-btn rq-btn--primary" href={to}>See all details</Link>
      <Link className="rq-btn" href={`${to}#tab-report`}>Report a problem</Link>
      {canClose && <Link className="rq-btn" href={`${to}#tab-close`}>Close this room</Link>}
    </div>
  );
}
