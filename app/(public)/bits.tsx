import type { ReactNode } from "react";

export const longDate = (ymd: string, year = false) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
export const shortDate = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function PubHead({ eyebrow, title, sub, children }: { eyebrow: ReactNode; title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="pubhead">
      <div>
        <span className="rq-label">{eyebrow}</span>
        <h1 className="pubhead__title">{title}</h1>
        {sub && <p className="pubhead__sub">{sub}</p>}
      </div>
      {children && <div className="pubhead__actions">{children}</div>}
    </div>
  );
}

export function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="facts">
      {rows.map(([k, v]) => (
        <div key={k} className="facts__row"><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}

export function AboutTabs({ current }: { current: "about" | "rink" | "visit" }) {
  const tabs = [["about", "/about", "Mission & history"], ["rink", "/about/rink", "The rink"], ["visit", "/about/visit", "Visit & contact"]] as const;
  return (
    <nav className="rq-tabs subtabs" aria-label="About">
      {tabs.map(([k, href, label]) => (
        <a key={k} className="rq-tab" href={href} aria-current={current === k ? "page" : undefined}>{label}</a>
      ))}
    </nav>
  );
}
