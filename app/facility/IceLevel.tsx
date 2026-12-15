/**
 * The ice level's linework, traced from the architects' key plan (design/plans/trace_ice_level.py), drawn over the
 * rooms' coloured areas so walls, doors and the rink's lines read on top. It never takes a click.
 */
export function IceLevelLines() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="fp-lines" src="/facility/ice-level.svg" alt="" aria-hidden width={625} height={348} draggable={false} />;
}
