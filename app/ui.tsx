/** Small server-rendered building blocks on top of the design system's rq- classes. */
import type { ReactNode } from "react";

export const initials = (first: string, last?: string) =>
  `${first.trim()[0] ?? ""}${(last ?? "").trim()[0] ?? ""}`.toUpperCase();

export function Avatar({ first, last, color = "slate", size, label }: { first: string; last?: string; color?: string; size?: "sm"; label?: string }) {
  const cls = `rq-avatar${size ? ` rq-avatar--${size}` : ""}${color !== "slate" ? ` rq-avatar--${color}` : ""}`;
  return label
    ? <span className={cls} role="img" aria-label={label}>{initials(first, last)}</span>
    : <span className={cls} aria-hidden="true">{initials(first, last)}</span>;
}

const ICONS: Record<string, ReactNode> = {
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  car: <path d="M5 17h14M6 17l1.5-6h9L18 17M8 21v-4M16 21v-4" />,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 17h.01" /></>,
  users: <><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6" /></>,
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />,
  shield: <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" />,
  home: <path d="M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  chat: <path d="M4 5h16v11H9l-5 4V5Z" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" />,
};
export function Icon({ name, size = 20 }: { name: keyof typeof ICONS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

export function Insight({ tone, icon, eyebrow, title, text, action }: {
  tone: "ok" | "info" | "warn" | "bad"; icon: string; eyebrow: string; title: ReactNode; text?: ReactNode; action?: ReactNode;
}) {
  return (
    <div className="rq-insight">
      <span className={`rq-iconchip rq-iconchip--${tone}`}><Icon name={icon} /></span>
      <div className="rq-insight__body">
        <div className="rq-insight__eyebrow" style={{ color: `var(--${tone}-ink)` }}>{eyebrow}</div>
        <div className="rq-insight__title">{title}</div>
        {text && <div className="rq-insight__text">{text}</div>}
      </div>
      {action}
    </div>
  );
}

export function PageHead({ eyebrow, title, sub, children }: { eyebrow: ReactNode; title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page__head">
      <div>
        <div className="rq-label">{eyebrow}</div>
        <h1 className="rq-h display-lg page__title">{title}</h1>
        {sub && <p className="page__sub">{sub}</p>}
      </div>
      {children && <div className="page__actions">{children}</div>}
    </div>
  );
}

export const usd = (cents: number) =>
  `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "in 3 h 05 min", "in 40 min"; empty beyond 12 hours, where the day and time say enough. */
export function countdown(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m >= 12 * 60) return "";
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  return `in ${h} h ${String(m % 60).padStart(2, "0")} min`;
}
