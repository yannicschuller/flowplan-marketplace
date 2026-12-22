import { test } from "node:test";
import assert from "node:assert/strict";
import { useTempData } from "./helpers";
useTempData();
import { inspectPackage, buildPackage } from "../lib/package";
import { readZip, writeZip, safeEntryName } from "../lib/zip";
import { buildSamplePackage, documentPayload, linkRulesPayload, flowplanTemplateZip } from "../lib/sample-packages";
import { allKindPackages, docPackage, docSpec, themePackage, themeTokens, workflowPackage } from "./fixtures";
import { imageSize } from "../lib/security-files";

const codes = (r: { findings: { level: string; code: string }[] }, level = "error") => r.findings.filter((f) => f.level === level).map((f) => f.code);

test("valid packages of every kind pass", async () => {
  for (const bytes of allKindPackages()) {
    const r = await inspectPackage(bytes);
    assert.equal(r.ok, true, JSON.stringify(r.findings));
    assert.ok(r.manifest);
  }
});

test("missing or broken template.json is an error", async () => {
  assert.deepEqual(codes(await inspectPackage(writeZip([["payload/x.json", Buffer.from("{}")]]))), ["manifest-missing"]);
  assert.deepEqual(codes(await inspectPackage(writeZip([["template.json", Buffer.from("{nope")]]))), ["manifest-json"]);
  assert.ok(codes(await inspectPackage(docPackage({ manifest: { format: "something-else" } }))).includes("manifest-schema"));
  assert.ok(codes(await inspectPackage(docPackage({ manifest: { kind: "spreadsheet" } }))).includes("manifest-schema"));
  assert.ok(codes(await inspectPackage(docPackage({ manifest: { summary: { de: "x".repeat(301) } } }))).includes("manifest-schema"));
  assert.ok(codes(await inspectPackage(docPackage({ manifest: { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) } }))).includes("manifest-schema"));
  assert.ok(codes(await inspectPackage(docPackage({ manifest: { minVersion: "latest" } }))).includes("manifest-schema"));
  const big = writeZip([["template.json", Buffer.alloc(65 * 1024, 32)]]);
  assert.deepEqual(codes(await inspectPackage(big)), ["manifest-too-large"]);
});

test("not a zip, too large", async () => {
  assert.deepEqual(codes(await inspectPackage(Buffer.from("hello"))), ["zip-invalid"]);
  assert.deepEqual(codes(await inspectPackage(Buffer.alloc(25 * 1024 * 1024 + 1))), ["package-too-large"]);
});

test("payload must exist and match its kind", async () => {
  assert.ok(codes(await inspectPackage(docPackage({ manifest: { payload: "payload/nothing.zip" } }))).includes("payload-missing"));
  assert.ok(codes(await inspectPackage(docPackage({ manifest: { payload: "template.json" } }))).includes("payload-missing"));
  // A database template inside a "document" package.
  const wrongKind = { path: "payload/template.zip", bytes: flowplanTemplateZip({ name: "x", kind: "database", category: "", content: { database: { fields: [{}], views: [{}] } } }) };
  assert.ok(codes(await inspectPackage(docPackage({ payload: [wrongKind] }))).includes("payload-kind"));
  // Attachment listed but missing / damaged.
  const inner = writeZip([["template.json", Buffer.from(JSON.stringify({ format: "flowplan-template-1", name: "x", kind: "document", payload: JSON.stringify({ html: "<p/>" }), files: [{ id: "00000000-0000-4000-8000-000000000000", name: "a.png", mime: "image/png", sha256: "0".repeat(64) }] }))]]);
  assert.ok(codes(await inspectPackage(docPackage({ payload: [{ path: "payload/template.zip", bytes: inner }] }))).includes("payload-file"));
  const notJson = buildSamplePackage({ ...docSpec(), kind: "workflow", payload: [{ path: "payload/w.json", bytes: Buffer.from("nope") }] });
  assert.ok(codes(await inspectPackage(notJson)).includes("payload-json"));
  const badRule = buildSamplePackage({ ...docSpec(), kind: "link-rules", payload: [linkRulesPayload([{ name: "x", pattern: "(unclosed", template: "https://x" }])] });
  assert.ok(codes(await inspectPackage(badRule)).includes("payload-rule"));
});

