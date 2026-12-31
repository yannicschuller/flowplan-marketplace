// The way through a list that is longer than one page (lib/store.ts templatesPage).
import Link from "next/link";
import type { T } from "@/lib/i18n";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr/ArrowLeft";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr/ArrowRight";

export const pageLabel = (t: T, page: number, pages: number) => t(`Seite ${page} von ${pages}`, `Page ${page} of ${pages}`);

export function Pager({ page, pages, href, t }: { page: number; pages: number; href: (page: number) => string; t: T }) {
  if (pages < 2) return null;
  return (
    <nav className="pager" aria-label={t("Seiten", "Pages")}>
      {page > 1 && (
        <Link href={href(page - 1)} rel="prev" className="button">
          <ArrowLeft size={15} aria-hidden="true" /> {t("Vorherige", "Previous")}
        </Link>
      )}
      <span className="muted">{pageLabel(t, page, pages)}</span>
      {page < pages && (
        <Link href={href(page + 1)} rel="next" className="button">
          {t("Nächste", "Next")} <ArrowRight size={15} aria-hidden="true" />
        </Link>
      )}
    </nav>
  );
}
