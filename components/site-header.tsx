import Link from "next/link";
import { BrandMark } from "./brand-mark";
import { pageBack, pageSession, pageT } from "@/lib/page";
import { websiteLinks } from "@/lib/site-links";
import { LanguageSwitch } from "./language-switch";
import { Plus } from "@phosphor-icons/react/dist/ssr/Plus";

// The floating glass bar of flowplan.org (as on the plans site): always
// visible, clear over the top of the page and frosted once it scrolls (CSS
// only, a scroll-driven animation – no script). Browse, submit and the docs
// in the middle, the account as the pill on the right. On phones the links
// fold into a menu that opens without JavaScript (<details>).
export async function SiteHeader() {
  const [{ t, locale }, session, back] = await Promise.all([pageT(), pageSession(), pageBack()]);
  // The page the visitor is on, for aria-current.
  const path = back.split("?")[0];
  const current = (match: boolean) => (match ? ("page" as const) : undefined);
  const site = websiteLinks(locale);
  const account = session
    ? { href: "/me", label: t("Meine Einreichungen", "My submissions"), short: t("Konto", "Account"), current: current(path === "/me") }
    : { href: "/login", label: t("Anmelden", "Sign in"), short: null, current: current(path.startsWith("/login")) };
  const links = [
    { href: "/#browse", label: t("Entdecken", "Browse"), current: current(path === "/") },
    { href: "/submit", label: t("Einreichen", "Submit"), current: current(path === "/submit") },
  ];
  return (
    <header className="site-header">
      <div className="bar">
        <Link href="/" className="brand" aria-label={t("Flowplan Marketplace – zur Startseite", "Flowplan Marketplace – home")}>
          <BrandMark />
          <span className="brand-name">flowplan</span>
          <small>Marketplace</small>
        </Link>
        <nav className="nav" aria-label={t("Hauptnavigation", "Main navigation")}>
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={l.current}>
              {l.href === "/submit" && <Plus size={14} weight="bold" aria-hidden="true" />}
              {l.label}
            </Link>
          ))}
          <a href={site.docs}>{t("Doku", "Docs")}</a>
          <a href={site.home}>flowplan.org</a>
        </nav>
        <div className="header-actions">
          <LanguageSwitch locale={locale} back={back} t={t} />
          <Link href={account.href} className="button primary small header-account" aria-current={account.current} title={session ? session.user.name : undefined}>
            {account.short ? (
              <>
                <span className="long">{account.label}</span>
                {/* Phones: the short word; the full one stays for screen readers. */}
                <span className="short" aria-hidden="true">
                  {account.short}
                </span>
              </>
            ) : (
              account.label
            )}
          </Link>
          <details className="menu">
            <summary aria-label={t("Menü", "Menu")}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
              </svg>
            </summary>
            <div className="menu-panel" role="group" aria-label={t("Menü", "Menu")}>
              {links.map((l) => (
                <Link key={l.href} href={l.href} aria-current={l.current}>
                  {l.label}
                </Link>
              ))}
              <a href={site.docs}>{t("Doku", "Docs")}</a>
              <a href={site.home}>flowplan.org</a>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
