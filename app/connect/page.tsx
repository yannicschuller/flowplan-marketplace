import type { Metadata } from "next";
import { pageSession, pageT } from "@/lib/page";
import { config } from "@/lib/config";
import { mailConfigured } from "@/lib/mail";
import { ConnectWindow } from "@/components/connect-window";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await pageT();
  return { title: t("Verbinden", "Connect"), robots: { index: false } };
}

// The small window a Flowplan opens to connect (README "Direct submission").
export default async function ConnectPage() {
  await pageT();
  const session = await pageSession();
  return (
    <ConnectWindow
      session={session ? { name: session.user.name, detail: session.user.github_login ? `GitHub @${session.user.github_login}` : (session.user.email ?? ""), csrf: session.csrf } : null}
      login={{ github: !!config.github(), email: mailConfigured() || config.demo(), demo: config.demo() }}
    />
  );
}
