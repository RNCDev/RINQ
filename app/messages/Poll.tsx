"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Checks every few seconds, while the tab is visible, whether anything changed (a tiny request to
 * /messages/latest), and refreshes the page's server data only when it did, so new messages appear
 * without rerunning the whole page all the time.
 */
export function Poll({ every = 5000, conversation }: { every?: number; conversation?: string }) {
  const router = useRouter();
  useEffect(() => {
    let last: string | null = null;
    let busy = false;
    const url = conversation ? `/messages/latest?c=${encodeURIComponent(conversation)}` : "/messages/latest";
    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return;
        const { stamp } = (await res.json()) as { stamp: string | null };
        if (last !== null && stamp !== last) router.refresh();
        last = stamp;
      } catch {
        // Offline for a moment: try again next time.
      } finally {
        busy = false;
      }
    };
    void check();
    const t = setInterval(check, every);
    return () => clearInterval(t);
  }, [router, every, conversation]);
  return null;
}
