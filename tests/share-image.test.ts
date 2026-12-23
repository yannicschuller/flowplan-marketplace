import { test, before } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { req, useTempData } from "./helpers";
useTempData();
import { handle } from "../lib/http";
import { authorShareMetadata, generalShareMetadata, shareImageRoute, templateShareMetadata } from "../lib/marketplace-share-image";
import { renderShareImage } from "../lib/share-image";
import { decide, unpublish } from "../lib/admin";
import { renameUser, userByHandle } from "../lib/auth";
import { run } from "../lib/db";
import { publicTemplate, withdraw } from "../lib/store";
import { docPackage } from "./fixtures";
import { author, submitVia } from "./flow";

const get = (path: string, ip = "198.51.100.1") => {
  const [lang, ...rest] = path.split("/");
  return handle(() => shareImageRoute(req(`/share-image/${path}`, { headers: { "x-forwarded-for": ip } }), lang, rest));
};
const address = (meta: { twitter?: unknown }) => (meta.twitter as { images: string[] }).images[0];
const a = author("Bild Autorin");
const publish = async (meta: Record<string, unknown>) => {
  const s = await submitVia(a, docPackage(), meta);
  assert.equal(s.status, 201, JSON.stringify(s.data));
  return s.data as { slug: string; versionId: string; templateId: string };
};
let live: Awaited<ReturnType<typeof publish>>;

before(async () => {
  live = await publish({ titleDe: "Sitzungsprotokoll", titleEn: "Meeting minutes" });
});

test("a template has an image only while everybody can see it", async () => {
  assert.equal((await get(`de/t/${live.slug}.png`)).status, 404, "in review");
  await decide(live.versionId, { decision: "publish" }, "test");
  const image = await get(`de/t/${live.slug}.png`);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/png");
  const { width, height, format } = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
  assert.deepEqual([width, height, format], [1200, 630, "png"]);

  const rejected = await publish({ titleEn: "Rejected one" });
  await decide(rejected.versionId, { decision: "reject", message: "No." }, "test");
  assert.equal((await get(`en/t/${rejected.slug}.png`)).status, 404, "rejected");

  const gone = await publish({ titleEn: "Taken down" });
  await decide(gone.versionId, { decision: "publish" }, "test");
  assert.equal((await get(`en/t/${gone.slug}.png`)).status, 200);
  unpublish(gone.templateId, { reason: "Rights" }, "test");
  assert.equal((await get(`en/t/${gone.slug}.png`)).status, 404, "taken down, though its image was drawn before");

  const back = await publish({ titleEn: "Withdrawn" });
  await decide(back.versionId, { decision: "publish" }, "test");
  assert.equal((await get(`en/t/${back.slug}.png`)).status, 200);
  withdraw(a.user, back.versionId);
  assert.equal((await get(`en/t/${back.slug}.png`)).status, 404, "withdrawn");
});

test("the address follows the language and changes with the listing", () => {
  const row = publicTemplate(live.slug)!;
  const de = address(templateShareMetadata("de", row));
  assert.match(de, new RegExp(`^/share-image/de/t/${live.slug}\\.png\\?v=1-[0-9a-f]{12}$`));
  assert.equal(address(templateShareMetadata("de", publicTemplate(live.slug)!)), de);
  assert.match(address(templateShareMetadata("en", row)), /^\/share-image\/en\//);
  assert.notEqual(address(templateShareMetadata("de", { ...row, summary_de: "Neu" })), de, "text");
  assert.notEqual(address(templateShareMetadata("de", { ...row, sha256: "0".repeat(64) })), de, "package or previews");
  assert.notEqual(address(templateShareMetadata("de", { ...row, author_name: "Neu" })), de, "author");
});

test("profiles: name and number of public templates, none for a blocked author", async () => {
  const path = `en/u/${a.user.handle}.png`;
  const before = address(authorShareMetadata("en", userByHandle(a.user.handle)!));
  assert.equal((await get(path)).status, 200);
  renameUser(a.user.id, "Neuer Name");
  assert.notEqual(address(authorShareMetadata("en", userByHandle(a.user.handle)!)), before);
  run("UPDATE users SET blocked_at=1 WHERE id=?", a.user.id);
  assert.equal((await get(path)).status, 404);
  run("UPDATE users SET blocked_at=NULL WHERE id=?", a.user.id);
});

test("one image for the other pages; unknown addresses are a 404", async () => {
  for (const locale of ["de", "en"] as const) {
    assert.match(address(generalShareMetadata(locale)), new RegExp(`^/share-image/${locale}/index\\.png\\?v=1-`));
    assert.equal((await get(`${locale}/index.png`)).status, 200);
  }
  for (const path of ["fr/index.png", "de/other.png", "de/index", "de/t/no-such.png", "de/u/no-such.png", "de/x/index.png", "de/t/a/index.png", "de"]) assert.equal((await get(path)).status, 404, path);
});

test("drawing is limited per visitor, a finished image is not", async () => {
  const ip = "198.51.100.77";
  assert.equal((await get("de/index.png", ip)).status, 200);
  const { hit, ipKey } = await import("../lib/rate-limit");
  for (let i = 0; i < 300; i++) hit(`share-image:${ipKey(ip)}`, 300, 3600);
  assert.equal((await get("de/index.png", ip)).status, 200, "kept in memory");
  renameUser(a.user.id, "Noch ein Name");
  assert.equal((await get(`de/u/${a.user.handle}.png`, ip)).status, 429);
  assert.equal((await get(`de/u/${a.user.handle}.png`)).status, 200, "someone else");
});

test("characters the fonts lack are never asked of Google Fonts", async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: unknown) => {
    asked.push(String(url));
    throw new Error("no network");
  }) as typeof fetch;
  try {
    for (const text of ["数据库 Базы", "👩‍💻🇩🇪 Titel ✓", "Žluťoučký „kůň“ • € …"]) await renderShareImage({ title: text, text, meta: text });
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(asked.filter((url) => /^https?:/.test(url)), []);
});
