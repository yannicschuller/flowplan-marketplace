import type { Metadata } from "next";
import { pageSession, pageT } from "@/lib/page";
import { one } from "@/lib/db";
import { config, requireEnglishTitle } from "@/lib/config";
import { mailConfigured } from "@/lib/mail";
import { parseJsonColumn, type TemplateRow, type VersionRow } from "@/lib/store";
import { sourceOf } from "@/lib/github-source";
import type { GithubStart } from "@/components/github-package";
import { SubmitForm, type Fields, type SubmitMode } from "@/components/submit-form";

export const metadata: Metadata = { title: "Einreichen / Submit", robots: { index: false } };

const fieldsOf = (v: VersionRow): Fields => ({
  // Stored titles only: a template from before the English title was
  // required starts without one, the author adds it.
  titleDe: v.title_de,
  titleEn: v.title_en,
  summaryDe: v.summary_de,
  summaryEn: v.summary_en,
  descriptionDe: v.description_de,
  descriptionEn: v.description_en,
  category: v.category,
  tags: parseJsonColumn<string[]>(v.tags, []).join(", "),
  language: v.language,
  minVersion: v.min_version,
  license: v.license,
  rights: false,
  changelog: v.changelog,
});

export default async function SubmitPage({ searchParams }: { searchParams: Promise<{ template?: string; edit?: string; github?: string }> }) {
  await pageT();
  const session = await pageSession();
  const sp = await searchParams;
  let mode: SubmitMode = { type: "new" };
  let initial: Fields | null = null;
  let githubStart: GithubStart | null = null;
  if (session && sp.edit) {
    const v = one<VersionRow & { author_id: string; kind: string }>("SELECT v.*, t.author_id, t.kind FROM versions v JOIN templates t ON t.id=v.template_id WHERE v.id=?", sp.edit);
    if (v && v.author_id === session.user.id && (v.status === "submitted" || v.status === "changes_requested")) {
      mode = { type: "edit", versionId: v.id, status: v.status, kind: v.kind, number: v.number };
      initial = fieldsOf(v);
    }
  } else if (session && sp.template) {
    const tpl = one<TemplateRow>("SELECT * FROM templates WHERE id=?", sp.template);
    const v = tpl?.published_version_id ? one<VersionRow>("SELECT * FROM versions WHERE id=?", tpl.published_version_id) : undefined;
    if (tpl && v && tpl.author_id === session.user.id && !tpl.withdrawn_at) {
      mode = { type: "version", templateId: tpl.id, title: v.title, kind: tpl.kind };
      initial = { ...fieldsOf(v), changelog: "" };
      const source = sourceOf(v);
      if (source) githubStart = { repo: source.repo, asset: source.asset, auto: sp.github === "1" };
    }
  }
  const query = new URLSearchParams({ restore: "1", ...(sp.template ? { template: sp.template } : {}), ...(sp.edit ? { edit: sp.edit } : {}) });
  return (
    <SubmitForm
      session={session ? { name: session.user.name, csrf: session.csrf, github: !!session.user.github_id } : null}
      githubStart={githubStart}
      mode={mode}
      initial={initial}
      login={{ github: !!config.github(), email: mailConfigured() || config.demo(), demo: config.demo() }}
      returnTo={`/submit?${query}`}
      englishRequired={requireEnglishTitle()}
    />
  );
}
