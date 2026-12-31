"use client";
// "Aus GitHub holen" on /submit: the package of the newest release of the
// author's own public repository (lib/github-source.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "./i18n";
import { useRouter } from "next/navigation";
import type { PendingPackage } from "./pending-package";

export type GithubStart = { repo: string; asset?: string; auto: boolean };

// The readable part of the signed note; the server checks the signature.
export function readSource(token: string): { repo: string; tag: string; asset: string } | null {
  try {
    const raw = atob(token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

export function GithubPackage({ csrf, templateId, start, onPackage, onSignedOut }: { csrf: string; templateId: string | null; start: GithubStart | null; onPackage: (pkg: PendingPackage) => Promise<void>; onSignedOut: () => void }) {
  const t = useT();
  const router = useRouter();
  const [repo, setRepo] = useState(start?.repo ?? "");
  const [choices, setChoices] = useState<string[]>([]);
  const [state, setState] = useState<{ kind: "idle" | "loading" } | { kind: "error" | "info"; text: string }>({ kind: "idle" });

  const load = useCallback(
    async (from: string, asset?: string) => {
      setState({ kind: "loading" });
      setChoices([]);
      const r = await fetch("/api/github/package", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ repo: from, asset, template: templateId }),
      }).catch(() => null);
      const source = r?.ok ? r.headers.get("X-Package-Source") : null;
      try {
        if (r && source) {
          const bytes = await r.arrayBuffer();
          setState({ kind: "idle" });
          await onPackage({ name: readSource(source)?.asset ?? "package.flowplan-template", bytes, origin: null, source, at: Date.now() });
          return;
        }
        const data = (await r?.json()) as { choose?: string[]; error?: string; tag?: string } | undefined;
        if (r?.ok && data?.choose) {
          setChoices(data.choose);
          setState({ kind: "idle" });
          return;
        }
        if (data?.error === "no_update") {
          setState({ kind: "info", text: t(`Schon aktuell: Das neueste Release (${data.tag}) hast du bereits eingereicht.`, `Already up to date: you have submitted the newest release (${data.tag}).`) });
          return;
        }
        if (data?.error === "signed_out") {
          // The page says so itself and offers the sign-in.
          setState({ kind: "idle" });
          onSignedOut();
          return;
        }
        // Signed in again meanwhile, in another tab: the page takes over that session.
        if (data?.error === "csrf") router.refresh();
        const text = {
          invalid_repo: t("Bitte gib das Repository als name/repository an.", "Please enter the repository as name/repository."),
          repo_missing: t("Dieses öffentliche Repository gibt es nicht.", "There is no such public repository."),
          not_your_repo: t("Das Repository gehört einem anderen GitHub-Konto. Du kannst nur aus deinen eigenen einreichen.", "The repository belongs to another GitHub account. You can only submit from your own."),
          no_release: t("Das Repository hat noch kein Release.", "The repository has no release yet."),
          no_package: t("Im neuesten Release ist keine .flowplan-template-Datei.", "The newest release has no .flowplan-template file."),
          too_large: t("Das Paket ist größer als 25 MB.", "The package is larger than 25 MB."),
          rate_limited: t("Zu viele Abrufe. Bitte versuch es in einer Stunde noch einmal.", "Too many requests. Please try again in an hour."),
          csrf: t("Deine Anmeldung hat sich geändert. Versuch es noch einmal.", "Your sign-in has changed. Please try again."),
          github_unreachable: t("GitHub antwortet gerade nicht. Bitte versuch es später noch einmal.", "GitHub isn't answering right now. Please try again later."),
        }[data?.error ?? ""];
        setState({ kind: "error", text: text ?? t("Das hat nicht geklappt. Versuch es noch einmal.", "That didn't work. Please try again.") });
      } catch {
        setState({ kind: "error", text: t("Das hat nicht geklappt. Versuch es noch einmal.", "That didn't work. Please try again.") });
      }
    },
    [csrf, onPackage, onSignedOut, router, t, templateId],
  );

  // "Aus GitHub aktualisieren" on /me: fetched at once.
  const started = useRef(false);
  useEffect(() => {
    if (!start?.auto || started.current) return;
    started.current = true;
    void load(start.repo, start.asset);
  }, [load, start]);

  return (
    <form
      className="github-package"
      onSubmit={(e) => {
        e.preventDefault();
        if (repo.trim()) void load(repo);
      }}
    >
      <label className="field">
        <span>{t("Oder aus deinem GitHub-Repository", "Or from your GitHub repository")}</span>
        <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder={t("name/repository", "name/repository")} maxLength={300} autoCapitalize="none" autoComplete="off" spellCheck={false} aria-describedby="github-package-hint" />
      </label>
      <button type="submit" className="button" disabled={!repo.trim() || state.kind === "loading"}>
        {state.kind === "loading" ? t("Wird geholt …", "Fetching …") : t("Paket holen", "Fetch package")}
      </button>
      <small id="github-package-hint">{t("Nimmt die .flowplan-template-Datei aus dem neuesten Release.", "Takes the .flowplan-template file from the newest release.")}</small>
      {choices.length > 0 && (
        <div className="github-choices" role="group" aria-label={t("Welche Datei?", "Which file?")}>
          <p>{t("Das Release hat mehrere Pakete. Welches möchtest du einreichen?", "The release has several packages. Which one do you want to submit?")}</p>
          {choices.map((name) => (
            <button key={name} type="button" className="button small" onClick={() => void load(repo, name)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {(state.kind === "error" || state.kind === "info") && (
        <p className={state.kind === "error" ? "notice error" : "notice"} role="status">
          {state.text}
        </p>
      )}
    </form>
  );
}
