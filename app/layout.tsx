import type { Metadata, Viewport } from "next";
import "./globals.css";
import { pageLocale } from "@/lib/page";
import { config } from "@/lib/config";
import { LocaleProvider } from "@/components/i18n";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { InstanceFromFragment } from "@/components/instance-from-fragment";
import { translate } from "@/lib/i18n";
import { generalShareMetadata } from "@/lib/marketplace-share-image";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await pageLocale();
  const t = translate(locale);
  return {
    metadataBase: new URL(config.publicUrl()),
    title: { default: "Flowplan Marketplace", template: "%s · Flowplan Marketplace" },
    description: t(
      "Vorlagen, Workflows und Erscheinungsbilder für Flowplan – von der Community geteilt, vor der Veröffentlichung geprüft.",
      "Templates, workflows and looks for Flowplan – shared by the community, reviewed before they are published.",
    ),
    applicationName: "Flowplan Marketplace",
    ...generalShareMetadata(locale),
    icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" }], apple: "/icons/apple-touch-icon.png" },
  };
}
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf7" },
    { media: "(prefers-color-scheme: dark)", color: "#121220" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await pageLocale();
  return (
    <html lang={locale}>
      <head>
        <link rel="preload" href="/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body>
        <LocaleProvider locale={locale}>
          <a className="skip" href="#main">
            {translate(locale)("Zum Inhalt", "Skip to content")}
          </a>
          <SiteHeader />
          <main id="main">{children}</main>
          <SiteFooter />
          <InstanceFromFragment />
        </LocaleProvider>
      </body>
    </html>
  );
}
