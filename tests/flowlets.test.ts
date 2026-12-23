// Flowlets: the package check, the scan, and that only what an administrator
// approved carries a signature – over the slug, version, files and author it
// really has. Keys are made here at run time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createPublicKey, generateKeyPairSync, verify, type KeyObject } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADMIN_TOKEN, req, useTempData } from "./helpers";
useTempData();
import { adminRoute, audit } from "../lib/admin";
import { handle } from "../lib/http";
import { inspectPackage } from "../lib/package";
import { bundleHash } from "../lib/flowlet-bundle";
import { resignFlowlets } from "../lib/flowlet-publish";
import { keyId, signedMessage } from "../lib/flowlet-sign";
import { scanPackage } from "../lib/security-scan";
import { seedOfficial, seedSummary } from "../lib/official";
import { downloadable, publicTemplate, slugInUse, uniqueSlug } from "../lib/store";
import { readPackage } from "../lib/storage";
import { readZip, writeZip } from "../lib/zip";
import { one, run } from "../lib/db";
import { deleteAccount } from "../lib/account";
import { flowletZip } from "../lib/sample-packages";
import { docPackage, flowletPackage } from "./fixtures";
import { author, submitVia } from "./flow";

const newKey = () => {
  const pair = generateKeyPairSync("ed25519");
  return { publicKey: pair.publicKey, env: (pair.privateKey.export({ type: "pkcs8", format: "der" }) as Buffer).toString("base64") };
};
const key = newKey();
const useKey = (value: string | null) => {
  if (value === null) delete process.env.MARKETPLACE_FLOWLET_KEY;
  else process.env.MARKETPLACE_FLOWLET_KEY = value;
};
useKey(key.env);

const call = async (method: string, path: string, json?: unknown) => {
  const r = await handle(() => adminRoute(req(`/api/admin/${path}`, { method, json, headers: { authorization: `Bearer ${ADMIN_TOKEN}` } }), path.split("?")[0].split("/")));
  return { status: r.status, data: (await r.json()) as any };
};
const replace = async (id: string, bytes: Buffer) => {
  const body = new FormData();
  body.set("package", new Blob([new Uint8Array(bytes)]), "x.flowplan-template");
  const r = await handle(() => adminRoute(req(`/api/admin/templates/${id}/package`, { method: "POST", body, headers: { authorization: `Bearer ${ADMIN_TOKEN}` } }), ["templates", id, "package"]));
  return { status: r.status, data: (await r.json()) as any };
};
const stored = async (versionId: string) => {
  const entries = await readZip(readPackage(versionId));
  return { manifest: JSON.parse(entries.get("template.json")!.toString("utf8")), flowlet: entries.get("payload/flowlet.zip")! };
};
// What Flowplan does: hash the files itself, then check the signature.
const valid = async (versionId: string, publicKey: KeyObject = key.publicKey) => {
  const { manifest, flowlet } = await stored(versionId);
  const s = manifest.marketplace.flowlet;
  if (!s) return false;
  const hash = bundleHash(await readZip(flowlet));
  return s.hash === hash && verify(null, signedMessage({ slug: manifest.marketplace.slug, version: manifest.marketplace.version, hash, publisher: manifest.author.handle }), publicKey, Buffer.from(s.signature, "base64"));
};
const codes = (r: { findings: { code: string }[] }) => r.findings.map((f) => f.code);
const publish = async (over: Record<string, unknown> = {}, title = "Task list") => {
  const a = author(`Flo ${Math.random().toString(36).slice(2, 7)}`);
  const sent = await submitVia(a, flowletPackage(over), { title });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  const done = await call("POST", `submissions/${sent.data.versionId}/decision`, { decision: "publish" });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  return { a, ...(sent.data as { templateId: string; versionId: string; slug: string }) };
};

test("the package check reads files, grants and network domains", async () => {
  const r = await inspectPackage(flowletPackage({ grants: ["records.read", "network:https://API.example.org"] }));
  assert.equal(r.ok, true, JSON.stringify(r.findings));
  const f = r.analysis.flowlet!;
  assert.deepEqual(f.grants, ["records.read"]);
  assert.deepEqual(f.network, ["https://api.example.org"]);
  assert.deepEqual(f.files.map((x) => x.path), ["app.js", "flowplan-plugin.json", "index.html", "style.css"]);
  assert.match(f.hash, /^[0-9a-f]{64}$/);
  assert.ok(codes(r).includes("external-hosts"));
});

