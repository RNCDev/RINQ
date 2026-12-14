import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { clock, hourLabel } from "@/lib/cal";

/** One block on a lane: minutes after local midnight. tone is a program colour (blue, teal…) or "muted" for other people's ice. */
export type TimelineBlock = {
  id: string; start: number; end: number; title: string; sub?: string;
  tone: string; strong?: boolean; tentative?: boolean; closed?: boolean; href?: string;
  /** On a split lane: which half of the sheet. */ part?: "full" | "east" | "west";
  /** Drawn, but does not stretch the hour axis (an all-day closure). */ noAxis?: boolean;
};
export type TimelineLane = { key: string; label: ReactNode; sub?: string; blocks: TimelineBlock[]; empty?: string;
  /** East half on top, west half below; full-sheet blocks span both. */ split?: boolean; /** A now-line on this lane only. */ nowMin?: number | null; today?: boolean };

/**
 * A day laid out on the clock: one row (lane) per person, room or sheet, an hour axis, and the red now-line.
 * The axis spans the blocks shown (whole hours, at least four), so a morning closure or a late game is never clipped.
 * nowMin is drawn only when it falls inside the axis; pass null for any day but today.
 */
export function DayTimeline({ lanes, nowMin, label, labelW = 132 }: { lanes: TimelineLane[]; nowMin: number | null; label: string; labelW?: number }) {
  const all = lanes.flatMap((l) => l.blocks).filter((b) => !b.noAxis);
  let a = all.length ? Math.floor(Math.min(...all.map((b) => b.start)) / 60) : 16;
  let z = all.length ? Math.ceil(Math.max(...all.map((b) => b.end)) / 60) : 22;
  if (nowMin !== null && nowMin >= a * 60 - 90 && nowMin < a * 60) a = Math.floor(nowMin / 60);
  while (z - a < 4) { if (z < 24) z++; else a--; }
  const span = (z - a) * 60;
  const pct = (m: number) => `${(((m - a * 60) / span) * 100).toFixed(3)}%`;
  const step = z - a > 10 ? 2 : 1;
  const hours = Array.from({ length: Math.floor((z - a) / step) }, (_, i) => a + i * step);
  const showNow = nowMin !== null && nowMin >= a * 60 && nowMin <= z * 60;
  return (
    <div className="tl" role="group" aria-label={label} style={{ "--tl-label": `${labelW}px` } as CSSProperties}>
      <div className="tl__scroll">
        <div className="tl__grid">
          <div className="tl__row tl__row--axis" aria-hidden="true">
            <span />
            <div className="tl__axis">{hours.map((h) => <span key={h} style={{ left: pct(h * 60) }}>{hourLabel(h)}</span>)}</div>
          </div>
          {lanes.map((l) => (
            <div key={l.key} className={`tl__row${l.today ? " tl__row--today" : ""}`}>
              <div className="tl__who">{l.label}{l.sub && <small>{l.sub}</small>}</div>
              <div className={`tl__lane${l.split ? " tl__lane--split" : ""}`}>
                {l.nowMin != null && l.nowMin >= a * 60 && l.nowMin <= z * 60 && <span className="tl__lanenow" style={{ left: pct(l.nowMin) }} aria-hidden="true" />}
                {hours.map((h) => <span key={h} className="tl__tick" style={{ left: pct(h * 60) }} aria-hidden="true" />)}
                {l.blocks.length === 0 && l.empty && <span className="tl__empty">{l.empty}</span>}
                {l.blocks.map((b) => {
                  const cls = `tl__blk tl__blk--${b.tone}${l.split && b.part && b.part !== "full" ? ` tl__blk--${b.part}` : ""}${b.strong ? " tl__blk--strong" : ""}${b.tentative ? " tl__blk--tentative" : ""}${b.closed ? " tl__blk--closed" : ""}`;
                  const text = `${b.title}, ${clock(b.start)} to ${clock(b.end)}${b.sub ? `, ${b.sub}` : ""}`;
                  const s0 = Math.max(b.start, a * 60), s1 = Math.min(b.end, z * 60);
                  const style = { left: pct(s0), width: `${(((s1 - s0) / span) * 100).toFixed(3)}%` };
                  const body = <><span className="tl__t">{b.title}</span>{b.sub && <span className="tl__s">{b.sub}</span>}</>;
                  return b.href
                    ? <Link key={b.id} className={cls} style={style} href={b.href} title={text} aria-label={text}>{body}</Link>
                    : <span key={b.id} className={cls} style={style} title={text} aria-label={text}>{body}</span>;
                })}
              </div>
            </div>
          ))}
          {showNow && <div className="tl__now" style={{ left: `calc(var(--tl-label) + (100% - var(--tl-label)) * ${((nowMin! - a * 60) / span).toFixed(4)})` }}><span>Now</span></div>}
        </div>
      </div>
    </div>
  );
}
