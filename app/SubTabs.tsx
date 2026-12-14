"use client";

import { Children, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type SubTab = { id: string; label: string; count?: number; tone?: "bad" | "warn" };

/**
 * Sub-tabs: one block of a page at a time, so a page is a header and a few tabs, not an endless scroll.
 * Children are the panels, in the same order as tabs. The picked tab is kept in the URL hash (#tab-<id>),
 * so a reload or a shared link opens the same tab; arrow keys move between tabs.
 */
export function SubTabs({ tabs, children, label }: { tabs: SubTab[]; children: ReactNode; label: string }) {
  const panels = Children.toArray(children);
  const [cur, setCur] = useState(tabs[0]?.id);
  const base = useId();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.replace(/^#tab-/, "");
      if (tabs.some((t) => t.id === id)) setCur(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [tabs]);
  const pick = (id: string, focus = false) => {
    setCur(id);
    history.replaceState(null, "", `#tab-${id}`);
    if (focus) list.current?.querySelector<HTMLButtonElement>(`[data-tab="${id}"]`)?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === cur);
    const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (j === null) return;
    e.preventDefault();
    pick(tabs[(j + tabs.length) % tabs.length].id, true);
  };
  return (
    <div className="subtabs">
      <div ref={list} className="rq-tabs subtabs__list" role="tablist" aria-label={label} onKeyDown={onKey}>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" className="rq-tab" data-tab={t.id} id={`${base}-${t.id}`} aria-controls={`${base}-${t.id}-p`}
            aria-selected={cur === t.id} tabIndex={cur === t.id ? 0 : -1} onClick={() => pick(t.id)}>
            {t.label}
            {t.count !== undefined && t.count > 0 && <span className={`subtabs__count${t.tone ? ` subtabs__count--${t.tone}` : ""}`}>{t.count}</span>}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div key={t.id} role="tabpanel" id={`${base}-${t.id}-p`} aria-labelledby={`${base}-${t.id}`} hidden={cur !== t.id} className="subtabs__panel">
          {panels[i]}
        </div>
      ))}
    </div>
  );
}
