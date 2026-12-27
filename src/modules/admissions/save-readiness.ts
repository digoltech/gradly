"use client";

import { useCallback, useEffect } from "react";

const preparationInterval = 4 * 60_000;
let attemptedAt = Date.now();
let preparing = false;

export function useSaveReadiness(enabled: boolean) {
  const prepare = useCallback(() => {
    if (
      !enabled ||
      document.visibilityState !== "visible" ||
      preparing ||
      Date.now() - attemptedAt < preparationInterval
    )
      return;
    attemptedAt = Date.now();
    preparing = true;
    void fetch("/api/workspace/prepare", {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    })
      .catch(() => undefined)
      .finally(() => {
        preparing = false;
      });
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    // A newly rendered editor has already fetched its data from the server.
    attemptedAt = Date.now();
    window.addEventListener("focus", prepare);
    document.addEventListener("visibilitychange", prepare);
    return () => {
      window.removeEventListener("focus", prepare);
      document.removeEventListener("visibilitychange", prepare);
    };
  }, [enabled, prepare]);

  return prepare;
}
