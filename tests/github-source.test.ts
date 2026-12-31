// Submitting from a GitHub repository (flowplan#1781, lib/github-source.ts):
// against a mock of GitHub, never the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, req, useTempData } from "./helpers";
useTempData();
import { one, run } from "../lib/db";
import { SESSION_COOKIE, createSession, createUser, csrfFor } from "../lib/auth";
import { parseRepo, sourceFromToken, sourceOf, sourceToken } from "../lib/github-source";
import { handle } from "../lib/http";
import { sha256 } from "../lib/secret";
import { githubPackageRoute, submitRoute, templateRoute } from "../lib/routes";
import type { VersionRow } from "../lib/store";
import { docPackage, form } from "./fixtures";
import { author } from "./flow";

type Asset = { id: number; name: string; bytes: Buffer };
const REPO = "yuna/templates";
function github(opts: { owner?: number; tag?: string | null; assets?: Asset[]; redirect?: string; private?: boolean; status?: number } = {}) {
  const calls: { url: string; auth: string | null }[] = [];
  const assets = opts.assets ?? [{ id: 7, name: "plan.flowplan-template", bytes: docPackage() }];
  const answer = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
  const fetcher = (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    calls.push({ url: input, auth: new Headers(init.headers).get("authorization") });
    assert.equal(init.redirect, "manual");
    if (opts.status) return answer({}, opts.status);
    if (url.host === "release-assets.githubusercontent.com") return new Response(new Uint8Array(assets.find((a) => url.pathname === `/${a.id}`)!.bytes));
    if (url.host !== "api.github.com") throw new Error(`unexpected host ${url.host}`);
    if (url.pathname === "/repos/yuna/old") return new Response(null, { status: 301, headers: { location: `https://api.github.com/repos/${REPO}` } });
    if (url.pathname === `/repos/${REPO}`) return answer({ full_name: REPO, private: !!opts.private, owner: { id: opts.owner ?? 42 } });
    if (url.pathname === `/repos/${REPO}/releases/latest`)
      return opts.tag === null ? answer({}, 404) : answer({ tag_name: opts.tag ?? "v1.0", assets: [...assets.map((a) => ({ id: a.id, name: a.name, size: a.bytes.length })), { id: 99, name: "source.zip", size: 5 }] });
    const id = /\/releases\/assets\/(\d+)$/.exec(url.pathname)?.[1];
    if (id) return new Response(null, { status: 302, headers: { location: opts.redirect ?? `https://release-assets.githubusercontent.com/${id}?signed=1` } });
    return answer({}, 404);
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}
let n = 0;
function githubAuthor(githubId = "42") {
  run("UPDATE users SET github_id=NULL WHERE github_id=?", githubId);
  const user = createUser({ name: `Yuna ${++n}`, githubId, githubLogin: "yuna" });
  const token = createSession(user.id);
  return { user, headers: { cookie: `${SESSION_COOKIE}=${token}`, origin: BASE, "x-csrf-token": csrfFor(token) } };
}
type Author = { headers: Record<string, string> };
const ask = (a: Author, body: Record<string, unknown>, g = github()) => handle(() => githubPackageRoute(req("/api/github/package", { method: "POST", headers: a.headers, json: body }), g.fetcher));
const errorOf = async (r: Response) => [r.status, ((await r.json()) as { error: string }).error];
async function send(a: Author, bytes: Uint8Array, source: string | null, query = "") {
  const body = new FormData();
  body.set("meta", JSON.stringify(form()));
  body.set("package", new Blob([new Uint8Array(bytes)]), "x.flowplan-template");
  if (source) body.set("source", source);
  const r = await handle(() => submitRoute(req(`/api/submissions${query}`, { method: "POST", body, headers: a.headers })));
  return { status: r.status, data: (await r.json()) as Record<string, string> };
}
const version = (id: string) => one<VersionRow>("SELECT * FROM versions WHERE id=?", id)!;

test("a repository is named as owner/name or by its address", () => {
  for (const ok of ["yuna/templates", " https://github.com/yuna/templates ", "github.com/yuna/templates.git", "https://github.com/yuna/templates/releases/tag/v1", "https://www.github.com/yuna/templates?tab=readme"]) assert.equal(parseRepo(ok), "yuna/templates", ok);
  for (const bad of [null, "", "yuna", "yuna/..", "../x", "-a/b", "https://evil.example/yuna/templates", "yuna/a b", "yuna/%2e%2e"]) assert.equal(parseRepo(bad), null, String(bad));
});

test("the newest release's package is fetched, submitted and named as the source", async () => {
  const a = githubAuthor();
  // One package: built a second time, its bytes can differ.
  const built = docPackage();
  const g = github({ assets: [{ id: 7, name: "plan.flowplan-template", bytes: built }] });
  const r = await ask(a, { repo: "https://github.com/yuna/old" }, g);
  assert.equal(r.status, 200);
  const bytes = Buffer.from(await r.arrayBuffer());
  assert.deepEqual(bytes, built);
  const note = r.headers.get("x-package-source")!;
  const sent = await send(a, bytes, note);
  assert.equal(sent.status, 201);
  const source = sourceOf(version(sent.data.versionId))!;
  assert.deepEqual([source.repo, source.tag, source.asset], [REPO, "v1.0", "plan.flowplan-template"]);
  assert.equal(source.releaseUrl, "https://github.com/yuna/templates/releases/tag/v1.0");

  // On the public page's API, once published.
  run("UPDATE versions SET status='published',published_at=1 WHERE id=?", sent.data.versionId);
  run("UPDATE templates SET published_version_id=?,published_at=1 WHERE id=?", sent.data.versionId, sent.data.templateId);
  const detail = ((await templateRoute(sent.data.slug).json()) as { template: { source: Record<string, string> } }).template;
  assert.deepEqual(detail.source, { repo: REPO, tag: "v1.0", url: "https://github.com/yuna/templates", releaseUrl: source.releaseUrl });

  // The same release again is no update; the next one is.
  assert.deepEqual(await errorOf(await ask(a, { repo: REPO, template: sent.data.templateId })), [409, "no_update"]);
  const next = [{ id: 8, name: "plan.flowplan-template", bytes: docPackage({ title: "Plan 2" }) }];
  const update = await ask(a, { repo: REPO, asset: "plan.flowplan-template", template: sent.data.templateId }, github({ tag: "v1.1", assets: next }));
  assert.equal(update.status, 200);
  const second = await send(a, Buffer.from(await update.arrayBuffer()), update.headers.get("x-package-source"), `?template=${sent.data.templateId}`);
  assert.equal(second.status, 201);
  assert.equal(sourceOf(version(second.data.versionId))!.tag, "v1.1");
  // Somebody else's template is not asked about.
  assert.equal((await ask(githubAuthor(), { repo: REPO, template: sent.data.templateId })).status, 404);
});

test("only an own public repository, with a release and a package", async () => {
  const a = githubAuthor();
  assert.deepEqual(await errorOf(await ask(author(), { repo: REPO })), [403, "github_account"]);
  assert.deepEqual(await errorOf(await ask(a, { repo: "nonsense" })), [400, "invalid_repo"]);
  assert.deepEqual(await errorOf(await ask(a, { repo: "yuna/none" })), [404, "repo_missing"]);
  assert.deepEqual(await errorOf(await ask(a, { repo: REPO }, github({ private: true }))), [404, "repo_missing"]);
  assert.deepEqual(await errorOf(await ask(a, { repo: REPO }, github({ owner: 43 }))), [403, "not_your_repo"]);
  assert.deepEqual(await errorOf(await ask(a, { repo: REPO }, github({ tag: null }))), [404, "no_release"]);
  assert.deepEqual(await errorOf(await ask(a, { repo: REPO }, github({ assets: [] }))), [404, "no_package"]);
  assert.deepEqual(await errorOf(await ask(a, { repo: REPO }, github({ status: 500 }))), [502, "github_unreachable"]);
  assert.deepEqual(await errorOf(await ask({ headers: { ...a.headers, "x-csrf-token": "wrong" } }, { repo: REPO })), [403, "csrf"]);
});

test("several packages: the author chooses", async () => {
  const a = githubAuthor();
  const assets = ["a", "b"].map((x, i) => ({ id: 10 + i, name: `${x}.flowplan-template`, bytes: docPackage({ title: `Plan ${x}` }) }));
  assert.deepEqual(await (await ask(a, { repo: REPO }, github({ assets }))).json(), { choose: ["a.flowplan-template", "b.flowplan-template"], repo: REPO });
  const r = await ask(a, { repo: REPO, asset: "b.flowplan-template" }, github({ assets }));
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), assets[1].bytes);
});