test("the hash: files in path order, whatever the ZIP looks like", async () => {
  const files: [string, Buffer][] = [["b.js", Buffer.from("2")], ["a.js", Buffer.from("1")]];
  // The formula written out, as the contract with Flowplan has it.
  const expected = createHash("sha256").update("a.js\u00001\u00001").update("b.js\u00001\u00002").digest("hex");
  assert.equal(bundleHash(new Map(files)), expected);
  assert.equal(bundleHash(new Map([...files].reverse())), expected);
  const flat = await inspectPackage(flowletPackage());
  const inner = await readZip(flowletZip());
  const folder = writeZip([...inner].map(([n, b]) => [`my-flowlet/${n}`, b] as [string, Buffer]));
  const wrapped = await inspectPackage(flowletPackage({}, {}, { payload: [{ path: "payload/flowlet.zip", bytes: folder }] }));
  assert.equal(wrapped.analysis.flowlet!.hash, flat.analysis.flowlet!.hash);
});

test("refused: broken manifests, unknown grants, files that don't belong", async () => {
  const cases: [string, Buffer][] = [
    ["flowlet-manifest", flowletPackage({ grants: ["records.delete"] })],
    ["flowlet-manifest", flowletPackage({ grants: ["network:http://api.example.org"] })],
    ["flowlet-manifest", flowletPackage({ grants: ["network:https://*.example.org"] })],
    ["flowlet-manifest", flowletPackage({ manifestVersion: 1 })],
    ["flowlet-manifest-missing", flowletPackage({}, { "flowplan-plugin.json": null })],
    ["flowlet-entry", flowletPackage({ entry: "missing.html" })],
    ["flowlet-file-type", flowletPackage({}, { "setup.sh": "echo" })],
    ["flowlet-path", flowletPackage({}, { ".env.txt": "x" })],
    ["flowlet-zip", flowletPackage({}, { "../up.js": "x" })],
    ["flowlet-zip", flowletPackage({}, {}, { payload: [{ path: "payload/flowlet.zip", bytes: Buffer.from("not a zip") }] })],
    ["flowlet-extra-file", flowletPackage({}, {}, { extra: [["payload/more.js", Buffer.from("x")]] })],
  ];
  for (const [code, bytes] of cases) {
    const r = await inspectPackage(bytes);
    assert.equal(r.ok, false, code);
    assert.ok(codes(r).includes(code), `${code}: ${codes(r).join(", ")}`);
  }
});

test("the scan names what a reviewer has to look at", async () => {
  const clean = await scanPackage(flowletPackage());
  assert.equal(clean.verdict, "clean", JSON.stringify(clean.findings));
  const check = async (js: string, code: string, severity: string, manifest: Record<string, unknown> = {}) => {
    const r = await scanPackage(flowletPackage(manifest, { "app.js": js }));
    assert.equal(r.findings.find((f) => f.code === code)?.severity, severity, `${code}: ${codes(r).join(", ")}`);
  };
  await check("eval(atob(x))", "flowlet-eval", "warn");
  await check('import("https://cdn.example.org/x.js")', "flowlet-remote-code", "block");
  await check("new RTCPeerConnection()", "flowlet-webrtc", "block");
  await check('fetch("https://evil.example.org/x")', "flowlet-network-undeclared", "warn");
  await check('fetch("https://evil.example.org/x")', "flowlet-url", "info", { grants: ["network:https://api.example.org"] });
  await check("1", "flowlet-network", "warn", { grants: ["network:https://api.example.org"] });
  await check("if (x) { /* \u202e */ }", "flowlet-bidi", "block");
  await check("_0x1a2b3c()", "flowlet-obfuscated", "warn");
  await check('const k = "ghp_abcdefghijklmnopqrstuvwxyz0123456789"', "secret-github-token", "block");
  await check('location.href = "/"', "flowlet-navigation", "warn");
  const remote = await scanPackage(flowletPackage({}, { "index.html": '<script src="//cdn.example.org/a.js"></script>' }));
  assert.equal(remote.verdict, "block");
  const exe = await scanPackage(flowletPackage({}, { "logo.png": Buffer.from("MZ\u0090\u0000".padEnd(200, "\u0000"), "latin1") }));
  assert.equal(exe.verdict, "block");
});

