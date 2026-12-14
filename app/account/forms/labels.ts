import type { Status } from "@/lib/forms";

export const STATUS: Record<Status, { text: string; badge: string }> = {
  done: { text: "✓ Done", badge: "rq-badge--ok" },
  waiver: { text: "Waiver needed", badge: "rq-badge--warn" },
  conduct: { text: "Code of conduct needed", badge: "rq-badge--warn" },
  medical: { text: "Medical not reviewed", badge: "rq-badge--warn" },
  photo: { text: "Photo release", badge: "" },
};

export const ERRORS: Record<string, string> = {
  notfound: "That isn't someone you can sign for, or the link is broken.",
  invalid: "Type your full name (up to 100 characters), make a choice where asked, and try again.",
  noseason: "No season is open, so there's nothing to sign right now.",
  denied: "You can't do that here.",
};
export const errorText = (e: unknown) => (typeof e === "string" && Object.hasOwn(ERRORS, e) ? ERRORS[e] : null);

export const NOT_YOURS = "That isn't someone you can see forms for, or the link is broken.";
