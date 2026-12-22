// The package kind "theme" end to end (docs/specs/themes.md of the Flowplan
// server, "Marketplace hand-over"): submitted, published by the review,
// listed under its kind, previews served, handed to Flowplan with
// kind "theme", replaced by an admin and seeded as an official template.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ADMIN_TOKEN, req, useTempData } from "./helpers";
useTempData();
import { adminRoute, decide } from "../lib/admin";
import { handle } from "../lib/http";
import { listTemplatesRoute, previewRoute, templateRoute } from "../lib/routes";
import { publicTemplate } from "../lib/store";
import { seedOfficial } from "../lib/official";
import { KINDS, kindLabel } from "../lib/catalog";
import { templateMessage } from "../lib/handover";
import { imageSize } from "../lib/security-files";
import { readPackage } from "../lib/storage";
import { readZip } from "../lib/zip";
import { themePackage, themeTokens, workflowPackage } from "./fixtures";
import { author, submitVia } from "./flow";

const auth = { authorization: `Bearer ${ADMIN_TOKEN}`, "x-admin-user": "Yannic" };
const admin = async (method: string, path: string, body?: FormData) => {
  const r = await handle(() => adminRoute(req(`/api/admin/${path}`, { method, body, headers: auth }), path.split("?")[0].split("/")));
  return { status: r.status, data: (await r.json()) as any };
};
const list = async (query: string) => {
  const r = await handle(() => listTemplatesRoute(req(`/api/templates${query}`)), { cors: true });
  return { status: r.status, data: (await r.json()) as any };
};
const packageForm = (bytes: Buffer) => {
  const body = new FormData();
  body.set("package", new Blob([new Uint8Array(bytes)]), "theme.flowplan-template");
  return body;
};

test("the kind and its label", () => {
  assert.ok((KINDS as readonly string[]).includes("theme"));
  assert.equal(kindLabel((de) => de, "theme"), "Theme");
  assert.equal(kindLabel((_, en) => en, "theme"), "Theme");
});

let slug = "";
let templateId = "";
test("submitted, reviewed, published; listed under ?kind=theme with its four previews", async () => {
  const a = author("Theme Autorin");
  const bad = themeTokens();
  bad.tokens.colors.dark.text = "#2a2a2a";
  const refused = await submitVia(a, themePackage(bad), { title: "Clear", category: "other", language: "multi" });
  assert.equal(refused.status, 422);
  assert.ok(refused.data.findings.some((f: any) => f.code === "theme-contrast"));

  // The form's (older) minVersion: a theme keeps the first Flowplan with themes.
  const s = await submitVia(a, themePackage(), { title: "Clear", category: "other", language: "multi", tags: ["theme"], minVersion: "0.9.4" });
  assert.equal(s.status, 201, JSON.stringify(s.data));
  slug = s.data.slug;
  templateId = s.data.templateId;
  const detail = await admin("GET", `submissions/${s.data.versionId}`);
  assert.equal(detail.status, 200);
  const submission = detail.data.submission;
  assert.equal(submission.kind, "theme");
  assert.equal(submission.security.verdict, "clean", JSON.stringify(submission.security.findings));
  assert.equal(submission.analysis.theme.name.en, "Clear");
  await decide(s.data.versionId, { decision: "publish", message: "" }, "test");

  const themes = await list("?kind=theme");
  assert.equal(themes.status, 200);
  assert.deepEqual(themes.data.templates.map((t: any) => [t.slug, t.kind]), [[slug, "theme"]]);
  assert.equal((await list("?kind=appearance")).data.total, 0);
  const t = ((await (await handle(() => templateRoute(slug), { cors: true })).json()) as any).template;
  assert.equal(t.kind, "theme");
  assert.equal(t.minVersion, "0.16.0");
  const download = await readZip(readPackage(s.data.versionId));
  assert.equal(JSON.parse(download.get("template.json")!.toString()).minVersion, "0.16.0");
  for (const n of [1, 2, 3, 4]) {
    const p = await handle(() => previewRoute(req(`/api/templates/${slug}/previews/${n}`), slug, n));
    assert.equal(p.status, 200);
    assert.equal(p.headers.get("content-type"), "image/png");
    assert.deepEqual(imageSize(Buffer.from(await p.arrayBuffer())), { w: 1600, h: 1000 });
  }
});

test("'In Flowplan öffnen' hands it over with kind \"theme\"", () => {
  // The fields the template page gives components/open-in-flowplan.tsx.
  const row = publicTemplate(slug)!;
  const message = templateMessage({ id: row.t_id, version: row.number, bytes: new ArrayBuffer(8), sha256: row.sha256, slug: row.slug, title: "Clear", kind: row.kind, author: row.author_name, license: row.license, url: `https://marketplace.example/t/${row.slug}` });
  assert.equal(message.type, "flowplan-marketplace-template");
  assert.equal(message.kind, "theme");
});

test("an admin replaces the package: only with another theme", async () => {
  const id = `templates/${templateId}`;
  const dry = await admin("POST", `${id}/package?dryRun=1`, packageForm(themePackage()));
  assert.equal(dry.status, 200, JSON.stringify(dry.data));
  assert.equal(dry.data.kind, "theme");
  assert.equal(dry.data.kindMatches, true);
  assert.equal(dry.data.security.verdict, "clean");
  const wrong = await admin("POST", `${id}/package`, packageForm(workflowPackage()));
  assert.equal(wrong.data.error, "kind_mismatch");
  const css = themeTokens();
  css.description.en = "body{background:url(https://evil.example/x)}";
  const blocked = await admin("POST", `${id}/package`, packageForm(themePackage(css)));
  assert.equal(blocked.status, 409, JSON.stringify(blocked.data));
  assert.equal(blocked.data.error, "security_blocked");
  const changed = themeTokens();
  changed.tokens.colors.light.accent = "#1e96eb";
  const r = await admin("POST", `${id}/package`, packageForm(themePackage(changed)));
  assert.equal(r.status, 200, JSON.stringify(r.data));
});

test("the official seed takes theme packages", async () => {
  const dir = mkdtempSync(join(tmpdir(), "marketplace-official-theme-"));
  writeFileSync(join(dir, "theme-clear.flowplan-template"), themePackage());
  const broken = themeTokens();
  broken.tokens.fonts.ui = "custom:0f0e0d0c-0b0a-4908-8706-050403020100";
  writeFileSync(join(dir, "theme-broken.flowplan-template"), themePackage(broken));
  const outcomes = await seedOfficial({ dir, log: { info: () => {}, warn: () => {} } });
  assert.deepEqual(Object.fromEntries(outcomes.map((o) => [o.file, o.result])), { "theme-broken.flowplan-template": "invalid", "theme-clear.flowplan-template": "created" });
  assert.equal((await list("?kind=theme&official=1")).data.templates[0].kind, "theme");
});
