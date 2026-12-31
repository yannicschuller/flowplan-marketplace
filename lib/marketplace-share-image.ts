// The preview images of the marketplace (lib/share-image.tsx), in the page's
// language: a template (its title, summary, kind, author and first preview
// picture), a profile, and one image for every other page. Only what the page
// itself shows to everybody: a listing in review, rejected, withdrawn or
// taken down has no image, like a blocked author.
import type { Metadata } from "next";
import { createHash } from "node:crypto";
import { userByHandle, type User } from "./auth";
import { kindLabel } from "./catalog";
import { HttpError, clientIp } from "./http";
import { counted, isLocale, localTitle, localized, translate, type Locale } from "./i18n";
import { hit, ipKey } from "./rate-limit";
import { SHARE_IMAGE_SIZE, drawable, keptShareImage, shareImageResponse, type ShareImage } from "./share-image";
import { readPreview } from "./storage";
import { movedSlug, parseJsonColumn, publicTemplate, publicTemplates, type PreviewInfo, type PublicRow } from "./store";

// Messengers keep an image by its address: a changed design needs a new
// number, a changed template or profile gets a new address by itself.
const DESIGN = 1;
const SITE = "Marketplace";
const HOST = "marketplace.flowplan.org";

type Card = {
  input: Omit<ShareImage, "picture">;
  // The stored preview picture, read only when the image is drawn.
  picture?: { versionId: string; sha256: string; preview: PreviewInfo };
};

function templateCard(locale: Locale, row: PublicRow): Card {
  const t = translate(locale);
  const kind = kindLabel(t, row.kind);
  const author = drawable(row.author_name);
  const preview = parseJsonColumn<PreviewInfo[]>(row.previews, [])[0];
  return {
    input: {
      site: SITE,
      // A title the fonts cannot draw (Cyrillic, Chinese …): the kind instead.
      title: drawable(localTitle(locale, row)) ?? kind,
      text: localized(locale, { de: row.summary_de, en: row.summary_en }),
      meta: author ? `${kind} · ${author}` : kind,
    },
    ...(preview ? { picture: { versionId: row.id, sha256: row.sha256, preview } } : {}),
  };
}

function authorCard(locale: Locale, user: User): Card {
  const t = translate(locale);
  const { total } = publicTemplates({ author: user.handle, limit: 1 });
  return {
    input: {
      site: SITE,
      title: drawable(user.name) ?? t("Autor:in", "Author"),
      text: t(counted(total, "Vorlage", "Vorlagen"), counted(total, "template", "templates")),
      meta: HOST,
    },
  };
}

const generalCard = (locale: Locale): Card => {
  const t = translate(locale);
  return {
    input: {
      site: SITE,
      title: t("Vorlagen, die andere schon ausprobiert haben", "Templates others have already tried out"),
      text: t("Von der Community, vor der Veröffentlichung geprüft.", "By the community, reviewed before they go live."),
      meta: HOST,
    },
  };
};

const versionOf = (card: Card) => `${DESIGN}-${createHash("sha256").update(JSON.stringify(card)).digest("hex").slice(0, 12)}`;

// The page's openGraph and twitter tags; og:title and og:description follow
// the page's own title and description.
function metadata(locale: Locale, path: string, card: Card): Pick<Metadata, "openGraph" | "twitter"> {
  const url = `/share-image/${locale}/${path}.png?v=${versionOf(card)}`;
  return {
    openGraph: {
      type: "website",
      siteName: "Flowplan Marketplace",
      locale: locale === "de" ? "de_DE" : "en_US",
      images: [{ url, ...SHARE_IMAGE_SIZE, alt: card.input.title }],
    },
    twitter: { card: "summary_large_image", images: [url] },
  };
}
export const generalShareMetadata = (locale: Locale) => metadata(locale, "index", generalCard(locale));
export const templateShareMetadata = (locale: Locale, row: PublicRow) => metadata(locale, `t/${encodeURIComponent(row.slug)}`, templateCard(locale, row));
export const authorShareMetadata = (locale: Locale, user: User) => metadata(locale, `u/${encodeURIComponent(user.handle)}`, authorCard(locale, user));

function cardOf(locale: Locale, area: string | null, name: string): Card | null {
  if (area === null) return name === "index" ? generalCard(locale) : null;
  if (area === "t") {
    // A renamed template: messengers still ask for the image at its old address.
    const row = publicTemplate(name) ?? publicTemplate(movedSlug(name) ?? "");
    return row ? templateCard(locale, row) : null;
  }
  if (area === "u") {
    const user = userByHandle(name);
    return user && !user.blocked_at ? authorCard(locale, user) : null;
  }
  return null;
}

function readPicture({ versionId, preview }: NonNullable<Card["picture"]>) {
  try {
    return readPreview(versionId, preview.n, preview.type);
  } catch {
    return null;
  }
}

// GET /share-image/<de|en>/index.png, …/t/<slug>.png and …/u/<handle>.png.
// Always the current state, whatever `v` says; `v` is only there to make the
// address new. Drawing (not a finished image) counts for the rate limit.
export async function shareImageRoute(request: Request, lang: string, path: string[]) {
  const file = /^(.+)\.png$/.exec(path.at(-1) ?? "")?.[1];
  const card = isLocale(lang) && file && path.length <= 2 ? cardOf(lang, path.length === 2 ? path[0] : null, file) : null;
  if (!card) throw new HttpError(404, "not_found", "Image not found.");
  const image = keptShareImage(`${lang}/${path.join("/")}?${versionOf(card)}`, () => {
    hit(`share-image:${ipKey(clientIp(request))}`, 300, 3600);
    return { ...card.input, picture: card.picture ? readPicture(card.picture) : null };
  });
  return shareImageResponse(await image);
}
