// The submit form without its page (components/submit-form.tsx): the fields,
// what is wrong with them before they are sent, and the server's answer.
// Client-safe; the server checks everything again (lib/store.ts parseAuthorForm).
import { DEFAULT_LICENSE } from "./catalog";
import type { T } from "./i18n";
import { LIMITS } from "./limits";
import type { Finding } from "./package";

export type Fields = {
  // The English title is required, the German one optional; the server
  // derives template.json `title` from them (lib/store.ts parseAuthorForm).
  titleDe: string;
  titleEn: string;
  summaryDe: string;
  summaryEn: string;
  descriptionDe: string;
  descriptionEn: string;
  category: string;
  tags: string;
  language: string;
  minVersion: string;
  license: string;
  rights: boolean;
  changelog: string;
};
export const EMPTY_FIELDS: Fields = { titleDe: "", titleEn: "", summaryDe: "", summaryEn: "", descriptionDe: "", descriptionEn: "", category: "other", tags: "", language: "de", minVersion: "0.9.4", license: DEFAULT_LICENSE, rights: false, changelog: "" };

// "a, #b" as the server wants it.
export const tagsOf = (text: string) =>
  text
    .split(/[,\n]/)
    .map((x) => x.trim().replace(/^#/, ""))
    .filter(Boolean);

// What is wrong, per field (and "package", which the page checks itself).
export type Problems = Partial<Record<keyof Fields | "package", string>>;

const englishTitle = (t: T) => t("Bitte gib einen englischen Titel an – jede neue Vorlage und jede neue Version braucht ihn.", "Please enter an English title – every new template and every new version needs one.");

export function formProblems(t: T, fields: Fields, { englishRequired }: { englishRequired: boolean }): Problems {
  const found: Problems = {};
  const [de, en] = [fields.titleDe.trim(), fields.titleEn.trim()];
  const short = t("Bitte mindestens 2 Zeichen.", "Please use at least 2 characters.");
  if (de.length === 1) found.titleDe = short;
  if (en.length === 1) found.titleEn = short;
  else if (!en && englishRequired) found.titleEn = englishTitle(t);
  else if (!en && !de) found.titleEn = t("Bitte gib einen Titel an.", "Please enter a title.");
  if (!fields.summaryDe.trim() && !fields.summaryEn.trim())
    found.summaryDe = found.summaryEn = t("Bitte gib eine Kurzbeschreibung an, in mindestens einer Sprache.", "Please enter a summary, in at least one language.");
  const tags = tagsOf(fields.tags);
  if (tags.length > LIMITS.tags) found.tags = t(`Höchstens ${LIMITS.tags} Schlagwörter – es sind ${tags.length}.`, `At most ${LIMITS.tags} tags – there are ${tags.length}.`);
  else if (tags.some((tag) => tag.length > LIMITS.tag)) found.tags = t(`Ein Schlagwort darf höchstens ${LIMITS.tag} Zeichen haben.`, `A tag can have at most ${LIMITS.tag} characters.`);
  if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(fields.minVersion.trim())) found.minVersion = t("Bitte als Versionsnummer angeben, zum Beispiel 0.9.4.", "Please enter a version number, for example 0.9.4.");
  if (!fields.rights) found.rights = t("Ohne diese Bestätigung können wir die Vorlage nicht annehmen.", "We can't accept the template without this confirmation.");
  return found;
}

// The fields the server refused (`fields` of 400 invalid_form; "tags.3" is
// the fourth tag), with our own words for them where there are any.
export function refusedFields(t: T, names: string[], fields: Fields): Problems {
  const own = formProblems(t, fields, { englishRequired: names.includes("titleEn") });
  const found: Problems = {};
  for (const name of names.map((n) => n.split(".")[0])) if (name in fields) found[name as keyof Fields] = own[name as keyof Fields] ?? t("Bitte prüfe diese Angabe.", "Please check this entry.");
  return found;
}

export type Answer = { error?: string; versionId?: string; findings?: Finding[]; fields?: string[] };
// The server's answer; an empty one when the connection was lost or
// something else than JSON came back (a proxy's error page).
export async function answerOf(response: Response | null): Promise<Answer> {
  const data: unknown = await response?.json().catch(() => null);
  return data && typeof data === "object" ? data : {};
}

// Whether a package kept in the browser was meant for this submission
// (one kept before it said so was for a new template).
export const belongsTo = (kept: { target?: string }, target: string): boolean => (kept.target ?? "new") === target;

// The details typed in when the sign-in ran out, kept with the package
// (components/pending-package.ts): for the same submission (`target`) and
// the same package only (`package`: its `at`, null without one).
export type KeptDetails = { target: string; package: number | null; fields: Fields; at: number };
export const detailsFor = (kept: KeptDetails | null | undefined, target: string, packageAt: number | null): Fields | null => (kept?.target === target && kept.package === packageAt ? kept.fields : null);