test("a waiting submission has no signature, and one it brings is dropped", async () => {
  const a = author("Forger");
  const forged = flowletPackage({}, {}, { manifest: { marketplace: { slug: "task-list", version: 9, flowlet: { hash: "0".repeat(64), key: "x", signature: "AAAA" } } } });
  const sent = await submitVia(a, forged, { title: "Forged" });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  const { manifest } = await stored(sent.data.versionId);
  assert.equal(manifest.marketplace.flowlet, undefined);
  assert.equal(manifest.marketplace.version, 1);
  // Not downloadable before the approval either.
  assert.equal(downloadable(sent.data.slug), null);
  // Editing it as an admin doesn't sign it.
  assert.equal((await call("PATCH", `submissions/${sent.data.versionId}`, { category: "other" })).status, 200);
  assert.equal((await stored(sent.data.versionId)).manifest.marketplace.flowlet, undefined);
  assert.equal((await call("POST", `submissions/${sent.data.versionId}/decision`, { decision: "reject", message: "No." })).status, 200);
  assert.equal((await stored(sent.data.versionId)).manifest.marketplace.flowlet, undefined);
});

test("approval signs slug, version, files and author; the row and the scan fit the signed package", async () => {
  const { versionId, slug, a } = await publish({}, "Signed");
  assert.equal(await valid(versionId), true);
  const { manifest } = await stored(versionId);
  assert.equal(manifest.minVersion, "0.16.0");
  assert.equal(manifest.author.handle, a.user.handle);
  assert.equal(manifest.marketplace.flowlet.key, keyId(key.publicKey));
  const row = downloadable(slug)!;
  assert.equal(row.version.sha256, createHash("sha256").update(readPackage(versionId)).digest("hex"));
  assert.equal(row.version.min_version, "0.16.0");
  assert.equal(one<{ sha256: string }>("SELECT sha256 FROM security_scans WHERE version_id=?", versionId)!.sha256, row.version.sha256);
});

test("without a key nothing can be published: 503, and the submission waits on", async () => {
  const sent = await submitVia(author("Keyless"), flowletPackage(), { title: "Keyless" });
  useKey(null);
  try {
    const r = await call("POST", `submissions/${sent.data.versionId}/decision`, { decision: "publish" });
    assert.equal(r.status, 503);
    assert.equal(r.data.error, "signing_off");
    assert.deepEqual(one("SELECT status FROM versions WHERE id=?", sent.data.versionId)!, one("SELECT 'submitted' AS status")!);
    assert.equal(publicTemplate(sent.data.slug), null);
    assert.equal((await call("GET", "stats")).data.flowletSigning.configured, false);
    // Other kinds don't need it.
    const doc = await submitVia(author("Doc"), docPackage(), { title: "Doc" });
    assert.equal((await call("POST", `submissions/${doc.data.versionId}/decision`, { decision: "publish" })).status, 200);
    // A value that is no key: refused as well, and never repeated.
    for (const bad of ["not-a-key-but-secret", (generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "der" }) as Buffer).toString("base64")]) {
      useKey(bad);
      const wrong = await call("POST", `submissions/${sent.data.versionId}/decision`, { decision: "publish" });
      assert.equal(wrong.status, 503);
      assert.equal(wrong.data.error, "signing_misconfigured");
      assert.ok(!JSON.stringify(wrong.data).includes(bad.slice(0, 20)));
    }
  } finally {
    useKey(key.env);
  }
});

test("what an admin changes on a published Flowlet is signed again; its address stays", async () => {
  const { templateId, versionId, slug } = await publish({}, "Edited");
  assert.equal((await call("PATCH", `templates/${templateId}`, { category: "planning", notify: false })).status, 200);
  assert.equal(await valid(versionId), true);
  const moved = await call("PATCH", `templates/${templateId}`, { slug: "other-address", notify: false });
  assert.equal(moved.status, 409);
  assert.equal(moved.data.error, "flowlet_slug_fixed");
  const next = await replace(templateId, flowletPackage({ version: "1.1.0" }, { "app.js": "// new\n" }));
  assert.equal(next.status, 200, JSON.stringify(next.data));
  assert.equal(next.data.number, 2);
  assert.equal(await valid(next.data.versionId), true);
  assert.equal(publicTemplate(slug)!.number, 2);
  useKey(null);
  try {
    assert.equal((await call("PATCH", `templates/${templateId}`, { category: "other", notify: false })).status, 503);
    assert.equal((await replace(templateId, flowletPackage({ version: "1.2.0" }))).status, 503);
    assert.equal(publicTemplate(slug)!.number, 2);
  } finally {
    useKey(key.env);
  }
});

