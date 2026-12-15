import { ADDITION, BENCHES, KP_TRANSFORM, PLAN, RINK, SHELL, STAIRS } from "@/lib/facility-plan";

const pts = (p: [number, number][]) => p.map(([x, y]) => `${x},${y}`).join(" ");

/** The ice level's building under its rooms: the shell and its walls, the planned addition, stairs and the player benches. */
export function IceLevelBackdrop() {
  return (
    <svg className="fp-backdrop" viewBox={`0 0 ${PLAN.w} ${PLAN.h}`} aria-hidden>
      <g transform={KP_TRANSFORM}>
        <polygon className="fp-backdrop__shell" points={pts(SHELL)} />
        <polygon className="fp-backdrop__addition" points={pts(ADDITION)} />
        {STAIRS.map(([x0, y0, x1, y1]) => {
          const across = x1 - x0 < y1 - y0; // treads run across the narrow side
          const n = Math.max(3, Math.round((across ? y1 - y0 : x1 - x0) / 14));
          return (
            <g key={`${x0},${y0}`} className="fp-backdrop__stair">
              <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} />
              {Array.from({ length: n - 1 }, (_, i) => {
                const t = (i + 1) / n;
                return across ? <line key={i} x1={x0} x2={x1} y1={y0 + t * (y1 - y0)} y2={y0 + t * (y1 - y0)} />
                  : <line key={i} y1={y0} y2={y1} x1={x0 + t * (x1 - x0)} x2={x0 + t * (x1 - x0)} />;
              })}
            </g>
          );
        })}
        <rect className="fp-backdrop__benches" x={BENCHES.x0} y={BENCHES.y0} width={BENCHES.x1 - BENCHES.x0} height={BENCHES.y1 - BENCHES.y0} />
        <text className="fp-backdrop__label" x={(BENCHES.x0 + BENCHES.x1) / 2} y={(BENCHES.y0 + BENCHES.y1) / 2}>Benches</text>
      </g>
    </svg>
  );
}

/** The rink's lines, drawn inside the rink's own box so they move with it in Edit layout. */
export function RinkMarkings() {
  const { x0, y0, x1, y1 } = RINK;
  const mid = (y0 + y1) / 2;
  return (
    <svg className="fp-rink" viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} preserveAspectRatio="none" aria-hidden>
      {RINK.goal.map((x, i) => (
        <g key={x}>
          <path className="fp-rink__crease" d={`M ${x} ${mid - RINK.creaseR} A ${RINK.creaseR} ${RINK.creaseR} 0 0 ${i ? 0 : 1} ${x} ${mid + RINK.creaseR} Z`} />
          <line className="fp-rink__red" x1={x} x2={x} y1={y0} y2={y1} />
        </g>
      ))}
      {RINK.blue.map((x) => <line key={x} className="fp-rink__blue" x1={x} x2={x} y1={y0} y2={y1} />)}
      <line className="fp-rink__red fp-rink__red--centre" x1={RINK.centre} x2={RINK.centre} y1={y0} y2={y1} />
      <circle className="fp-rink__blue fp-rink__circle" cx={RINK.centreCircle.x} cy={RINK.centreCircle.y} r={RINK.centreCircle.r} />
      {RINK.faceoff.map(([cx, cy]) => (
        <g key={`${cx},${cy}`}>
          <circle className="fp-rink__red fp-rink__circle" cx={cx} cy={cy} r={RINK.faceoffR} />
          <circle className="fp-rink__dot" cx={cx} cy={cy} r={9} />
        </g>
      ))}
    </svg>
  );
}
