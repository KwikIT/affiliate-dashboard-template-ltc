"use client";
/** Toast-style inline note for actions that would need a backend (statements, exports). Auto-dismisses after 5s. */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle, X } from "@phosphor-icons/react";
import styles from "./commissions.module.css";

export interface NoteData { title: string; body: string }

export function useNote() {
  const [note, setNote] = useState<NoteData | null>(null);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);
  const notify = useCallback((title: string, body: string) => setNote({ title, body }), []);
  const dismiss = useCallback(() => setNote(null), []);
  return { note, notify, dismiss };
}

export function Note({ note, onClose }: { note: NoteData | null; onClose: () => void }) {
  if (!note) return null;
  return (
    <div className={styles.toast} role="status" aria-live="polite">
      <CheckCircle size={20} weight="regular" style={{ color: "var(--nf-icon-success)", flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <div className={styles.toastTitle}>{note.title}</div>
        <div className={styles.toastBody}>{note.body}</div>
      </div>
      <button type="button" className={styles.toastClose} onClick={onClose} aria-label="Dismiss"><X size={16} /></button>
    </div>
  );
}
