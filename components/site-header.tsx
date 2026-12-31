import Link from "next/link";
import { BrandMark } from "./brand-mark";
import { pageSession, pageT } from "@/lib/page";
import { websiteLinks } from "@/lib/site-links";
import { HeaderMenu } from "./header-menu";
import { LanguageSwitch } from "./language-switch";
import { NavLink } from "./nav-link";
import { Plus } from "@phosphor-icons/react/dist/ssr/Plus";

// The floating glass bar of flowplan.org (as on the plans site): always
// visible, clear over the top of the page and frosted once it scrolls (CSS
// only, a scroll-driven animation – no script). Browse, submit and the docs
// in the middle, the account as the pill on the right. On phones the links
// fold into a menu that opens without JavaScript (header-menu.tsx).
export async function SiteHeader() {
  const [{ t, locale }, session] = await Promise.all([pageT(), pageSession()]);
  const site = websiteLinks(locale);
  const account = session
    ? { href: "/me", label: t("Meine Einreichungen", "My submissions"), short: t("Konto", "Account") }
    : { href: "/login", label: t("Anmelden", "Sign in"), short: null };
  const links = [
    { href: "/#browse", at: "/", label: t("Entdecken", "Browse") },
    { href: "/submit", at: "/submit", label: t("Einreichen", "Submit") },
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
            <NavLink key={l.href} href={l.href} at={l.at}>
              {l.href === "/submit" && <Plus size={14} weight="bold" aria-hidden="true" />}
              {l.label}
            </NavLink>
          ))}
          <a href={site.docs}>{t("Doku", "Docs")}</a>
          <a href={site.home}>flowplan.org</a>
        </nav>
        <div className="header-actions">
          <LanguageSwitch />
          <NavLink href={account.href} at={account.href} className="button primary small header-account" title={session ? session.user.name : undefined}>
            {account.short ? (
              <>
                {/* Phones show the short word; screen readers hear the full one after it. */}
                <span className="short">{account.short}</span> <span className="long">{account.label}</span>
              </>
            ) : (
              account.label
            )}
          </NavLink>
          <HeaderMenu label={t("Menü", "Menu")}>
            {links.map((l) => (
              <NavLink key={l.href} href={l.href} at={l.at}>
                {l.label}
              </NavLink>
            ))}
            <a href={site.docs}>{t("Doku", "Docs")}</a>
            <a href={site.home}>flowplan.org</a>
          </HeaderMenu>
        </div>
      </div>
    </header>
  );
}
