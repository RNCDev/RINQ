"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

type Item = { slug: string; title: string; tag: string; when: string; summary: string; image: string | null };

const EVERY_MS = 6500;
/** A picture for stories that have none, by who the story is for. */
const FALLBACK: Record<string, string> = { Public: "/club/public-skating.jpg", Members: "/club/group-lesson.jpg" };

/**
 * One story at a time: a picture, the headline and its first lines, changing when the thin bar under it
 * fills (so a pause holds both). Stops while hovered or focused, and for reduced motion.
 */
const REDUCE = "(prefers-reduced-motion: reduce)";
const onMotionChange = (f: () => void) => { const q = matchMedia(REDUCE); q.addEventListener("change", f); return () => q.removeEventListener("change", f); };

export function NewsTicker({ items }: { items: Item[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const still = useSyncExternalStore(onMotionChange, () => matchMedia(REDUCE).matches, () => false);
  if (!items.length) return null;
  const go = (d: number) => setI((n) => (n + d + items.length) % items.length);

  return (
    <section className="ticker" aria-label="Club news" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="ticker__head">
        <Link href="/news" className="ticker__label">News</Link>
        <span className="ticker__nav">
          {items.map((n, k) => (
            <button key={n.slug} type="button" className={`ticker__dot${k === i ? " is-on" : ""}`} onClick={() => setI(k)}
              aria-label={`Story ${k + 1}: ${n.title}`} aria-current={k === i ? "true" : undefined} />
          ))}
        </span>
      </div>
      <div className="ticker__window" aria-live={paused ? "polite" : "off"}>
        {items.map((n, k) => {
          const pic = n.image ?? FALLBACK[n.tag] ?? null;
          return (
            <Link key={n.slug} href={`/news/${n.slug}`} className={`ticker__item${k === i ? " is-on" : ""}${pic ? "" : " ticker__item--text"}`} aria-hidden={k !== i} tabIndex={k === i ? 0 : -1}>
              <span className="ticker__text">
                <span className="ticker__meta"><span className={`ticker__tag ticker__tag--${n.tag.toLowerCase()}`}>{n.tag}</span> · {n.when}</span>
                <span className="ticker__title">{n.title}</span>
                <span className="ticker__summary">{n.summary}</span>
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {pic && <img className="ticker__pic" src={pic} alt="" loading="lazy" />}
            </Link>
          );
        })}
        {!still && items.length > 1 && <span key={i} className={`ticker__bar${paused ? " is-paused" : ""}`} style={{ animationDuration: `${EVERY_MS}ms` }}
          onAnimationEnd={() => go(1)} aria-hidden="true" />}
      </div>
    </section>
  );
}
