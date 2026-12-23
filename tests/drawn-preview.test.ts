import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { req, useTempData } from "./helpers";
useTempData();
import { seedOfficial } from "../lib/official";
import { handle } from "../lib/http";
import { previewRoute } from "../lib/routes";
import { publicTemplate } from "../lib/store";
import { all, run } from "../lib/db";
import { shownPreviews, TemplateCard } from "../components/template-card";
import { blankPreview, drawPreview, DRAWN_KINDS } from "../lib/drawn-preview";

// Well-formed enough for a browser: tags close, no script, handler, link or style.
function safe(svg: string, name: string) {
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 480 300"/, name);
  assert.ok(svg.length < 120_000, `${name}: ${svg.length}`);
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/, name);
  const open: string[] = [];
  for (const [, close, tag, rest, self] of svg.matchAll(/<(\/?)([\w-]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g)) {
    assert.ok(["svg", "g", "rect", "path", "circle", "ellipse", "text"].includes(tag), `${name}: <${tag}>`);
    assert.doesNotMatch(rest, /\s(on\w+|style|href|xlink:href|src)=/, name);
    if (close) assert.equal(open.pop(), tag, name);
    else if (!self) open.push(tag);
  }
  assert.deepEqual(open, [], name);
  assert.equal((svg.match(/</g) ?? []).length, [...svg.matchAll(/<\/?[\w-]+(?:\s+[\w:-]+="[^"<]*")*\s*\/?>/g)].length, name);
}

test("every official template without pictures gets one of its own content", async () => {
  await seedOfficial({ dir: join(import.meta.dirname, "..", "seed", "official"), log: { info: () => {}, warn: () => {} } });
  const slugs = all<{ slug: string }>("SELECT slug FROM templates").map((r) => r.slug);
  assert.ok(slugs.length > 90);
  const drawn = new Set<string>();
  for (const slug of slugs) {
    const row = publicTemplate(slug)!;
    if (!DRAWN_KINDS.includes(row.kind) || shownPreviews(row).length) continue;
    const html = renderToStaticMarkup(createElement(TemplateCard, { row, locale: "de" }));
    assert.match(html, new RegExp(`src="/api/templates/${slug}/previews/0\\?`));
    const r = await handle(() => previewRoute(req(`/api/templates/${slug}/previews/0?version=1`), slug, 0));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/svg+xml; charset=utf-8");
    assert.equal(r.headers.get("content-security-policy"), "default-src 'none'");
    const svg = await r.text();
    safe(svg, slug);
    assert.notEqual(svg, blankPreview(), slug);
    drawn.add(svg);
  }
  assert.ok(drawn.size > 90, "no two alike");
  // Pictures an admin gave a built-in template win.
  const own = all<{ slug: string }>("SELECT t.slug FROM templates t JOIN versions v ON v.template_id=t.id WHERE t.kind='database' AND v.previews<>'[]'")[0].slug;
  assert.equal(shownPreviews(publicTemplate(own)!).length, 0);
  run("UPDATE templates SET admin_overrides=? WHERE slug=?", JSON.stringify({ previews: true }), own);
  assert.equal(shownPreviews(publicTemplate(own)!).length, 1);
  assert.equal((await handle(() => previewRoute(req("/api/templates/none/previews/0"), "none", 0))).status, 404);
});

test("whatever the content says stays text", () => {
  const evil = `"><script>alert(1)</script><image href="https://evil.example/x"/>\u0000`;
  const rows = [{ cells: { title: evil, s: evil, d: "2026-01-02" } }, { cells: { title: evil, s: "a", d: { start: "2026-01-03" } } }];
  const fields = [{ id: "title", name: evil, type: "text" }, { id: "s", name: evil, type: "select", options: [evil, "a"] }, { id: "d", name: "D", type: "date" }];
  const payloads: [string, unknown, unknown?][] = [
    ...["table", "board", "calendar", "timeline"].map((type): [string, unknown] => ["database", { icon: evil, rows, database: { fields, views: [{ type, groupBy: "s", dateField: "d", endDateField: "d" }] } }]),
    ["database", { rows, database: { fields, views: [{ type: "study" }], settings: { study: { front: { field: "title" }, back: { field: "s" }, hint: { field: "d" } } } } }],
    ["document", { icon: evil, html: `<h2>${evil}</h2><p>&lt;script&gt;</p><table><tr><td>${evil}</td></tr></table><ul><li><p>${evil}</p></li></ul><aside><p>${evil}</p></aside>` }],
    ["whiteboard", { items: [...["frame", "sticky", "text", "emoji", "shape"].map((type, i) => ({ id: `${i}`, type, x: i * 100, y: 0, w: 90, h: 90, text: evil, fill: evil, stroke: evil, color: evil })), { id: "t", type: "table", x: 0, y: 200, w: 300, h: 100, cells: [[evil, evil]] }, { type: "connector", from: { item: "0" }, to: { x: evil } }] }],
    ["workflow", { graph: { nodes: [{ id: "a", type: evil, label: evil }, { id: "b", type: "x", label: "" }], edges: [{ from: { node: "a" }, to: { node: "b" } }] } }, { nodes: { [evil]: { icon: evil, group: evil, name: { de: evil } } } }],
    ["link-rules", { rules: [{ name: evil, pattern: evil, template: `https://${evil}` }, { name: evil, pattern: "[", template: "javascript:alert(1)" }] }],
    ["appearance", { theme: { accent: evil, background: evil, fonts: { ui: evil, display: evil } } }],
  ];
  for (const [kind, payload, meta] of payloads) {
    const svg = drawPreview(kind, evil, payload, meta);
    assert.ok(svg, kind);
    safe(svg, kind);
  }
  safe(blankPreview(), "blank");
});

test("content shaped like nothing expected: no picture, never an error", () => {
  for (const kind of [...DRAWN_KINDS, "flowlet", "other"])
    for (const payload of [null, 1, "x", [], {}, { database: { fields: [null, 3] }, rows: [null] }, { items: [null, { type: "sticky", w: "1" }] }, { items: [{ type: "sticky", x: 1e300, y: -1e300, w: 1e300, h: 1 }] }, { nodes: [null] }, { rules: [null] }, { html: 5 }]) {
      const svg = drawPreview(kind, "", payload);
      if (svg) safe(svg, `${kind} ${JSON.stringify(payload)}`);
    }
});

test("large content is cut and quick", () => {
  const long = "a ".repeat(200_000);
  const start = performance.now();
  safe(drawPreview("document", long, { html: `<p>${"<".repeat(50_000)}</p><p>${long}</p>` })!, "document");
  safe(drawPreview("whiteboard", long, { items: Array.from({ length: 5000 }, (_, i) => ({ id: `${i}`, type: "sticky", x: i, y: i, w: 100, h: 100, text: long })) })!, "whiteboard");
  safe(drawPreview("database", long, { database: { fields: Array.from({ length: 500 }, (_, i) => ({ id: `${i}`, name: long, type: "text" })), views: [] }, rows: Array.from({ length: 5000 }, () => ({ cells: { 0: long } })) })!, "database");
  assert.ok(performance.now() - start < 3000);
});
