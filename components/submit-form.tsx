"use client";
// /submit: receives a package from a Flowplan instance (contract §2) or from
// the upload field, checks it on the server (nothing stored yet), prefills
// the form and submits it. Sign-in can happen in between: the package waits
// in IndexedDB (components/pending-package.ts), with the details when the
// session ended while the form was being filled in.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useT } from "./i18n";
import { READY_MESSAGE, fromOpener, parsePackageMessage, MAX_PACKAGE_BYTES } from "@/lib/handover";
import { CATEGORIES, KINDS, LANGUAGES, LICENSES, categoryLabel, kindLabel, languageLabel, licenseLabel, LICENSE_URLS } from "@/lib/catalog";
import { LIMITS } from "@/lib/limits";
import { formatBytes } from "@/lib/i18n";
import { EMPTY_FIELDS, answerOf, formProblems, refusedFields, tagsOf, type Fields, type Problems } from "@/lib/submit-form";
import type { SubmitMode } from "@/lib/submit-target";
import type { Finding } from "@/lib/package";
import { useFocusNext } from "./focus-next";
import { clearPending, loadDetails, loadPending, saveDetails, savePending, type PendingPackage } from "./pending-package";
import { GithubPackage, readSource, type GithubStart } from "./github-package";
import { LoginOptions, type LoginConfig } from "./login-options";
import { UploadSimple } from "@phosphor-icons/react/dist/ssr/UploadSimple";
import { Warning } from "@phosphor-icons/react/dist/ssr/Warning";
import { Info } from "@phosphor-icons/react/dist/ssr/Info";
import { XCircle } from "@phosphor-icons/react/dist/ssr/XCircle";
import { CheckCircle } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { PaperPlaneTilt } from "@phosphor-icons/react/dist/ssr/PaperPlaneTilt";
import { WorkflowViewer } from "./workflow-viewer";
import { WorkflowSummary } from "./workflow-summary";
import { FlowletFacts } from "./flowlet-facts";
import type { FlowletAnalysis } from "@/lib/flowlet-bundle";
import type { ViewerData } from "@/lib/workflow-viewer";
import type { StudyMeta } from "@/lib/study-meta";
import { StudySamples } from "./study-samples";

type Inspection = {
  ok: boolean;
  manifest: { kind: string; title: string; titles?: { de?: string; en?: string }; summary: { de?: string; en?: string }; description?: { de?: string; en?: string }; category: string; tags: string[]; minVersion: string; language: string } | null;
  findings: Finding[];
  size: number;
  previews: { n: number; type: string; data: string }[];
  // A workflow's diagram and summary (lib/workflow-viewer.ts).
  viewer?: ViewerData | null;
  // A Flowlet: what it may do and its files (lib/flowlet-bundle.ts).
  analysis?: { flowlet?: FlowletAnalysis };
  // A flashcard deck's sample cards (lib/study-meta.ts), pictures as data: addresses.
  study?: { meta: StudyMeta; images: Record<string, string> } | null;
};

