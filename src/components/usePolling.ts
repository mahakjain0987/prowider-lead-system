"use client";
import { useEffect, useState } from "react";

/** Re-fetches a URL on an interval, one request at a time. Stale data stays visible on errors. */
export function usePolling<T>(url: string, intervalMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.json();
        if (!stopped) { setData(body); setError(null); }
      } catch {
        if (!stopped) setError("Connection problem. Retrying...");
      }
      if (!stopped) timer = setTimeout(load, intervalMs);
    };
    void load();
    return () => { stopped = true; clearTimeout(timer); };
  }, [url, intervalMs]);

  return { data, error };
}
