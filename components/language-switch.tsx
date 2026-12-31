"use client";
// The language switches in the site header ("DE / EN") and footer
// ("Deutsch · English"): links to /lang/<locale> (app/lang/[locale]/route.ts,
// which only sets the language cookie and goes back to the page the visitor
// is on), the current language marked. Plain links: keyboard accessible, and
// they work before the script has loaded. The page comes from the router,
// because the root layout around them is not rendered again when it changes.
import { usePathname, useSearchParams } from "next/navigation";
import { switchLanguageHref, type Locale } from "@/lib/i18n";
import { useLocale, useT } from "./i18n";

const LANGUAGES: { locale: Locale; short: string; name: string }[] = [
  { locale: "de", short: "DE", name: "Deutsch" },
  { locale: "en", short: "EN", name: "English" },
];

function useHere() {
  const path = usePathname() ?? "/";
  const query = useSearchParams()?.toString();
  return query ? `${path}?${query}` : path;
}

export function LanguageSwitch() {
  const t = useT();
  const locale = useLocale();
  const here = useHere();
  return (
    <nav className="header-lang" aria-label={t("Sprache", "Language")}>
      {LANGUAGES.map((l) => (
        <a
          key={l.locale}
          href={switchLanguageHref(l.locale, here)}
          hrefLang={l.locale}
          lang={l.locale}
          // The name contains the visible "DE"/"EN" (label in name).
          aria-label={l.name}
          title={l.name}
          aria-current={l.locale === locale ? "true" : undefined}
        >
          {l.short}
        </a>
      ))}
    </nav>
  );
}

export function FooterLanguages() {
  const t = useT();
  const locale = useLocale();
  const here = useHere();
  return (
    <span className="lang-switch" role="group" aria-label={t("Sprache", "Language")}>
      {LANGUAGES.map((l, i) => (
        <span key={l.locale} lang={l.locale}>
          {i > 0 && " · "}
          {l.locale === locale ? (
            <strong>{l.name}</strong>
          ) : (
            <a href={switchLanguageHref(l.locale, here)} hrefLang={l.locale}>
              {l.name}
            </a>
          )}
        </span>
      ))}
    </span>
  );
}