test("a withdrawn Flowlet is not handed out; republishing needs the key", async () => {
  const { templateId, versionId, slug } = await publish({}, "Taken down");
  assert.equal((await call("POST", `templates/${templateId}/unpublish`, { reason: "Unsafe" })).status, 200);
  assert.equal(downloadable(slug), null);
  assert.equal(downloadable(slug, 1), null);
  useKey(null);
  assert.equal((await call("POST", `templates/${templateId}/republish`)).status, 503);
  assert.equal(downloadable(slug), null);
  const other = newKey();
  useKey(other.env);
  try {
    assert.equal((await call("POST", `templates/${templateId}/republish`)).status, 200);
    assert.equal(await valid(versionId, other.publicKey), true);
    assert.equal(await valid(versionId), false);
  } finally {
    useKey(key.env);
  }
});

test("a new key: published versions are signed again on start, waiting ones are not", async () => {
  const { versionId } = await publish({}, "Rotated");
  const waiting = await submitVia(author("Waits"), flowletPackage(), { title: "Waits" });
  const other = newKey();
  useKey(other.env);
  try {
    assert.ok((await resignFlowlets(audit)) >= 1);
    assert.equal(await valid(versionId, other.publicKey), true);
    assert.equal((await stored(waiting.data.versionId)).manifest.marketplace.flowlet, undefined);
    assert.equal(await resignFlowlets(audit), 0);
  } finally {
    useKey(key.env);
    await resignFlowlets(audit);
  }
});

test("only the reviewed bytes are signed", async () => {
  const sent = await submitVia(author("Swapped"), flowletPackage(), { title: "Swapped" });
  run("UPDATE versions SET sha256=? WHERE id=?", "0".repeat(64), sent.data.versionId);
  const r = await call("POST", `submissions/${sent.data.versionId}/decision`, { decision: "publish" });
  assert.equal(r.status, 409);
  assert.equal(r.data.error, "package_changed");
  assert.equal((await stored(sent.data.versionId)).manifest.marketplace.flowlet, undefined);
});

test("a block verdict needs the reviewer's reason, and it stays with the signed package", async () => {
  const sent = await submitVia(author("Rtc"), flowletPackage({}, { "app.js": "new RTCPeerConnection()" }), { title: "Rtc" });
  assert.equal((await call("POST", `submissions/${sent.data.versionId}/decision`, { decision: "publish" })).status, 409);
  const r = await call("POST", `submissions/${sent.data.versionId}/decision`, { decision: "publish", securityOverride: "Checked by hand: never called." });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.submission.security.overridden, true);
  assert.equal(await valid(sent.data.versionId), true);
});

test("the review: files to read, and what an update changes", async () => {
  const { a, templateId } = await publish({}, "Reviewed");
  const update = await submitVia(a, flowletPackage({ version: "1.1.0", grants: ["records.read", "records.subscribe", "records.create", "network:https://api.example.org"] }, { "app.js": "// v2\n", "extra.js": "1;\n", "style.css": null }), { title: "Reviewed" }, `?template=${templateId}`);
  assert.equal(update.status, 201, JSON.stringify(update.data));
  const { submission } = (await call("GET", `submissions/${update.data.versionId}`)).data;
  assert.deepEqual(submission.diff.flowlet, {
    grantsAdded: ["records.create"],
    grantsRemoved: ["records.update"],
    networkAdded: ["https://api.example.org"],
    networkRemoved: [],
    filesAdded: ["extra.js"],
    filesRemoved: ["style.css"],
    filesChanged: ["app.js", "flowplan-plugin.json"],
  });
  assert.equal(submission.analysis.flowlet.files[0].path, "app.js");
  const file = await call("GET", `submissions/${update.data.versionId}/files/0`);
  assert.equal(file.data.text, "// v2\n");
  assert.equal((await call("GET", `submissions/${update.data.versionId}/files/99`)).status, 404);
});