test("no other host is asked, and the credentials stay with the API", async () => {
  const a = githubAuthor();
  for (const redirect of ["https://evil.example/x", "http://release-assets.githubusercontent.com/7", "http://169.254.169.254/"]) {
    const g = github({ redirect });
    assert.deepEqual(await errorOf(await ask(a, { repo: REPO }, g)), [502, "github_unreachable"], redirect);
    assert.ok(!g.calls.some((c) => c.url === redirect));
  }
  process.env.GITHUB_CLIENT_ID = "test-id";
  process.env.GITHUB_CLIENT_SECRET = "test-value";
  try {
    const g = github();
    assert.equal((await ask(a, { repo: REPO }, g)).status, 200);
    for (const c of g.calls) assert.equal(!!c.auth, new URL(c.url).host === "api.github.com", c.url);
  } finally {
    delete process.env.GITHUB_CLIENT_ID;
    delete process.env.GITHUB_CLIENT_SECRET;
  }
});

test("too large a file is refused, also when GitHub's size is wrong", async () => {
  const big = [{ id: 7, name: "plan.flowplan-template", bytes: Buffer.alloc(26 * 1024 * 1024) }];
  assert.deepEqual(await errorOf(await ask(githubAuthor(), { repo: REPO }, github({ assets: big }))), [413, "too_large"]);
  const g = github({ assets: big });
  const lying = (async (url: string, init: RequestInit) => {
    const r = await g.fetcher(url, init);
    return url.endsWith("/latest") ? new Response((await r.text()).replace(/"size":\d+/, '"size":1')) : r;
  }) as unknown as typeof fetch;
  assert.deepEqual(await errorOf(await ask(githubAuthor(), { repo: REPO }, { fetcher: lying, calls: [] })), [413, "too_large"]);
});

