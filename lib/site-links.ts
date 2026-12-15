// The addresses of flowplan.org (flowplan-website) that the header and footer
// link to, per language: the website keeps German pages under /de and English
// ones under /en (as in flowplan-billing's lib/site-links.ts). Client-safe.
import type { Locale } from "./i18n";

export const WEBSITE_URL = "https://flowplan.org";
export const DOCS_URL = "https://docs.flowplan.org";
export const SOURCE_URL = "https://github.com/yannicschuller/flowplan-marketplace";

export function websiteLinks(locale: Locale) {
  const home = `${WEBSITE_URL}/${locale}`;
  return {
    home,
    features: `${home}#features`,
    download: `${home}/download`,
    docs: `${DOCS_URL}/${locale}`,
  };
}