test("previews are checked by their bytes, not their names", async () => {
  const fake = await inspectPackage(docPackage({ previews: [], extra: [["preview/1.png", Buffer.from("<svg onload=alert(1)>")]] }));
  assert.ok(codes(fake).includes("preview-type"));
  const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), (await import("node:crypto")).randomBytes(1024 * 1024)]);
  assert.ok(codes(await inspectPackage(docPackage({ previews: [], extra: [["preview/1.png", big]] }))).includes("preview-too-large"));
  const png = docSpec().previews![0];
  const five = await inspectPackage(docPackage({ previews: [png, png, png, png], extra: [["preview/5.png", png]] }));
  assert.ok(codes(five).includes("preview-count"));
  // PNG bytes behind a .jpg name: accepted as PNG, with a warning.
  const renamed = await inspectPackage(docPackage({ previews: [], extra: [["preview/1.jpg", png]] }));
  assert.equal(renamed.ok, true);
  assert.equal(renamed.previews[0].type, "png");
  assert.ok(codes(renamed, "warning").includes("preview-extension"));
});

test("zip bombs are refused", async () => {
  // 5 MB of zeros compress about 1000:1.
  const ratio = await inspectPackage(writeZip([["template.json", Buffer.from("{}")], ["payload/big.json", Buffer.alloc(5 * 1024 * 1024)]]));
  assert.deepEqual(codes(ratio), ["zip-bomb"]);
  // A nested bomb in the payload ZIP.
  const nested = writeZip([["template.json", Buffer.from("{}")], ["files/x", Buffer.alloc(5 * 1024 * 1024)]]);
  const r = await inspectPackage(docPackage({ payload: [{ path: "payload/template.zip", bytes: nested }] }));
  assert.ok(codes(r).includes("zip-bomb"));
  // Declared size smaller than the real data: the stream is cut off.
  const lying = writeZip([["template.json", Buffer.alloc(2000, 65)]]);
  const central = lying.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  lying.writeUInt32LE(10, central + 24); // uncompressed size in the central directory
  lying.writeUInt32LE(10, 22); // and in the local header
  await assert.rejects(readZip(lying));
  // Too many entries.
  const many = writeZip(Array.from({ length: 301 }, (_, i) => [`payload/${i}`, Buffer.from("x")] as [string, Buffer]));
  assert.deepEqual(codes(await inspectPackage(many)), ["zip-too-many"]);
});

test("path traversal, absolute paths and symlinks are refused", async () => {
  for (const name of ["../evil.json", "payload/../../evil", "/etc/passwd", "C:/x", "payload\\x", "a\u0000b"]) assert.equal(safeEntryName(name), false, name);
  assert.equal(safeEntryName("payload/template.zip"), true);
  for (const name of ["../evil.json", "/abs.json", "payload/../../x"]) {
    const r = await inspectPackage(writeZip([["template.json", Buffer.from("{}")], [name, Buffer.from("x")]]));
    assert.equal(r.ok, false, name);
    assert.ok(codes(r).some((c) => c === "zip-path" || c === "zip-invalid"), `${name}: ${codes(r)}`);
  }
  const link = writeZip([["template.json", Buffer.from("{}")], ["payload/link", Buffer.from("/etc/passwd")]]);
  const central = link.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  link.writeUInt32LE((0o120777 << 16) >>> 0, central + 38);
  assert.deepEqual(codes(await inspectPackage(link)), ["zip-symlink"]);
});

test("workflow analysis: hosts, AI, e-mail, secret-like values", async () => {
  const r = await inspectPackage(workflowPackage());
  assert.equal(r.ok, true);
  const wf = r.analysis.workflow!;
  assert.deepEqual(wf.hosts, ["api.example.com"]);
  assert.equal(wf.ai, true);
  assert.equal(wf.email, true);
  assert.equal(wf.nodeCount, 4);
  assert.deepEqual(wf.triggers, ["trigger.manual"]);
  assert.ok(wf.secretWarnings >= 1);
  assert.ok(codes(r, "warning").includes("secret-like"));
  const clean = await inspectPackage(workflowPackage({ headers: [{ name: "Authorization", value: "{{credential}}" }] }));
  assert.equal(clean.analysis.workflow!.secretWarnings, 0);
  const token = await inspectPackage(workflowPackage({ headers: [], body: "token ghp_abcdefghijklmnopqrstuvwxyz0123456789" }));
  assert.ok(codes(token, "warning").includes("secret-like"));
});

