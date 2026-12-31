import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { pageT } from "@/lib/page";
import { config } from "@/lib/config";
import { movedSlug, parseJsonColumn, publicTemplate, publishedVersions } from "@/lib/store";
import { LICENSE_URLS, categoryLabel, kindLabel, languageLabel, licenseLabel, type License } from "@/lib/catalog";
import { counted, formatBytes, formatDate, localTitle, localized, textLang, titleLang } from "@/lib/i18n";
import { sourceOf } from "@/lib/github-source";
import type { Analysis } from "@/lib/package";
import { templateShareMetadata } from "@/lib/marketplace-share-image";
import { Markdown } from "@/components/markdown";
import { KindIcon } from "@/components/kind-icon";
import { OfficialBadge } from "@/components/official-badge";
import { OpenInFlowplan } from "@/components/open-in-flowplan";
import { ReportButton } from "@/components/report-button";
import { drawnSrc, previewSrc, shownPreviews } from "@/components/template-card";
import { DRAWN_KINDS } from "@/lib/drawn-preview";
import { DownloadSimple } from "@phosphor-icons/react/dist/ssr/DownloadSimple";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr/ArrowLeft";
import { Globe } from "@phosphor-icons/react/dist/ssr/Globe";
import { Robot } from "@phosphor-icons/react/dist/ssr/Robot";
import { EnvelopeSimple } from "@phosphor-icons/react/dist/ssr/EnvelopeSimple";
import { Lock } from "@phosphor-icons/react/dist/ssr/Lock";
import { versionViewer } from "@/lib/workflow-viewer";
import { WorkflowViewer } from "@/components/workflow-viewer";
import { WorkflowSummary } from "@/components/workflow-summary";
import { versionStudy } from "@/lib/study-viewer";
import { FlowletFacts } from "@/components/flowlet-facts";
import { StudySamples } from "@/components/study-samples";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await pageT();
  const row = publicTemplate((await params).slug);
  if (!row) return {};
  return { title: localTitle(locale, row), description: localized(locale, { de: row.summary_de, en: row.summary_en }), ...templateShareMetadata(locale, row) };
}

