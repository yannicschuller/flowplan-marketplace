// What /submit is for: a new template, a new version (?template=) or a change
// of a waiting submission (?edit=). A link that no longer fits (an old tab,
// the review began meanwhile) gets the reason instead of an empty form.
import { all, one } from "./db";
import type { User } from "./auth";
import { sourceOf } from "./github-source";
import type { T } from "./i18n";
import { PENDING, canTransition, statusLabel } from "./status";
import { parseJsonColumn, type TemplateRow, type VersionRow } from "./store";
import type { Fields } from "./submit-form";

export type SubmitMode =
  | { type: "new" }
  | { type: "version"; templateId: string; title: string; kind: string }
  | { type: "edit"; versionId: string; status: string; kind: string; number: number };
export type SubmitTarget = { mode: SubmitMode; initial: Fields | null; source: { repo: string; asset: string } | null } | { blocked: string };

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

export function submitTarget(t: T, user: User, want: { edit?: string; template?: string }): SubmitTarget {
  const elsewhere = t("Unter diesem Konto gibt es diese Einreichung nicht.", "There is no such submission in this account.");
  if (want.edit) {
    const v = one<VersionRow & { author_id: string; kind: string }>("SELECT v.*, t.author_id, t.kind FROM versions v JOIN templates t ON t.id=v.template_id WHERE v.id=?", want.edit);
    if (!v || v.author_id !== user.id) return { blocked: elsewhere };
    if (v.status === "in_review") return { blocked: t("Diese Einreichung wird gerade geprüft und lässt sich deshalb nicht bearbeiten.", "This submission is being reviewed, so it can't be edited right now.") };
    if (!canTransition(v.status, v.status === "changes_requested" ? "resubmit" : "edit", "author"))
      return { blocked: t(`Diese Einreichung lässt sich nicht mehr bearbeiten. Stand: ${statusLabel(t, v.status)}.`, `This submission can no longer be edited. Status: ${statusLabel(t, v.status)}.`) };
    return { mode: { type: "edit", versionId: v.id, status: v.status, kind: v.kind, number: v.number }, initial: fieldsOf(v), source: null };
  }
  if (want.template) {
    const template = one<TemplateRow>("SELECT * FROM templates WHERE id=?", want.template);
    if (!template || template.author_id !== user.id) return { blocked: elsewhere };
    const v = template.published_version_id ? one<VersionRow>("SELECT * FROM versions WHERE id=?", template.published_version_id) : undefined;
    if (!v || template.withdrawn_at) return { blocked: t("Diese Vorlage ist nicht im Marketplace, deshalb kannst du keine neue Version einreichen.", "This template is not in the marketplace, so you can't submit a new version.") };
    if (all<VersionRow>("SELECT status FROM versions WHERE template_id=?", template.id).some((x) => PENDING.includes(x.status)))
      return { blocked: t("Eine Version dieser Vorlage wartet noch auf Prüfung.", "A version of this template is still waiting for review.") };
    return { mode: { type: "version", templateId: template.id, title: v.title, kind: template.kind }, initial: { ...fieldsOf(v), changelog: "" }, source: sourceOf(v) };
  }
  return { mode: { type: "new" }, initial: null, source: null };
}
