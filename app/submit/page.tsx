import type { Metadata } from "next";
import Link from "next/link";
import { pageSession, pageT } from "@/lib/page";
import { config, requireEnglishTitle } from "@/lib/config";
import { mailConfigured } from "@/lib/mail";
import { submitTarget, type SubmitTarget } from "@/lib/submit-target";
import { SubmitForm } from "@/components/submit-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await pageT();
  return { title: t("Einreichen", "Submit"), robots: { index: false } };
}

export default async function SubmitPage({ searchParams }: { searchParams: Promise<{ template?: string; edit?: string; github?: string }> }) {
  const { t } = await pageT();
  const session = await pageSession();
  const sp = await searchParams;
  const target: SubmitTarget = session ? submitTarget(t, session.user, sp) : { mode: { type: "new" }, initial: null, source: null };
  if ("blocked" in target)
    return (
      <div className="narrow panel">
        <header className="page-head">
          <h1>{sp.edit ? t("Einreichung bearbeiten", "Edit submission") : t("Neue Version", "New version")}</h1>
          <p className="lede">{target.blocked}</p>
        </header>
        <Link href="/me" className="button primary">
          {t("Meine Einreichungen", "My submissions")}
        </Link>
      </div>
    );
  const query = new URLSearchParams({ restore: "1", ...(sp.template ? { template: sp.template } : {}), ...(sp.edit ? { edit: sp.edit } : {}) });
  return (
    <SubmitForm
      session={session ? { name: session.user.name, csrf: session.csrf, github: !!session.user.github_id } : null}
      githubStart={target.source && { repo: target.source.repo, asset: target.source.asset, auto: sp.github === "1" }}
      mode={target.mode}
      initial={target.initial}
      login={{ github: !!config.github(), email: mailConfigured() || config.demo(), demo: config.demo() }}
      returnTo={`/submit?${query}`}
      englishRequired={requireEnglishTitle()}
    />
  );
}
