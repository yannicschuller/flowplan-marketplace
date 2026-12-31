"use client";
// A modal dialog in the look of Flowplan's dialogs: title and close at the
// top, content, a footer with the actions on the right – a bottom sheet on
// phones. Native <dialog> (focus trap, Esc, inert page); `open` drives it.
import { useEffect, useId, useRef } from "react";
import { X } from "@phosphor-icons/react/dist/ssr/X";
import { useT } from "./i18n";

export function Sheet({
  open,
  onClose,
  title,
  alert,
  busy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  // A question that needs an answer (role alertdialog).
  alert?: boolean;
  // Work is running: it stays open. A browser may close it all the same (a
  // second Escape), so onClose always follows and a failure opens it again.
  busy?: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      role={alert ? "alertdialog" : undefined}
      aria-labelledby={titleId}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClose={onClose}
      // A click on the backdrop (the dialog element itself) closes it.
      onClick={(e) => {
        if (e.target === ref.current && !busy) onClose();
      }}
    >
      <div className="sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label={t("Schließen", "Close")}>
          <X size={16} weight="bold" aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
