import Link from "next/link";
import { KindIcon } from "./kind-icon";
import { OfficialBadge } from "./official-badge";
import { kindLabel } from "@/lib/catalog";
import { localTitle, localized, textLang, titleLang, translate, type Locale } from "@/lib/i18n";
import { parseJsonColumn, type PreviewInfo, type PublicRow } from "@/lib/store";
import { DRAWING, DRAWN_KINDS } from "@/lib/drawn-preview";
import { DownloadSimple } from "@phosphor-icons/react/dist/ssr/DownloadSimple";

// `r` (the package's SHA-256 prefix) changes when an admin edits the previews of a version in place.
export const previewSrc = (slug: string, version: { number: number; sha256: string }, n = 1) =>
  `/api/templates/${slug}/previews/${n}?version=${version.number}&r=${version.sha256.slice(0, 12)}`;

// The pictures to show. None: drawn from the content (lib/drawn-preview.ts).
// The built-in documents and databases are drawn too, unlike their packages'
// plain page pictures, unless an admin gave them pictures of their own.
export function shownPreviews(row: PublicRow): PreviewInfo[] {
  if (row.official && (row.kind === "document" || row.kind === "database") && !("previews" in parseJsonColumn<Record<string, unknown>>(row.admin_overrides, {}))) return [];
  return parseJsonColumn<PreviewInfo[]>(row.previews, []);
}
export const drawnSrc = (slug: string, version: { number: number; sha256: string }) => `${previewSrc(slug, version, 0)}&d=${DRAWING}`;

export function TemplateCard({ row, locale }: { row: PublicRow; locale: Locale }) {
  const t = translate(locale);
  const previews = shownPreviews(row);
  const summary = { de: row.summary_de, en: row.summary_en };
  return (
    <article className="card">
      <Link href={`/t/${row.slug}`} className="card-link">
        <div className={`card-preview kind-${row.kind}`}>
          {previews.length || DRAWN_KINDS.includes(row.kind) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previews.length ? previewSrc(row.slug, row) : drawnSrc(row.slug, row)} alt="" loading="lazy" width={480} height={300} />
          ) : (
            <span className="card-placeholder">
              <KindIcon kind={row.kind} size={40} />
            </span>
          )}
        </div>
        <div className="card-body">
          <span className="badges">
            <span className="kind-badge">
              <KindIcon kind={row.kind} size={14} />
              {kindLabel(t, row.kind)}
            </span>
            {!!row.official && <OfficialBadge t={t} />}
          </span>
          <h3 lang={titleLang(locale, row)}>{localTitle(locale, row)}</h3>
          <p lang={textLang(locale, summary)}>{localized(locale, summary)}</p>
          <div className="card-meta">
            <span>{row.author_name}</span>
            <span className="card-count" title={t("Heruntergeladen oder in Flowplan geöffnet", "Downloaded or opened in Flowplan")}>
              <DownloadSimple size={13} aria-hidden="true" />
              {(row.t_downloads + row.opens).toLocaleString(locale === "de" ? "de-DE" : "en-GB")}
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}
