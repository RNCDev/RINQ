"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { HERO_PHOTOS } from "./photos";

/** The welcome backdrop: swipe, use the arrows, or press ← → to try each photo. */
export function HeroPhotos({ start }: { start: number }) {
  const [i, setI] = useState(start);
  const n = HERO_PHOTOS.length;
  const go = useCallback((to: number) => setI(((to % n) + n) % n), [n]);
  const downX = useRef<number | null>(null);

  // Keep ?photo= in the address bar, so a choice is easy to share.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("photo", String(i + 1));
    window.history.replaceState(null, "", url);
  }, [i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowRight") go(i + 1);
      if (e.key === "ArrowLeft") go(i - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, go]);

  const photo = HERO_PHOTOS[i];
  return (
    <div
      className="hero"
      onPointerDown={(e) => { downX.current = e.clientX; }}
      onPointerUp={(e) => {
        if (downX.current === null) return;
        const dx = e.clientX - downX.current;
        downX.current = null;
        if (Math.abs(dx) > 40) go(dx < 0 ? i + 1 : i - 1);
      }}
    >
      {HERO_PHOTOS.map((p, k) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={p.src} src={p.src} alt={k === i ? p.alt : ""} aria-hidden={k !== i}
          className={`hero__img${k === i ? " hero__img--on" : ""}`} style={{ objectPosition: p.focus }}
          loading={k === i || k === start ? "eager" : "lazy"} draggable={false} />
      ))}
      <div className="hero__shade" aria-hidden="true" />
      <div className="hero__bar">
        <div className="hero__nav" role="group" aria-label="Background photo">
          <button type="button" className="hero__btn" onClick={() => go(i - 1)} aria-label="Previous photo">‹</button>
          <span className="hero__count" aria-live="polite">{i + 1} / {n}<span className="hero__label"> · {photo.label}</span></span>
          <button type="button" className="hero__btn" onClick={() => go(i + 1)} aria-label="Next photo">›</button>
        </div>
        <div className="hero__dots">
          {HERO_PHOTOS.map((p, k) => (
            <button key={p.src} type="button" className={`hero__dot${k === i ? " hero__dot--on" : ""}`}
              onClick={() => go(k)} aria-label={`Photo ${k + 1}: ${p.label}`} aria-current={k === i ? "true" : undefined} />
          ))}
        </div>
        <p className="hero__credit">
          {photo.credit?.license ? (
            <>Photo: <a href={photo.credit.source}>{photo.credit.author}</a>, <a href={photo.credit.licenseUrl}>{photo.credit.license}</a>, via Wikimedia Commons</>
          ) : photo.credit ? (
            <>Photo: <a href={photo.credit.source}>{photo.credit.author}</a></>
          ) : null}
        </p>
      </div>
    </div>
  );
}