export function SubmitForm({ session, mode, initial, login, returnTo, englishRequired = false, githubStart = null }: { githubStart?: GithubStart | null; session: { name: string; csrf: string; github: boolean } | null; mode: SubmitMode; initial: Fields | null; login: LoginConfig; returnTo: string; englishRequired?: boolean }) {
  const t = useT();
  const locale = t("de", "en") as "de" | "en";
  const [pkg, setPkg] = useState<PendingPackage | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [checking, setChecking] = useState(false);
  const [fields, setFields] = useState<Fields>(initial ?? EMPTY_FIELDS);
  const [problems, setProblems] = useState<Problems>({});
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [handover, setHandover] = useState<"none" | "waiting" | "received" | "no-opener">("none");
  const [status, setStatus] = useState<{ kind: "idle" | "sending" | "signed-out" } | { kind: "error"; text: string; findings?: Finding[] }>({ kind: "idle" });
  const prefilled = useRef(!!initial);
  const root = useRef<HTMLDivElement>(null);
  const signIn = useRef<HTMLHeadingElement>(null);
  const focusNext = useFocusNext();
  const router = useRouter();
  // Which submission the kept package and details belong to.
  const target = mode.type === "edit" ? `edit:${mode.versionId}` : mode.type === "version" ? `version:${mode.templateId}` : "new";

  const accept = useCallback(
    // `kept`: the details came back with the package, the package fills in nothing.
    async (next: PendingPackage, save = true, kept = false) => {
      setPkg(next);
      setProblems(({ package: _, ...others }) => others);
      setInspection(null);
      setChecking(true);
      if (save) await savePending(next, target);
      try {
        const r = await fetch("/api/packages/inspect", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: next.bytes });
        const data = (await r.json()) as Inspection & { error?: string };
        if (!r.ok) throw new Error(data.error || String(r.status));
        setInspection(data);
        setPreviewUrls((old) => {
          old.forEach((u) => URL.revokeObjectURL(u));
          return data.previews.map((p) => URL.createObjectURL(new Blob([Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0))], { type: p.type })));
        });
        const m = kept ? null : data.manifest;
        if (m && !prefilled.current) {
          prefilled.current = true;
          setFields((f) => ({
            ...f,
            // Only what the package says – no guessing from `title`.
            titleDe: m.titles?.de ?? "",
            titleEn: m.titles?.en ?? "",
            summaryDe: m.summary.de ?? "",
            summaryEn: m.summary.en ?? "",
            descriptionDe: m.description?.de ?? "",
            descriptionEn: m.description?.en ?? "",
            category: m.category,
            tags: m.tags.join(", "),
            language: m.language,
            minVersion: m.minVersion,
          }));
        } else if (m)
          // A new version or an edit keeps the stored details; titles that
          // are still missing come from the package.
          setFields((f) => ({ ...f, minVersion: m.minVersion, titleDe: f.titleDe || m.titles?.de || "", titleEn: f.titleEn || m.titles?.en || "" }));
      } catch {
        setInspection({ ok: false, manifest: null, findings: [{ level: "error", code: "inspect-failed", de: "Das Paket konnte nicht geprüft werden.", en: "The package could not be checked." }], size: next.bytes.byteLength, previews: [] });
      } finally {
        setChecking(false);
      }
    },
    [target],
  );

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    let stop = () => {};
    if (params.get("handover") === "1") {
      const opener = window.opener as Window | null;
      if (!opener) setHandover("no-opener");
      else {
        setHandover("waiting");
        const onMessage = (event: MessageEvent) => {
          // Only the window that opened this page (§2.4).
          if (!fromOpener(event.source, window.opener)) return;
          const message = parsePackageMessage(event.data);
          if (!message) return;
          setHandover("received");
          void accept({ name: message.name, bytes: message.bytes, origin: event.origin, at: Date.now() });
        };
        window.addEventListener("message", onMessage);
        stop = () => window.removeEventListener("message", onMessage);
        // Nothing secret in it, so any origin may hear it (§2.2).
        opener.postMessage(READY_MESSAGE, "*");
      }
    }
    // Back from signing in (or a reload): the package that was waiting.
    if ((params.get("handover") !== "1" || params.get("restore") === "1") && params.get("github") !== "1")
      void loadPending(target).then(async (saved) => {
        const details = await loadDetails(target, saved);
        if (details) {
          prefilled.current = true;
          setFields(details);
        }
        if (saved) void accept(saved, false, !!details);
      });
    return () => stop();
  }, [accept, target]);

  // Signed out meanwhile: the details wait with the package for the next sign-in.
  const signedOut = status.kind === "signed-out";
  useEffect(() => {
    if (signedOut) void saveDetails({ target, package: pkg?.at ?? null, fields, at: Date.now() });
  }, [signedOut, target, pkg, fields]);
  const askToSignIn = useCallback(() => {
    focusNext(() => signIn.current);
    setStatus({ kind: "signed-out" });
  }, [focusNext]);

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Cleared, or choosing the same file again (corrected meanwhile) is no change to the browser.
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_PACKAGE_BYTES) {
      setInspection({ ok: false, manifest: null, findings: [{ level: "error", code: "package-too-large", de: "Das Paket ist größer als 25 MB.", en: "The package is larger than 25 MB." }], size: file.size, previews: [] });
      return;
    }
    await accept({ name: file.name, bytes: await file.arrayBuffer(), origin: null, at: Date.now() });
  }

  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => {
    setFields((f) => ({ ...f, [key]: value }));
    // Where one language is enough, typing in one settles both.
    const settled: (keyof Problems)[] = key === "summaryDe" || key === "summaryEn" ? ["summaryDe", "summaryEn"] : key === "titleDe" && !englishRequired ? ["titleDe", "titleEn"] : [key];
    setProblems((p) => Object.fromEntries(Object.entries(p).filter(([name]) => !settled.includes(name as keyof Problems))));
  };
  const needsPackage = mode.type !== "edit";
  const kindMismatch = !!inspection?.manifest && mode.type !== "new" && inspection.manifest.kind !== mode.kind;
  const packageOk = pkg ? !!inspection?.ok && !kindMismatch : !needsPackage;
  const refuse = (found: Problems) => {
    focusNext(() => root.current?.querySelector<HTMLElement>("[aria-invalid=true]"));
    setProblems(found);
    setStatus({ kind: "idle" });
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!session || checking || status.kind === "sending") return;
    const missing: Problems = packageOk
      ? {}
      : {
          package: !pkg
            ? t("Zuerst ein Paket wählen.", "Choose a package first.")
            : kindMismatch
              ? t("Das Paket hat eine andere Art als die Vorlage.", "The package is of a different kind than the template.")
              : t("Das Paket hat die Prüfung nicht bestanden.", "The package did not pass the checks."),
        };
    const found = { ...missing, ...formProblems(t, fields, { englishRequired }) };
    if (Object.keys(found).length) return refuse(found);
    setProblems({});
    setStatus({ kind: "sending" });
    const failed = t("Das hat nicht geklappt. Versuch es noch einmal.", "That didn't work. Please try again.");
    try {
      const body = new FormData();
      body.set("csrf", session.csrf);
      body.set("meta", JSON.stringify({ ...fields, tags: tagsOf(fields.tags) }));
      if (pkg) body.set("package", new Blob([pkg.bytes], { type: "application/zip" }), pkg.name);
      if (pkg?.source) body.set("source", pkg.source);
      const query = mode.type === "edit" ? `?edit=${mode.versionId}` : mode.type === "version" ? `?template=${mode.templateId}` : "";
      const r = await fetch(`/api/submissions${query}`, { method: "POST", body, headers: { "x-csrf-token": session.csrf } }).catch(() => null);
      const data = await answerOf(r);
      if (r?.ok) {
        await clearPending();
        location.href = `/me?sent=${data.versionId}`;
        return;
      }
      if (data.error === "signed_out") return askToSignIn();
      const refused = data.error === "invalid_form" ? refusedFields(t, data.fields ?? [], fields) : {};
      if (Object.keys(refused).length) return refuse(refused);
      // Signed in again meanwhile, in another tab: the page takes over that session.
      if (data.error === "csrf") router.refresh();
      const text =
        {
          package_invalid: t("Das Paket hat die Prüfung nicht bestanden.", "The package did not pass the checks."),
          pending_version: t("Eine Version dieser Vorlage wartet noch auf Prüfung.", "A version of this template is still waiting for review."),
          kind_mismatch: t("Eine neue Version muss dieselbe Art haben.", "A new version must be of the same kind."),
          rate_limited: t("Heute schon viele Einreichungen – bitte morgen weiter.", "Lots of submissions today already – please continue tomorrow."),
          csrf: t("Deine Anmeldung hat sich geändert. Versuch es noch einmal.", "Your sign-in has changed. Please try again."),
          too_large: t("Das Paket ist größer als 25 MB.", "The package is larger than 25 MB."),
        }[data.error ?? ""] ?? failed;
      setStatus({ kind: "error", text, findings: data.findings });
    } catch {
      setStatus({ kind: "error", text: failed });
    }
  }

  const mark = (name: keyof Problems, hint = false) => ({
    id: `submit-${name}`,
    "aria-invalid": problems[name] ? true : undefined,
    "aria-describedby": [problems[name] && `submit-${name}-problem`, hint && `submit-${name}-hint`].filter(Boolean).join(" ") || undefined,
  });
  const summaryHint = t("Pflicht in mindestens einer Sprache.", "Required in at least one language.");
  const source = pkg?.source ? readSource(pkg.source) : null;
  const marked = Object.keys(problems).length > 0;
  const findings = inspection?.findings ?? [];
  const order = { error: 0, warning: 1, info: 2 };
  const heading =
    mode.type === "edit"
      ? mode.status === "changes_requested"
        ? t("Überarbeiten und erneut einreichen", "Revise and resubmit")
        : t("Einreichung bearbeiten", "Edit submission")
      : mode.type === "version"
        ? t(`Neue Version von „${mode.title}“`, `New version of "${mode.title}"`)
        : t("Vorlage einreichen", "Submit a template");

  return (
    <div className="submit" ref={root}>
      <header className="page-head">
        <h1>{heading}</h1>
        <p className="lede">
          {t(
            "Wir prüfen jede Einreichung, bevor sie im Marketplace erscheint. Du siehst den Stand unter „Meine Einreichungen“.",
            'We review every submission before it appears in the marketplace. You can follow it under "My submissions".',
          )}
        </p>
      </header>

      <section className="step">
        <h2>
          <span className="step-n">1</span>
          {t("Paket", "Package")}
        </h2>
        {/* The status lines are there from the start, so that screen readers read what appears in them. */}
        <div className="step-status" role="status">
          {handover === "waiting" && !pkg && <p className="notice">{t("Warte auf das Paket aus Flowplan …", "Waiting for the package from Flowplan …")}</p>}
          {handover === "no-opener" && !pkg && (
            <p className="notice warning">
              {t("Das Fenster, aus dem du gekommen bist, ist nicht mehr verbunden. Lade die Datei stattdessen hoch.", "The window you came from is no longer connected. Upload the file instead.")}
            </p>
          )}
        </div>
        {pkg && (
          <div className="package-line">
            <strong>{pkg.name}</strong>
            <span className="muted">{formatBytes(pkg.bytes.byteLength)}</span>
            {source && <span className="muted">· {t("aus", "from")} {source.repo} · {source.tag}</span>}
            {pkg.origin && <span className="muted">· {t("aus", "from")} {new URL(pkg.origin).host}</span>}
            {inspection?.manifest && (
              <span className="kind-badge">
                {(KINDS as readonly string[]).includes(inspection.manifest.kind) ? kindLabel(t, inspection.manifest.kind) : inspection.manifest.kind}
              </span>
            )}
          </div>
        )}
        <label className="upload">
          <UploadSimple size={18} aria-hidden="true" />
          <span>
            {pkg
              ? t("Andere Datei wählen", "Choose another file")
              : mode.type === "edit"
                ? t("Neues Paket hochladen (optional)", "Upload a new package (optional)")
                : t(".flowplan-template-Datei hochladen", "Upload a .flowplan-template file")}
          </span>
          <input type="file" accept=".flowplan-template,.zip,application/zip" onChange={pickFile} {...mark("package")} />
        </label>
        <Problem name="package" text={problems.package} />
        {session?.github && <GithubPackage csrf={session.csrf} templateId={mode.type === "version" ? mode.templateId : null} start={githubStart} onPackage={accept} onSignedOut={askToSignIn} />}
        {!pkg && mode.type === "new" && (
          <p className="hint">
            {t(
              "Am einfachsten direkt aus Flowplan: im Vorlagen-, Workflow- oder Einstellungsmenü „Im Marketplace veröffentlichen…“.",
              'Easiest straight from Flowplan: "Publish in the marketplace…" in the template, workflow or settings menu.',
            )}
            {login.github && !session?.github && (
              <>
                {" "}
                {t("Mit einem GitHub-Konto angemeldet, kannst du auch aus deinen Repositorys einreichen.", "Signed in with a GitHub account, you can also submit from your repositories.")}
              </>
            )}
          </p>
        )}
        <div className="step-status" role="status">
          {checking && <p className="notice">{t("Prüfe das Paket …", "Checking the package …")}</p>}
          {kindMismatch && <p className="notice error">{t("Das Paket hat eine andere Art als die Vorlage.", "The package is of a different kind than the template.")}</p>}
          {findings.length > 0 && (
            <ul className="findings" aria-label={t("Ergebnis der Prüfung", "Check results")}>
              {[...findings]
                .sort((a, b) => order[a.level] - order[b.level])
                .map((f, i) => (
                  <li key={i} className={`finding ${f.level}`}>
                    {f.level === "error" ? <XCircle size={16} aria-hidden="true" /> : f.level === "warning" ? <Warning size={16} aria-hidden="true" /> : <Info size={16} aria-hidden="true" />}
                    <span>
                      {locale === "de" ? f.de : f.en}
                      {f.at && <code>{f.at}</code>}
                    </span>
                  </li>
                ))}
            </ul>
          )}
          {inspection?.ok && !kindMismatch && (
            <p className="notice success">
              <CheckCircle size={16} aria-hidden="true" /> {t("Paket in Ordnung.", "Package looks good.")}
            </p>
          )}
        </div>
        {inspection?.viewer && (
          <div className="workflow-view submit-workflow">
            <h3>{t("So sieht der Ablauf aus", "This is the flow")}</h3>
            <WorkflowViewer data={inspection.viewer} />
            <WorkflowSummary view={inspection.viewer.view} t={t} />
          </div>
        )}
        {inspection?.study && (
          <div className="study-view submit-study">
            <h3>{t("So sehen die Karten aus", "This is what the cards look like")}</h3>
            <StudySamples meta={inspection.study.meta} imageSrc={(n) => inspection.study?.images[String(n)] ?? null} t={t} number={(n) => n.toLocaleString(locale === "de" ? "de-DE" : "en-GB")} />
          </div>
        )}
        {inspection?.analysis?.flowlet && (
          <div className="submit-flowlet">
            <FlowletFacts flowlet={inspection.analysis.flowlet} t={t} bytes={formatBytes} Heading="h3" />
          </div>
        )}
        {previewUrls.length > 0 && (
          <div className="preview-strip">
            {previewUrls.map((url, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={url} src={url} alt={t(`Vorschau ${i + 1}`, `Preview ${i + 1}`)} />
            ))}
          </div>
        )}
      </section>

      {!session ? (
        <section className="step">
          <h2>
            <span className="step-n">2</span>
            {t("Anmelden", "Sign in")}
          </h2>
          <p>{t("Zum Einreichen brauchst du ein Konto – ohne Passwort. Dein Paket bleibt dabei hier im Browser.", "You need an account to submit – no password. Your package stays here in the browser meanwhile.")}</p>
          <LoginOptions config={login} next={returnTo} />
        </section>
      ) : (
        // noValidate: submit() marks what is missing itself, in the page's language.
        <form className="step" onSubmit={submit} noValidate>
          <h2>
            <span className="step-n">2</span>
            {t("Angaben", "Details")}
          </h2>
          {!signedOut && <p className="muted">{t(`Angemeldet als ${session.name}. Dein Name steht an der Vorlage.`, `Signed in as ${session.name}. Your name is shown on the template.`)}</p>}
          <div className="fields">
            <Field name="titleDe" problem={problems.titleDe} label={t("Titel (Deutsch, optional)", "Title (German, optional)")}>
              <input {...mark("titleDe")} value={fields.titleDe} onChange={(e) => set("titleDe", e.target.value)} maxLength={LIMITS.title} lang="de" />
            </Field>
            <Field
              name="titleEn"
              problem={problems.titleEn}
              label={t("Titel (Englisch)", "Title (English)")}
              hint={
                englishRequired
                  ? t("Pflicht: Englische Seiten zeigen ihn, deutsche den deutschen Titel, wenn es einen gibt.", "Required: English pages show it, German pages the German title if there is one.")
                  : t("Bitte angeben: Englische Seiten zeigen ihn, deutsche den deutschen Titel. Bald ist er Pflicht.", "Please add it: English pages show it, German pages the German title. It will soon be required.")
              }
            >
              <input {...mark("titleEn", true)} value={fields.titleEn} onChange={(e) => set("titleEn", e.target.value)} maxLength={LIMITS.title} required={englishRequired} lang="en" />
            </Field>
            <Field name="summaryDe" problem={problems.summaryDe} label={t("Kurzbeschreibung (Deutsch)", "Summary (German)")} hint={summaryHint} count={`${fields.summaryDe.length}/${LIMITS.summary}`}>
              <textarea {...mark("summaryDe", true)} value={fields.summaryDe} onChange={(e) => set("summaryDe", e.target.value)} maxLength={LIMITS.summary} rows={3} lang="de" />
            </Field>
            <Field name="summaryEn" problem={problems.summaryEn} label={t("Kurzbeschreibung (Englisch)", "Summary (English)")} hint={summaryHint} count={`${fields.summaryEn.length}/${LIMITS.summary}`}>
              <textarea {...mark("summaryEn", true)} value={fields.summaryEn} onChange={(e) => set("summaryEn", e.target.value)} maxLength={LIMITS.summary} rows={3} lang="en" />
            </Field>
            <Field name="descriptionDe" problem={problems.descriptionDe} label={t("Beschreibung (Deutsch, Markdown)", "Description (German, Markdown)")}>
              <textarea {...mark("descriptionDe")} value={fields.descriptionDe} onChange={(e) => set("descriptionDe", e.target.value)} maxLength={LIMITS.description} rows={7} lang="de" />
            </Field>
            <Field name="descriptionEn" problem={problems.descriptionEn} label={t("Beschreibung (Englisch, Markdown)", "Description (English, Markdown)")}>
              <textarea {...mark("descriptionEn")} value={fields.descriptionEn} onChange={(e) => set("descriptionEn", e.target.value)} maxLength={LIMITS.description} rows={7} lang="en" />
            </Field>
            <Field name="category" problem={problems.category} label={t("Kategorie", "Category")}>
              <select {...mark("category")} value={fields.category} onChange={(e) => set("category", e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(t, c)}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="language" problem={problems.language} label={t("Sprache der Vorlage", "Language of the template")}>
              <select {...mark("language")} value={fields.language} onChange={(e) => set("language", e.target.value)}>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {languageLabel(t, l)}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="tags" problem={problems.tags} label={t("Schlagwörter (mit Komma getrennt, höchstens 10)", "Tags (comma-separated, at most 10)")}>
              <input {...mark("tags")} value={fields.tags} onChange={(e) => set("tags", e.target.value)} maxLength={400} />
            </Field>
            <Field name="minVersion" problem={problems.minVersion} label={t("Benötigt Flowplan ab Version", "Requires Flowplan version")}>
              <input {...mark("minVersion")} value={fields.minVersion} onChange={(e) => set("minVersion", e.target.value)} required />
            </Field>
            {(mode.type === "version" || (mode.type === "edit" && mode.number > 1)) && (
              <Field name="changelog" problem={problems.changelog} label={t("Was ist neu? (optional)", "What's new? (optional)")} wide>
                <textarea {...mark("changelog")} value={fields.changelog} onChange={(e) => set("changelog", e.target.value)} maxLength={LIMITS.changelog} rows={3} />
              </Field>
            )}
          </div>

          <fieldset className="license" role="radiogroup" tabIndex={problems.license ? -1 : undefined} {...mark("license")}>
            <legend>{t("Lizenz", "Licence")}</legend>
            {LICENSES.map((l) => (
              <label key={l} className="radio">
                <input type="radio" name="license" value={l} checked={fields.license === l} onChange={() => set("license", l)} />
                <span>
                  <strong>{licenseLabel(t, l)}</strong>{" "}
                  {
                    {
                      "CC-BY-4.0": t("– andere dürfen sie nutzen und anpassen, wenn sie dich nennen (Standard).", "– others may use and adapt it if they credit you (default)."),
                      "CC0-1.0": t("– ohne Bedingungen, du verzichtest auf deine Rechte.", "– no conditions, you waive your rights."),
                      MIT: t("– freizügig, mit Lizenzhinweis; üblich für Code und Workflows.", "– permissive, with the licence notice; common for code and workflows."),
                    }[l]
                  }{" "}
                  <a href={LICENSE_URLS[l]} target="_blank" rel="noopener noreferrer">
                    {t("Lizenztext", "Licence text")}
                  </a>
                </span>
              </label>
            ))}
            <Problem name="license" text={problems.license} />
          </fieldset>
          <label className="checkbox">
            <input type="checkbox" checked={fields.rights} onChange={(e) => set("rights", e.target.checked)} required {...mark("rights")} />
            <span>
              {t(
                "Ich habe die Rechte an Inhalt, Bildern und Schriften und veröffentliche sie unter der gewählten Lizenz. Es sind keine persönlichen Daten oder Zugangsdaten enthalten.",
                "I hold the rights to the content, images and fonts and publish them under the chosen licence. No personal data or credentials are included.",
              )}{" "}
              <a href="/nutzungsbedingungen" target="_blank">
                {t("Nutzungsbedingungen", "Terms of use")}
              </a>
            </span>
          </label>
          <Problem name="rights" text={problems.rights} />
          {(marked || status.kind === "error") && (
            <div className="notice error" role="alert">
              <p>{status.kind === "error" ? status.text : t("Bitte prüfe die markierten Felder.", "Please check the highlighted fields.")}</p>
              {status.kind === "error" && status.findings && (
                <ul>
                  {status.findings
                    .filter((f) => f.level === "error")
                    .map((f, i) => (
                      <li key={i}>{locale === "de" ? f.de : f.en}</li>
                    ))}
                </ul>
              )}
            </div>
          )}
          <button type="submit" className="button primary big" disabled={checking || status.kind === "sending"}>
            <PaperPlaneTilt size={18} weight="bold" aria-hidden="true" />
            {status.kind === "sending" ? t("Wird gesendet …", "Sending …") : mode.type === "edit" ? t("Änderungen einreichen", "Submit changes") : t("Zur Prüfung einreichen", "Submit for review")}
          </button>
          {!pkg && needsPackage && !problems.package && <p className="hint">{t("Zuerst ein Paket wählen.", "Choose a package first.")}</p>}
        </form>
      )}
      {session && signedOut && (
        <section className="step">
          <h2 ref={signIn} tabIndex={-1}>
            {t("Du bist nicht mehr angemeldet", "You are no longer signed in")}
          </h2>
          <p>{t("Melde dich wieder an, um die Vorlage einzureichen. Dein Paket und deine Angaben bleiben dabei hier im Browser.", "Sign in again to submit the template. Your package and your details stay here in the browser meanwhile.")}</p>
          <LoginOptions config={login} next={returnTo} />
        </section>
      )}
    </div>
  );
}

// A field: its label, the control, and under it what is wrong and what helps.
// mark() in the form ties both to the control by these ids.
function Field({ name, label, problem, hint, count, wide, children }: { name: keyof Fields; label: string; problem?: string; hint?: string; count?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`field${wide ? " wide" : ""}`}>
      <label htmlFor={`submit-${name}`}>{label}</label>
      {children}
      <Problem name={name} text={problem} />
      {(hint || count) && (
        <div className="field-notes">
          {hint && <small id={`submit-${name}-hint`}>{hint}</small>}
          {count && <small className="field-count">{count}</small>}
        </div>
      )}
    </div>
  );
}
const Problem = ({ name, text }: { name: keyof Problems; text?: string }) =>
  text ? (
    <p id={`submit-${name}-problem`} className="field-error">
      {text}
    </p>
  ) : null;
