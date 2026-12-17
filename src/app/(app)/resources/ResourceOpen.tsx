"use client";
import { useEffect, useState } from "react";
import { ArrowSquareOut, Check } from "@phosphor-icons/react";

/** "Open" action for a library item. There is no file store behind the prototype, so it shows an inline confirmation instead. */
export function ResourceOpen({ label = "Open" }: { label?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 2200);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button type="button" className="nf-btn is-text is-sm" onClick={() => setDone(true)} aria-live="polite" style={{ minWidth: 72, justifyContent: "flex-end" }}>
      {done ? <><Check size={16} /> Opening</> : <>{label} <ArrowSquareOut size={16} /></>}
    </button>
  );
}
