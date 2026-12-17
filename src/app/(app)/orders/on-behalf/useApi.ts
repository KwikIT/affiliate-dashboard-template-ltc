"use client";
import { useEffect, useState } from "react";

export type Load<T> = { state: "loading" } | { state: "error"; status: number; message: string } | { state: "ok"; data: T };

// GETs a /api/obo route. The BFF's error body is { error: { message } }, already safe to show.
export function useApi<T>(url: string | null): Load<T> {
  const [load, setLoad] = useState<Load<T>>({ state: "loading" });
  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    setLoad({ state: "loading" });
    fetch(url, { signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        setLoad(res.ok ? { state: "ok", data: body as T } : { state: "error", status: res.status, message: body?.error?.message ?? "Something went wrong. Try again." });
      })
      .catch((err) => { if (err?.name !== "AbortError") setLoad({ state: "error", status: 0, message: "Could not reach the server. Try again." }); });
    return () => ctrl.abort();
  }, [url]);
  return load;
}

export interface Member { repDid: string; firstName: string | null; lastName: string | null; email: string | null }

export const nameOf = (m: Member) => [m.firstName, m.lastName].filter(Boolean).join(" ") || m.repDid;
