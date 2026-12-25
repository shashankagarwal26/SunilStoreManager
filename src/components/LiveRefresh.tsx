"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Keeps data fresh for both users working at the same time (Father + Somesh):
 * refreshes server components on an interval, when the tab becomes visible
 * again and when the window regains focus. Refreshes are debounced so quick
 * focus/visibility events don't stack.
 */
export function LiveRefresh({ intervalMs = 12000 }: { intervalMs?: number }) {
  const router = useRouter();
  const lastRefreshAt = useRef(0);

  useEffect(() => {
    let disposed = false;

    const refresh = () => {
      if (disposed || document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastRefreshAt.current < 1500) return;
      lastRefreshAt.current = now;
      router.refresh();
    };

    const interval = window.setInterval(refresh, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router, intervalMs]);

  return null;
}