test("the source only counts for the same bytes, the same account and a day", async () => {
  const a = githubAuthor();
  const bytes = docPackage();
  const source = { repo: REPO, tag: "v1.0", asset: "plan.flowplan-template", sha256: sha256(bytes) };
  const note = sourceToken(a.user, source);
  assert.deepEqual(sourceFromToken(a.user, note, bytes), source);
  assert.equal(sourceFromToken(a.user, note, docPackage({ title: "Other" })), null);
  assert.equal(sourceFromToken(author().user, note, bytes), null);
  assert.equal(sourceFromToken(a.user, note, bytes, Date.now() + 25 * 3_600_000), null);
  for (const bad of [null, "", "x", `${note}x`, `e30.${note.split(".")[1]}`]) assert.equal(sourceFromToken(a.user, bad, bytes), null, String(bad));
  // An upload with a foreign note is a plain upload; replacing the package drops the source, new details keep it.
  const other = await send(a, docPackage({ title: "Other" }), note);
  assert.equal(version(other.data.versionId).source, "");
  const mine = await send(a, bytes, note);
  const id = mine.data.versionId;
  const details = new FormData();
  details.set("meta", JSON.stringify(form()));
  assert.equal((await handle(() => submitRoute(req(`/api/submissions?edit=${id}`, { method: "POST", body: details, headers: a.headers })))).status, 200);
  assert.equal(sourceOf(version(id))!.tag, "v1.0");
  assert.equal((await send(a, docPackage({ title: "By hand" }), null, `?edit=${id}`)).status, 200);
  assert.equal(version(id).source, "");
});
