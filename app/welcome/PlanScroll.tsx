"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * The ice list's scroller. On load it scrolls to what's on now, or to today's next session, so the evening
 * doesn't open on finished ones. Only when the list scrolls on its own (on a phone it is part of the page).
 */
export function PlanScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box || box.scrollHeight <= box.clientHeight) return;
    const today = box.querySelector(".plan__day--today");
    const row = today?.querySelector<HTMLElement>(".plan__row.is-now") ?? today?.querySelector<HTMLElement>(".plan__row:not(.is-done)");
    if (!today || !row || !today.querySelector(".plan__row.is-done")) return; // nothing finished yet: start at the top
    const head = today.querySelector<HTMLElement>(".plan__head")?.offsetHeight ?? 0;
    box.scrollTop = row.offsetTop - box.offsetTop - head;
  }, []);
  return <div ref={ref} className="plan__scroll">{children}</div>;
}
