"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

type Item = { slug: string; title: string; tag: string; when: string };

/** One headline at a time, changing every few seconds; stops while hovered or focused, and for reduced motion. */
export function NewsTicker({ items }: { items: Item[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || items.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setI((n) => (n + 1) % items.length), 5500);
    return () => window.clearInterval(id);
  }, [paused, items.length]);
  if (!items.length) return null;
  const go = (d: number) => setI((n) => (n + d + items.length) % items.length);

  return (
    <section className="ticker" aria-label="Club news" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="ticker__head">
        <Link href="/news" className="ticker__label">News</Link>
        <span className="ticker__nav">
          <button type="button" onClick={() => go(-1)} aria-label="Previous headline">‹</button>
          <span aria-hidden="true">{i + 1}/{items.length}</span>
          <button type="button" onClick={() => go(1)} aria-label="Next headline">›</button>
        </span>
      </div>
      <div className="ticker__window" aria-live={paused ? "polite" : "off"}>
        {items.map((n, k) => (
          <Link key={n.slug} href={`/news/${n.slug}`} className={`ticker__item${k === i ? " is-on" : ""}`} aria-hidden={k !== i} tabIndex={k === i ? 0 : -1}>
            <span className="ticker__meta">{n.tag} · {n.when}</span>
            <span className="ticker__title">{n.title}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