test("official Flowlets wait for the key, without holding up the rest, and are signed then", async () => {
  const dir = mkdtempSync(join(tmpdir(), "official-"));
  writeFileSync(join(dir, "official-tasks.flowplan-template"), flowletPackage());
  writeFileSync(join(dir, "zz-official-doc.flowplan-template"), docPackage());
  const lines: string[] = [];
  const log = { info: (line: string) => void lines.push(line), warn: (line: string) => void lines.push(`warn ${line}`) };
  const results = async () => (await seedOfficial({ dir, log })).map((o) => o.result);
  useKey(null);
  assert.deepEqual(await results(), ["waiting", "created"]);
  assert.equal(publicTemplate("official-tasks"), null);
  assert.equal(one("SELECT 1 FROM templates WHERE official_key='official-tasks'"), undefined, "nothing half made");
  assert.match(lines[0], /^Official template official-tasks.*MARKETPLACE_FLOWLET_KEY/);
  const waiting = await seedOfficial({ dir, log });
  assert.deepEqual(waiting.map((o) => o.result), ["waiting", "unchanged"]);
  assert.match(seedSummary(waiting), /1 waiting for the signing key, 0 invalid/);
  // A key that is none is a mistake to see, but holds up nothing else either.
  useKey("not a key");
  assert.deepEqual(await results(), ["invalid", "unchanged"]);
  useKey(key.env);
  assert.deepEqual(await results(), ["created", "unchanged"]);
  const row = publicTemplate("official-tasks")!;
  assert.equal(await valid(row.id), true);
  assert.equal((await stored(row.id)).manifest.author.handle, "flowplan");
  assert.deepEqual(await results(), ["unchanged", "unchanged"]);
  // Another key: signed again as the same version, the file still counts as unchanged.
  const other = newKey();
  useKey(other.env);
  await resignFlowlets(audit);
  assert.equal(publicTemplate("official-tasks")!.id, row.id);
  assert.equal(await valid(row.id, other.publicKey), true);
  assert.deepEqual(await results(), ["unchanged", "unchanged"]);
  useKey(key.env);
  await resignFlowlets(audit);
  // A changed file is a new, signed version.
  writeFileSync(join(dir, "official-tasks.flowplan-template"), flowletPackage({ version: "1.0.1" }));
  assert.deepEqual(await results(), ["updated", "unchanged"]);
  const next = publicTemplate("official-tasks")!;
  assert.notEqual(next.id, row.id);
  assert.equal(await valid(next.id), true);
});

test("seed/official: the Flowlets are clean, published with their pictures, and signed", async () => {
  const from = new URL("../seed/official/", import.meta.url);
  const dir = mkdtempSync(join(tmpdir(), "official-"));
  const files = readdirSync(from).filter((n) => n.startsWith("flowlet-"));
  assert.equal(files.length, 6);
  for (const file of files) {
    const bytes = readFileSync(new URL(file, from));
    assert.deepEqual((await scanPackage(bytes)).findings.filter((f) => f.severity !== "info"), [], file);
    writeFileSync(join(dir, file), bytes);
  }
  const outcomes = await seedOfficial({ dir, log: { info() {}, warn() {} } });
  assert.deepEqual(outcomes.map((o) => o.reason ?? o.result), files.map(() => "created"));
  for (const { slug } of outcomes) {
    const row = publicTemplate(slug!)!;
    assert.equal(await valid(row.id), true, slug);
    const version = one<{ previews: string; min_version: string }>("SELECT previews,min_version FROM versions WHERE id=?", row.id)!;
    assert.equal(JSON.parse(version.previews).length, 2, slug);
    assert.equal(version.min_version, "0.16.0", slug);
  }
});

test("stats name the public key for Flowplan, never the private one", async () => {
  const { data } = await call("GET", "stats");
  assert.equal(data.flowletSigning.keyId, keyId(key.publicKey));
  assert.deepEqual(createPublicKey({ key: Buffer.from(data.flowletSigning.publicKey, "base64"), format: "der", type: "spki" }).export({ type: "spki", format: "pem" }), key.publicKey.export({ type: "spki", format: "pem" }));
  assert.ok(!JSON.stringify(data).includes(key.env));
});

test("the address of a published Flowlet stays taken after its author's account is gone", async () => {
  const { templateId } = await publish({}, "Retired list");
  const t = one<{ slug: string; author_id: string }>("SELECT slug,author_id FROM templates WHERE id=?", templateId)!;
  await deleteAccount(one("SELECT * FROM users WHERE id=?", t.author_id)! as Parameters<typeof deleteAccount>[0], { actor: "test", audit });
  assert.equal(one("SELECT 1 FROM templates WHERE id=?", templateId), undefined);
  assert.ok(slugInUse(t.slug));
  assert.notEqual(uniqueSlug("Retired list"), t.slug, "nobody else gets it");
});
