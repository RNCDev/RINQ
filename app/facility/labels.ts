export const WO_STATUS: Record<string, string> = { open: "Open", assigned: "Assigned", waiting: "Waiting on parts", done: "Done", cancelled: "Cancelled" };
export const WO_STATUS_BADGE: Record<string, string> = { open: "rq-badge--warn", assigned: "rq-badge--info", waiting: "rq-badge--warn", done: "rq-badge--ok", cancelled: "" };
export const PRIORITY: Record<string, string> = { urgent: "Urgent", normal: "Normal", low: "Low" };
/** "Dec 14". The club is in Philadelphia, as on the Account page. */
export const day = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
