"use client";
import { useState } from "react";
import { useT } from "./i18n";

export function ProfileForm({ name, csrf }: { name: string; csrf: string }) {
  const t = useT();
  const [value, setValue] = useState(name);
  const [state, setState] = useState<"idle" | "saved" | "error">("idle");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/me", { method: "POST", headers: { "Content-Type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ name: value }) }).catch(() => null);
    setState(r?.ok ? "saved" : "error");
  }
  return (
    <form className="row profile" onSubmit={save}>
      <input
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setState("idle");
        }}
        minLength={2}
        maxLength={60}
        aria-label={t("Name", "Name")}
        required
      />
      <button type="submit" className="button">
        {t("Speichern", "Save")}
      </button>
      <span className="muted" role="status">
        {state === "saved" && t("Gespeichert. Hier gilt der Name sofort, in deinen Paketen ab der nächsten Version.", "Saved. Shown here at once, in your packages from their next version.")}
      </span>
      {state === "error" && (
        <span className="field-error" role="alert">
          {t("Das hat nicht geklappt.", "That didn't work.")}
        </span>
      )}
    </form>
  );
}