test("HTML in descriptions is flagged; unknown files are dropped", async () => {
  const r = await inspectPackage(docPackage({ description: { de: "Hallo <script>alert(1)</script>" }, extra: [["notes.txt", Buffer.from("x")]] }));
  assert.equal(r.ok, true);
  assert.ok(codes(r, "warning").includes("html-stripped"));
  assert.ok(codes(r, "warning").includes("entry-ignored"));
  const out = await readZip(
    buildPackage(r, {
      title: "Neu",
      summary: { de: "a", en: "" },
      description: { de: "", en: "" },
      category: "projects",
      tags: [],
      minVersion: "0.9.4",
      language: "de",
      license: "MIT",
      author: { name: "A", handle: "a" },
      marketplace: { id: "t", slug: "neu", version: 1, url: "http://x/t/neu" },
    }),
  );
  assert.deepEqual([...out.keys()].sort(), ["payload/template.zip", "preview/1.png", "template.json"]);
  const manifest = JSON.parse(out.get("template.json")!.toString());
  assert.equal(manifest.title, "Neu");
  assert.equal(manifest.license, "MIT");
  assert.deepEqual(manifest.summary, { de: "a" });
  // The repacked package passes again.
  assert.equal((await inspectPackage(writeZip([...out]))).ok, true);
});

test("a document payload is the unchanged flowplan-template-1 ZIP", async () => {
  const payload = documentPayload("X", "projects", "<p>x</p>");
  const r = await inspectPackage(docPackage({ payload: [payload] }));
  assert.deepEqual(r.payloadEntries[0][1], payload.bytes);
});

// ---- Themes (kind "theme", docs/specs/themes.md of the Flowplan server) ----

test("theme: Flowplan's package passes, with its four pictures of 1600 × 1000", async () => {
  const r = await inspectPackage(themePackage());
  assert.equal(r.ok, true, JSON.stringify(r.findings));
  assert.equal(r.manifest?.kind, "theme");
  assert.deepEqual(r.analysis.theme, { name: { de: "Klar", en: "Clear" }, fonts: ["system"], switches: ["sidebarLayout", "quietActiveRow", "formattingToolbar", "viewTools", "topbar"] });
  assert.deepEqual(r.previews.map((p) => [p.n, p.type]), [[1, "png"], [2, "png"], [3, "png"], [4, "png"]]);
  assert.deepEqual(imageSize(r.previews[0].bytes), { w: 1600, h: 1000 });
  assert.deepEqual(r.payloadEntries.map(([n]) => n), ["payload/theme.json"]);
  // oklch() colours and a theme without the optional parts.
  const minimal = themeTokens();
  delete minimal.description;
  delete minimal.author;
  delete minimal.switches;
  minimal.tokens = { colors: minimal.tokens.colors };
  minimal.tokens.colors.light.accent = "oklch(55% 0.18 250)";
  minimal.tokens.colors.dark.accent = "oklch(0.75 0.12 250deg)";
  assert.equal((await inspectPackage(themePackage(minimal))).ok, true);
  // The download carries the payload and the previews unchanged.
  const stored = await readZip(buildPackage(r, { title: "Clear", summary: { de: "a", en: "b" }, description: { de: "", en: "" }, category: "other", tags: [], minVersion: "0.16.0", language: "multi", license: "CC0-1.0", author: { name: "A", handle: "a" }, marketplace: { id: "x", slug: "clear", version: 1, url: "https://m/t/clear" } }));
  assert.deepEqual([...stored.keys()].sort(), ["payload/theme.json", "preview/1.png", "preview/2.png", "preview/3.png", "preview/4.png", "template.json"]);
  assert.equal(JSON.parse(stored.get("template.json")!.toString()).kind, "theme");
});

