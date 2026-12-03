"use client";

import { useEffect, useEffectEvent } from "react";

/**
 * Sends an analytics event when `key` becomes non-null or changes, not on every data refresh. Coming back to a page
 * Next.js kept hidden runs the effect again, which counts as a new view.
 */
export function useTrackEvent(key: string | null, send: () => void) {
  const onKey = useEffectEvent(send);
  useEffect(() => {
    if (key !== null) onKey();
  }, [key]);
}
