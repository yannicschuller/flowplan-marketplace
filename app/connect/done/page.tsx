import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pageSession, pageT } from "@/lib/page";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await pageT();
  return { title: t("Angemeldet", "Signed in"), robots: { index: false } };
}

// Where the sign-in link of the connect window ends: it opens in a tab of its
// own, the window with the question notices the sign-in by itself.
export default async function ConnectDonePage() {
  const { t } = await pageT();
  if (!(await pageSession())) redirect("/login");
  return (
    <div className="narrow panel connect">
      <header className="page-head">
        <h1>{t("Du bist angemeldet", "You are signed in")}</h1>
        <p className="lede">{t("Weiter geht es im Fenster „Mit Flowplan verbinden“. Diesen Tab kannst du schließen.", 'Continue in the "Connect with Flowplan" window. You can close this tab.')}</p>
      </header>
    </div>
  );
}
