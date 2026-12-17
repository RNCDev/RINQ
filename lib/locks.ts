/**
 * Held (as a session advisory lock) while the demo data is being reloaded. Page-view catch-ups try a shared
 * hold on it and skip when they can't get one, so no page waits on the reload or trips over half-deleted rows.
 */
export const DEMO_RESET_LOCK = "rinq:demo-reset";
