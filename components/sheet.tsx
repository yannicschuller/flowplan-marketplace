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
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  // A question that needs an answer (role alertdialog).
  alert?: boolean;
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
      onClose={onClose}
      // A click on the backdrop (the dialog element itself) closes it.
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("Schließen", "Close")}>
          <X size={16} weight="bold" aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
