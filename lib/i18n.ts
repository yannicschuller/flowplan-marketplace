// Two languages: German and English. Texts sit next to each other in the
// code as t("Deutsch", "English"), like in Flowplan. Client-safe.
export type Locale = "de" | "en";
export const LOCALE_COOKIE = "mp_lang";
export const isLocale = (v: unknown): v is Locale => v === "de" || v === "en";

// The visitor's choice (header or footer switch) wins, else the browser's languages in order.
export function pickLocale(cookie: string | undefined | null, acceptLanguage: string | null | undefined): Locale {
  if (isLocale(cookie)) return cookie;
  const ranked = (acceptLanguage || "")
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => /^q=([\d.]+)$/.exec(p.trim())?.[1]).find(Boolean);
      return { lang: tag.toLowerCase().split("-")[0], q: q ? Number(q) : 1 };
    })
    .filter((x) => x.lang && x.q > 0)
    .sort((a, b) => b.q - a.q);
  for (const { lang } of ranked) if (isLocale(lang)) return lang;
  return "en";
}
// The language switches (header and footer): /lang/<locale> remembers the
// choice in the language cookie and goes back to `back` (path and query of
// the page the visitor is on).
export const switchLanguageHref = (locale: Locale, back: string) => `/lang/${locale}?next=${encodeURIComponent(back)}`;

export type T = (de: string, en: string) => string;
export const translate = (locale: Locale): T => (de, en) => (locale === "de" ? de : en);

// "1 Vorlage", "3 Vorlagen": a number with the word that fits it. `shown`:
// the number as text, where it is written with separators.
export const counted = (n: number, one: string, many: string, shown: string | number = n) => `${shown} ${n === 1 ? one : many}`;

// A text in the visitor's language, else the other one.
export const localized = (locale: Locale, value: { de?: string; en?: string }) =>
  (locale === "de" ? value.de || value.en : value.en || value.de) || "";
// The language of what localized() shows, for the `lang` attribute, so that a
// screen reader speaks it right; undefined when it is the page's own.
export function textLang(locale: Locale, value: { de?: string; en?: string }): Locale | undefined {
  const other = locale === "de" ? "en" : "de";
  return !value[locale] && value[other] ? other : undefined;
}

// A template's title in the visitor's language: the per-language title
// (template.json `titles`, official templates), else its own title.
export const localTitle = (locale: Locale, row: { title: string; title_de?: string | null; title_en?: string | null }) =>
  localized(locale, { de: row.title_de ?? "", en: row.title_en ?? "" }) || row.title;
// Its language, like textLang(); a title from before there were two is in the
// template's own language.
export const titleLang = (locale: Locale, row: { title_de?: string | null; title_en?: string | null; language: string }) =>
  row.title_de || row.title_en ? textLang(locale, { de: row.title_de ?? "", en: row.title_en ?? "" }) : row.language === "multi" || row.language === locale ? undefined : row.language;

export function formatDate(locale: Locale, at: number) {
  return new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "short", year: "numeric" }).format(at);
}
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
