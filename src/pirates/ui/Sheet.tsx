"use client";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { Cross } from "./icons";

/** A sheet of paper laid over the game. Focus stays inside it until it is closed. */
export function Sheet({ title, onClose, children, kind = "", hideTitle = false, closable = true }: { title: string; onClose: () => void; children: ReactNode; kind?: string; hideTitle?: boolean; closable?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`p-sheet ${kind}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (closable) onClose();
      }}
      // Browsers may close a dialog without asking first, for example on a second Escape.
      onClose={() => !ref.current?.open && onClose()}
    >
      <div className="p-paper">
        <h2 id={id} className={hideTitle ? "p-hidden" : "p-sheet__title"}>
          {title}
        </h2>
        {children}
        {closable ? (
          <button type="button" className="p-close" onClick={onClose} aria-label="Close">
            <Cross />
          </button>
        ) : null}
      </div>
    </dialog>
  );
}