test("theme: only payload/theme.json under payload/, and a minVersion that knows themes", async () => {
  const font = ["payload/fonts/a.woff2", Buffer.from("wOF2xxxxxxxx")] as [string, Buffer];
  const extra = await inspectPackage(themePackage(undefined, { extra: [font] }));
  assert.deepEqual(codes(extra), ["payload-extra"]);
  assert.equal(extra.findings.find((f) => f.code === "payload-extra")?.at, "payload/fonts/a.woff2");
  assert.ok(codes(await inspectPackage(themePackage(undefined, { manifest: { payload: "payload/look.json" }, extra: [["payload/look.json", Buffer.from(JSON.stringify(themeTokens()))]] }))).includes("payload-path"));
  const old = await inspectPackage(themePackage(undefined, { minVersion: "0.14.9" }));
  assert.equal(old.ok, true);
  assert.deepEqual(codes(old, "warning"), ["theme-min-version"]);
});

test("theme: the same strict check as Flowplan – keys, colours, fonts, ranges, 16 KB, contrast", async () => {
  const fails = async (theme: unknown, code = "theme-invalid") => {
    const r = await inspectPackage(themePackage(theme));
    assert.equal(r.ok, false, JSON.stringify(theme).slice(0, 200));
    assert.deepEqual(codes(r), [code], JSON.stringify(r.findings));
    return r.findings[0];
  };
  const edit = (fn: (t: any) => void) => {
    const t = themeTokens();
    fn(t);
    return t;
  };
  assert.match((await fails(edit((t) => (t.css = "body{display:none}")))).en, /invalid/);
  await fails(edit((t) => (t.tokens.colors.light.glow = "#ffffff")));
  await fails(edit((t) => (t.switches.sparkle = true)));
  await fails(edit((t) => (t.switches.topbar = "loud")));
  await fails(edit((t) => (t.tokens.colors.light.bg = "#fff")));
  await fails(edit((t) => (t.tokens.colors.light.bg = "red")));
  await fails(edit((t) => (t.tokens.colors.light.bg = "rgb(255,255,255)")));
  await fails(edit((t) => (t.tokens.colors.light.bg = "#fff;background:url(https://x)")));
  await fails(edit((t) => (t.tokens.colors.light.accent = "oklch(0.5 0.9 250)")));
  await fails(edit((t) => delete t.tokens.colors.dark.text));
  await fails(edit((t) => (t.tokens.fonts = { ui: "comic-sans" })));
  const custom = await fails(edit((t) => (t.tokens.fonts = { ui: "custom:0f0e0d0c-0b0a-4908-8706-050403020100" })));
  assert.match(custom.de, /hochgeladene Schrift \(tokens\.fonts\.ui\)/);
  await fails(edit((t) => (t.tokens.type.base = 22)));
  await fails(edit((t) => (t.tokens.type.titleWeight = 625)));
  await fails(edit((t) => (t.tokens.type.docLeading = 2.5)));
  await fails(edit((t) => (t.tokens.radius.panel = 21)));
  await fails(edit((t) => (t.tokens.spacing = 2)));
  await fails(edit((t) => (t.version = 2)));
  await fails(edit((t) => (t.name = { de: "Nur deutsch" })));
  await fails(edit((t) => (t.format = "flowplan.workspace-look")));
  await fails("{nope");
  await fails(`\ufeff${JSON.stringify(themeTokens())}`);
  await fails(edit((t) => (t.description.en = "x".repeat(301))));
  await fails(JSON.stringify({ ...themeTokens(), padding: " ".repeat(17 * 1024) }), "payload-too-large");
  const contrast = await fails(edit((t) => (t.tokens.colors.dark.text = "#2a2a2a")), "theme-contrast");
  assert.match(contrast.en, /text on bg \(dark\)/);
  assert.match(contrast.de, /nicht gut lesbar/);
  // The hover colour must not swallow a row's text; swapped modes have the
  // contrast, but the wrong way round.
  await fails(edit((t) => (t.tokens.colors.light.hover = t.tokens.colors.light.text)), "theme-contrast");
  const swapped = await fails(edit((t) => (t.tokens.colors = { light: t.tokens.colors.dark, dark: t.tokens.colors.light })), "theme-contrast");
  assert.equal(swapped.en, "Light needs dark text on light surfaces, dark light text on dark ones.");
  // Muted text counts too, on the sidebar as well.
  await fails(edit((t) => (t.tokens.colors.light.muted = "#a0a0a0")), "theme-contrast");
});
