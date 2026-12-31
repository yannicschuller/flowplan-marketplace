"use client";
// "Melden": anyone can report a template, no account needed (rate-limited).
// The form opens in a dialog (a sheet on phones), the reasons as cards.
import { useRef, useState } from "react";
import { useT } from "./i18n";
import { useFocusNext } from "./focus-next";
import { REPORT_REASONS, reportReasonLabel } from "@/lib/report-reasons";
import { Flag } from "@phosphor-icons/react/dist/ssr/Flag";
import { Sheet } from "./sheet";

export function ReportButton({ slug }: { slug: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "limited" | "error">("idle");
  const thanks = useRef<HTMLParagraphElement>(null);
  const focusNext = useFocusNext();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const r = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, reason, text }) }).catch(() => null);
    const next = r?.ok ? "sent" : r?.status === 429 ? "limited" : "error";
    setState(next);
    // Closed with Escape while it was being sent: the error needs the dialog.
    setOpen(next !== "sent");
    if (next === "sent") focusNext(() => thanks.current);
  }

  if (state === "sent")
    return (
      <p className="notice success" role="status" ref={thanks} tabIndex={-1}>
        {t("Danke! Wir sehen uns das an.", "Thanks! We'll take a look.")}
      </p>
    );
  return (
    <>
      <button type="button" className="button ghost small report" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Flag size={14} aria-hidden="true" />
        {t("Melden", "Report")}
      </button>
      <Sheet open={open} busy={state === "sending"} onClose={() => setOpen(false)} title={t("Vorlage melden", "Report this template")}>
        <form className="sheet-form" onSubmit={send}>
          <div className="sheet-body">
            <fieldset className="group">
              <legend>{t("Was stimmt nicht?", "What's wrong?")}</legend>
              <div className="choice-cards">
                {REPORT_REASONS.map((r) => (
                  <label key={r} className="choice-card">
                    <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} required />
                    <span>{reportReasonLabel(t, r)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="group">
              <label htmlFor="report-text" className="group-label">
                {t("Details (optional)", "Details (optional)")}
              </label>
              <textarea id="report-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={3} />
            </div>
            {state === "limited" && (
              <p className="field-error" role="alert">
                {t("Zu viele Meldungen – bitte versuch es später.", "Too many reports – please try again later.")}
              </p>
            )}
            {state === "error" && (
              <p className="field-error" role="alert">
                {t("Das hat nicht geklappt.", "That didn't work.")}
              </p>
            )}
          </div>
          <div className="sheet-foot">
            <button type="button" className="button" onClick={() => setOpen(false)} disabled={state === "sending"}>
              {t("Abbrechen", "Cancel")}
            </button>
            <button type="submit" className="button primary" disabled={!reason || state === "sending"}>
              {t("Meldung senden", "Send report")}
            </button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
