"use client";
// "Zurückziehen" on "Meine Einreichungen": asks in a dialog (a sheet on
// phones) instead of the browser's confirm().
import { useState } from "react";
import { useT } from "./i18n";
import { Sheet } from "./sheet";

export function WithdrawButton({ versionId, csrf, published, title }: { versionId: string; csrf: string; published: boolean; title: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function withdraw() {
    setBusy(true);
    setFailed(false);
    const r = await fetch(`/api/submissions/${versionId}/withdraw`, { method: "POST", headers: { "x-csrf-token": csrf } }).catch(() => null);
    if (r?.ok) location.reload();
    else {
      setBusy(false);
      setFailed(true);
      setOpen(true);
    }
  }
  return (
    <>
      <button type="button" className="button small danger" aria-haspopup="dialog" onClick={() => setOpen(true)} disabled={busy}>
        {t("Zurückziehen", "Withdraw")}
      </button>
      <Sheet
        open={open}
        alert
        busy={busy}
        onClose={() => setOpen(false)}
        title={published ? t("Aus dem Marketplace nehmen?", "Take it out of the marketplace?") : t("Einreichung zurückziehen?", "Withdraw this submission?")}
      >
        <div className="sheet-body">
          <p className="sheet-subject">{title}</p>
          <p>
            {published
              ? t(
                  "Die Vorlage verschwindet aus dem Marketplace. Das kann nicht rückgängig gemacht werden – willst du sie wieder zeigen, reichst du sie neu ein.",
                  "The template disappears from the marketplace. This can't be undone – to show it again, you submit it anew.",
                )
              : t(
                  "Das Prüfteam sieht die Einreichung dann nicht mehr. Du kannst sie später neu einreichen.",
                  "The review team will no longer see the submission. You can submit it again later.",
                )}
          </p>
          {failed && (
            <p className="field-error" role="alert">
              {t("Das hat nicht geklappt. Versuch es gleich noch einmal.", "That didn't work. Please try again in a moment.")}
            </p>
          )}
        </div>
        <div className="sheet-foot">
          <button type="button" className="button" onClick={() => setOpen(false)} disabled={busy} autoFocus>
            {t("Abbrechen", "Cancel")}
          </button>
          <button type="button" className="button destructive" onClick={withdraw} disabled={busy}>
            {published ? t("Aus dem Marketplace nehmen", "Take it out") : t("Zurückziehen", "Withdraw")}
          </button>
        </div>
      </Sheet>
    </>
  );
}