export default async function TemplatePage({ params }: Props) {
  const { t, locale } = await pageT();
  const { slug } = await params;
  const row = publicTemplate(slug);
  if (!row) {
    // Renamed in flowplan-admin: the old address leads to the new one (308).
    const to = movedSlug(slug);
    if (to) permanentRedirect(`/t/${encodeURIComponent(to)}`);
    notFound();
  }
  const title = localTitle(locale, row);
  const previews = shownPreviews(row);
  const tags = parseJsonColumn<string[]>(row.tags, []);
  const analysis = parseJsonColumn<Analysis>(row.analysis, {});
  const versions = publishedVersions(row.t_id);
  const summary = { de: row.summary_de, en: row.summary_en };
  const descriptions = { de: row.description_de, en: row.description_en };
  const description = localized(locale, descriptions);
  const otherLanguage = textLang(locale, descriptions);
  const wf = analysis.workflow;
  const source = sourceOf(row);
  const viewer = row.kind === "workflow" ? await versionViewer(row, locale) : null;
  // A flashcard deck: its sample cards (lib/study-viewer.ts).
  const study = row.kind === "database" ? await versionStudy(row) : null;
  const number = (n: number) => n.toLocaleString(locale === "de" ? "de-DE" : "en-GB");

  return (
    <article className="template">
      <Link href="/#browse" className="back">
        <ArrowLeft size={14} aria-hidden="true" /> {t("Alle Vorlagen", "All templates")}
      </Link>
      <header className="template-head">
        <div className="template-title">
          <span className="badges">
            <span className="kind-badge">
              <KindIcon kind={row.kind} size={14} />
              {kindLabel(t, row.kind)}
            </span>
            {!!row.official && <OfficialBadge t={t} />}
          </span>
          <h1 lang={titleLang(locale, row)}>{title}</h1>
          <p className="lede" lang={textLang(locale, summary)}>
            {localized(locale, summary)}
          </p>
          <p className="byline">
            {t("von", "by")} <Link href={`/u/${row.author_handle}`}>{row.author_name}</Link>
            <span aria-hidden="true"> · </span>
            {t(`Version ${row.number}`, `Version ${row.number}`)}
            <span aria-hidden="true"> · </span>
            {formatDate(locale, row.published_at ?? row.t_published_at)}
          </p>
        </div>
        <div className="template-actions">
          <OpenInFlowplan
            template={{
              id: row.t_id,
              slug: row.slug,
              version: row.number,
              minVersion: row.min_version,
              sha256: row.sha256,
              title,
              kind: row.kind,
              author: row.author_name,
              license: row.license,
            }}
            defaultInstance={config.defaultInstance()}
          />
          <a className="button" href={`/api/templates/${row.slug}/download`} download rel="nofollow">
            <DownloadSimple size={16} aria-hidden="true" />
            {t("Herunterladen", "Download")}
            <span className="muted">{formatBytes(row.size)}</span>
          </a>
          <p className="counts">
            {t(`${counted(row.t_downloads, "Download", "Downloads", number(row.t_downloads))} · ${number(row.opens)}× in Flowplan geöffnet`, `${counted(row.t_downloads, "download", "downloads", number(row.t_downloads))} · opened ${number(row.opens)}× in Flowplan`)}
          </p>
        </div>
      </header>

      {!!previews.length && (
        <div className={`gallery count-${previews.length}`}>
          {previews.map((p, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p.n} src={previewSrc(row.slug, row, p.n)} alt={t(`Vorschau ${i + 1} von „${title}“`, `Preview ${i + 1} of "${title}"`)} width={960} height={600} />
          ))}
        </div>
      )}
      {/* Workflows and flashcards are shown themselves, below. */}
      {!previews.length && !viewer && !study && DRAWN_KINDS.includes(row.kind) && (
        <div className="gallery count-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={drawnSrc(row.slug, row)} alt={t(`Vorschau von „${title}“`, `Preview of "${title}"`)} width={960} height={600} />
        </div>
      )}

      {viewer && (
        <section className="workflow-view" aria-labelledby="workflow-view-title">
          <h2 id="workflow-view-title">{t("Ablauf ansehen", "Look at the flow")}</h2>
          <WorkflowViewer data={viewer} />
        </section>
      )}

      {study && (
        <section className="study-view" aria-labelledby="study-view-title">
          <h2 id="study-view-title">{t("Beispielkarten", "Sample cards")}</h2>
          <StudySamples meta={study} imageSrc={(n) => `/api/templates/${row.slug}/cards/${n}?version=${row.number}&r=${row.sha256.slice(0, 12)}`} t={t} number={number} />
        </section>
      )}

      <div className="template-body">
        <div className="template-main">
          {description ? (
            <>
              {otherLanguage && <p className="note">{t("Nur auf Englisch beschrieben.", "Only described in German.")}</p>}
              <Markdown source={description} lang={otherLanguage} />
            </>
          ) : (
            <p className="muted">{t("Keine ausführliche Beschreibung.", "No detailed description.")}</p>
          )}

          {wf && (
            <section className="box">
              <h2>{t("Was dieser Workflow tut", "What this workflow does")}</h2>
              {viewer && <WorkflowSummary view={viewer.view} t={t} />}
              <ul className="facts">
                {!viewer && (
                  <li className="plain">
                    {t(counted(wf.nodeCount, "Schritt", "Schritte"), counted(wf.nodeCount, "step", "steps"))}
                    {wf.triggers.length ? ` · ${t("startet bei", "starts on")} ${wf.triggers.map((x) => x.replace(/^trigger\./, "")).join(", ")}` : ""}
                  </li>
                )}
                {wf.hosts.length > 0 && (
                  <li>
                    <Globe size={15} aria-hidden="true" />
                    <span>
                      {t("Spricht externe Dienste an:", "Talks to external services:")} <code>{wf.hosts.join(", ")}</code>
                    </span>
                  </li>
                )}
                {wf.ai && (
                  <li>
                    <Robot size={15} aria-hidden="true" />
                    <span>{t("Nutzt KI-Schritte (deine KI-Einstellungen)", "Uses AI steps (your AI settings)")}</span>
                  </li>
                )}
                {wf.email && (
                  <li>
                    <EnvelopeSimple size={15} aria-hidden="true" />
                    <span>{t("Verschickt oder empfängt E-Mails", "Sends or receives e-mail")}</span>
                  </li>
                )}
                <li>
                  <Lock size={15} aria-hidden="true" />
                    <span>{t("Kommt pausiert an, ohne Zugangsdaten – du prüfst und aktivierst ihn selbst.", "Arrives paused, without credentials – you review and activate it yourself.")}</span>
                </li>
              </ul>
            </section>
          )}
          {analysis.flowlet && <FlowletFacts flowlet={analysis.flowlet} t={t} bytes={formatBytes} />}
          {analysis.fields !== undefined && (
            <section className="box">
              <h2>{t("Inhalt", "Contents")}</h2>
              <p>
                {[
                  t(counted(analysis.fields, "Eigenschaft", "Eigenschaften"), counted(analysis.fields, "property", "properties")),
                  t(counted(analysis.views ?? 0, "Ansicht", "Ansichten"), counted(analysis.views ?? 0, "view", "views")),
                  t(counted(analysis.rows ?? 0, "Beispieleintrag", "Beispieleinträge"), counted(analysis.rows ?? 0, "example record", "example records")),
                ].join(", ")}
              </p>
            </section>
          )}

          {versions.length > 0 && (
            <section className="versions">
              <h2>{t("Versionen", "Versions")}</h2>
              <ol>
                {versions.map((v) => (
                  <li key={v.id}>
                    <div>
                      <strong>{t(`Version ${v.number}`, `Version ${v.number}`)}</strong>
                      <span className="muted"> · {formatDate(locale, v.published_at ?? v.submitted_at)} · Flowplan ≥ {v.min_version}</span>
                      {v.changelog && <p>{v.changelog}</p>}
                    </div>
                    <a href={`/api/templates/${row.slug}/download?version=${v.number}`} download rel="nofollow">
                      {t("Herunterladen", "Download")}
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        <aside className="template-side">
          <dl className="meta">
            <dt>{t("Kategorie", "Category")}</dt>
            <dd>
              <Link href={`/?category=${row.category}#browse`}>{categoryLabel(t, row.category)}</Link>
            </dd>
            <dt>{t("Sprache", "Language")}</dt>
            <dd>{languageLabel(t, row.language)}</dd>
            <dt>{t("Benötigt", "Requires")}</dt>
            <dd>Flowplan {row.min_version}+</dd>
            <dt>{t("Lizenz", "Licence")}</dt>
            <dd>
              <a href={LICENSE_URLS[row.license as License] ?? "#"} rel="noopener noreferrer license">
                {licenseLabel(t, row.license)}
              </a>
            </dd>
            <dt>{t("Größe", "Size")}</dt>
            <dd>{formatBytes(row.size)}</dd>
            {source && (
              <>
                <dt>{t("Quelle", "Source")}</dt>
                <dd>
                  <a href={source.releaseUrl} rel="noopener noreferrer nofollow ugc">
                    {source.repo} · {source.tag}
                  </a>
                </dd>
              </>
            )}
          </dl>
          {tags.length > 0 && (
            <ul className="tags" aria-label={t("Schlagwörter", "Tags")}>
              {tags.map((tag) => (
                <li key={tag}>
                  <Link href={`/?q=${encodeURIComponent(tag)}#browse`}>#{tag}</Link>
                </li>
              ))}
            </ul>
          )}
          <p className="checksum">
            SHA-256 <code>{row.sha256.slice(0, 16)}…</code>
          </p>
          {row.kind === "flowlet" && (
            <p className="checksum">
              {t("Geprüft und signiert vom Flowplan Marketplace. Flowplan prüft die Signatur beim Installieren.", "Reviewed and signed by the Flowplan Marketplace. Flowplan checks the signature when it installs it.")}
            </p>
          )}
          <ReportButton slug={row.slug} />
        </aside>
      </div>
    </article>
  );
}
