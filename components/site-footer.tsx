import Link from "next/link";
import { BrandMark } from "./brand-mark";
import { pageBack, pageSession, pageT } from "@/lib/page";
import { legalUrl } from "@/lib/legal";
import { SOURCE_URL, websiteLinks } from "@/lib/site-links";
import { switchLanguageHref, type Locale } from "@/lib/i18n";

// flowplan.org's footer (as on the plans site): the brand with a line,
// columns of links (the website, the marketplace, the legal pages) and a
// bottom row with the source and the language choice.
export async function SiteFooter() {
  const [{ t, locale }, back, session] = await Promise.all([pageT(), pageBack(), pageSession()]);
  // Back to the page the visitor is on after switching the language.
  const switchTo = (l: Locale) => switchLanguageHref(l, back);
  const site = websiteLinks(locale);
  return (
    <footer className="site-footer">
      <div className="footer-top">
        <div className="footer-brand">
          <span className="brand">
            <BrandMark size={20} />
            <span>flowplan</span>
          </span>
          <p className="footer-note">
            {t(
              "Der Flowplan Marketplace kennt deine Flowplan-Instanz nicht: Vorlagen gehen direkt aus deinem Browser dorthin. Keine Tracker, keine Werbung.",
              "Flowplan Marketplace never learns about your Flowplan instance: templates go there straight from your browser. No trackers, no ads.",
            )}
          </p>
        </div>
        <nav className="footer-cols" aria-label={t("Weiteres", "More")}>
          <div>
            <p className="footer-head">Flowplan</p>
            <a href={site.home}>flowplan.org</a>
            <a href={site.features}>{t("Funktionen", "Features")}</a>
            <a href={site.download}>{t("Apps", "Apps")}</a>
            <a href={site.docs}>{t("Dokumentation", "Docs")}</a>
          </div>
          <div>
            <p className="footer-head">Marketplace</p>
            <Link href="/#browse">{t("Entdecken", "Browse")}</Link>
            <Link href="/submit">{t("Einreichen", "Submit")}</Link>
            {session ? <Link href="/me">{t("Meine Einreichungen", "My submissions")}</Link> : <Link href="/login">{t("Anmelden", "Sign in")}</Link>}
          </div>
          <div>
            <p className="footer-head">{t("Rechtliches", "Legal")}</p>
            {/* Impressum and privacy policy are on the website. */}
            <a href={legalUrl("impressum", locale)}>{t("Impressum", "Legal notice")}</a>
            <a href={legalUrl("datenschutz", locale)}>{t("Datenschutz", "Privacy")}</a>
            <Link href="/nutzungsbedingungen">{t("Nutzungsbedingungen", "Terms of use")}</Link>
          </div>
        </nav>
      </div>
      <div className="footer-bottom">
        <a href={SOURCE_URL}>{t("Quellcode", "Source code")}</a>
        <span>{t("Freie Software unter der AGPL-3.0", "Free software under the AGPL-3.0")}</span>
        <span className="lang-switch" aria-label={t("Sprache", "Language")}>
          {locale === "de" ? <strong>Deutsch</strong> : <a href={switchTo("de")} hrefLang="de">Deutsch</a>}
          {" · "}
          {locale === "en" ? <strong>English</strong> : <a href={switchTo("en")} hrefLang="en">English</a>}
        </span>
      </div>
    </footer>
  );
}
