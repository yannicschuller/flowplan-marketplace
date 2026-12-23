// Direct submission from a Flowplan (README "Direct submission",
// lib/grants.ts, lib/connect.ts): the connect window's messages, the grant
// and everything it must not do.
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, req, useTempData } from "./helpers";
useTempData();
import { all, now, one, run } from "../lib/db";
import { GRANTS_PER_USER, GRANT_DAYS, createGrant, userGrants } from "../lib/grants";
import { connectDone, connectRequest, instanceOrigin } from "../lib/connect";
import { cleanup } from "../lib/cleanup";
import { sha256 } from "../lib/secret";
import { handle } from "../lib/http";
import { createGrantRoute, deleteAccountRoute, directCors, directDisconnectRoute, directGrantRoute, directInfoRoute, directPreflight, directSubmitRoute, inspectRoute, profileRoute, revokeGrantRoute, submitRoute, withdrawRoute } from "../lib/routes";
import { docPackage, flowletPackage, form, themePackage } from "./fixtures";
import { author, submitVia } from "./flow";

const FLOWPLAN = "https://flowplan.example.org";
const EVIL = "https://evil.example";
const bearer = (token: string, origin: string | null = FLOWPLAN) => ({ authorization: `Bearer ${token}`, ...(origin ? { origin } : {}) });
const body = (bytes: Uint8Array | null, meta: Record<string, unknown> = {}) => {
  const data = new FormData();
  data.set("meta", JSON.stringify(form(meta)));
  if (bytes) data.set("package", new Blob([new Uint8Array(bytes)]), "x.flowplan-template");
  return data;
};
async function direct(headers: Record<string, string>, bytes: Uint8Array | null = docPackage(), meta: Record<string, unknown> = {}, query = "") {
  const request = req(`/api/direct/submissions${query}`, { method: "POST", body: body(bytes, meta), headers });
  const r = await handle(() => directSubmitRoute(request), { cors: directCors(request) });
  return { status: r.status, headers: r.headers, data: (await r.json()) as Record<string, any> };
}
const templates = () => one<{ n: number }>("SELECT COUNT(*) AS n FROM templates")!.n;

test("connect window: only the opener's request counts, and only its real origin", () => {
  const opener = {};
  const state = "s".repeat(43);
  const data = { type: "flowplan-connect-request", state };
  assert.deepEqual(connectRequest({ origin: FLOWPLAN, source: opener, data }, opener), { origin: FLOWPLAN, state, acceptable: true });
  assert.equal(connectRequest({ origin: FLOWPLAN, source: {}, data }, opener), null, "another window");
  assert.equal(connectRequest({ origin: FLOWPLAN, source: null, data }, null), null, "no opener");
  // What the message claims does not matter, only where it came from.
  assert.equal(connectRequest({ origin: EVIL, source: opener, data: { ...data, origin: FLOWPLAN } }, opener)!.origin, EVIL);
  for (const bad of [null, "x", { type: "other", state }, { type: data.type }, { type: data.type, state: "short" }, { type: data.type, state: `${"s".repeat(40)}<b>` }]) assert.equal(connectRequest({ origin: FLOWPLAN, source: opener, data: bad }, opener), null);
  for (const [origin, ok] of [["http://flowplan.example.org", false], ["null", false], ["http://192.168.1.5:3000", true], ["http://localhost:3000", true], ["http://10.0.0.5.evil.example", false]] as const)
    assert.equal(connectRequest({ origin, source: opener, data }, opener)!.acceptable, ok, origin);
  const request = connectRequest({ origin: FLOWPLAN, source: opener, data }, opener)!;
  assert.equal(connectDone({ origin: FLOWPLAN, source: opener, data: { type: "flowplan-connect-done", state } }, opener, request), true);
  assert.equal(connectDone({ origin: FLOWPLAN, source: opener, data: { type: "flowplan-connect-done", state: "t".repeat(43) } }, opener, request), false, "another state");
  assert.equal(connectDone({ origin: EVIL, source: opener, data: { type: "flowplan-connect-done", state } }, opener, request), false, "the opener went elsewhere");
});

test("an instance origin is exactly an origin", () => {
  for (const ok of [FLOWPLAN, "https://flowplan.example.org:8443", "http://127.0.0.1:3000", "http://[::1]:3000", "http://nas.local"]) assert.equal(instanceOrigin(ok), ok);
  for (const bad of [null, "", "null", "*", `${FLOWPLAN}/`, `${FLOWPLAN}/path`, "https://FLOWPLAN.example.org", "https://a:b@flowplan.example.org", "flowplan.example.org", "javascript:alert(1)", "http://flowplan.example.org", "https://flowplan.example.org\r\nX: y"]) assert.equal(instanceOrigin(bad), null, String(bad));
});

test("allowing needs the session, the same origin and the CSRF token; only the hash is stored", async () => {
  const a = author();
  const ask = (headers: Record<string, string>, json: unknown = { origin: FLOWPLAN }) => handle(() => createGrantRoute(req("/api/me/grants", { method: "POST", headers, json })));
  assert.equal((await ask({ ...a.headers, origin: EVIL })).status, 403);
  assert.equal((await ask({ ...a.headers, "x-csrf-token": "wrong" })).status, 403);
  assert.equal((await ask({ origin: BASE })).status, 401);
  for (const origin of ["http://flowplan.example.org", "null", `${FLOWPLAN}/x`, 5, undefined]) assert.equal((await ask(a.headers, { origin })).status, 400, String(origin));
  assert.equal(all("SELECT * FROM submit_grants").length, 0);
  const r = await ask(a.headers);
  const grant = (await r.json()) as { id: string; token: string; expiresAt: number; account: { name: string } };
  assert.equal(r.status, 201);
  assert.equal(r.headers.get("access-control-allow-origin"), null);
  assert.match(grant.token, /^mpg_[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(grant.account, { name: a.user.name });
  const row = one<Record<string, unknown>>("SELECT * FROM submit_grants WHERE id=?", grant.id)!;
  assert.equal(row.token_hash, sha256(grant.token));
  assert.ok(!JSON.stringify(row).includes(grant.token));
  assert.equal(row.origin, FLOWPLAN);
  assert.equal(Number(row.expires_at) - Number(row.created_at), GRANT_DAYS * 86_400_000);
});

test("a theme goes in from the Flowplan, with the same checks as the submit page", async () => {
  const a = author();
  const { token, id } = createGrant(a.user, FLOWPLAN);
  const sent = await direct(bearer(token), themePackage(), { titleEn: "Clear", minVersion: "0.16.0" });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  assert.equal(sent.headers.get("access-control-allow-origin"), FLOWPLAN);
  assert.equal(sent.headers.get("access-control-allow-credentials"), null);
  assert.match(sent.headers.get("vary")!, /Origin/);
  const v = one<{ status: string; author_id: string; kind: string }>("SELECT v.status, t.author_id, t.kind FROM versions v JOIN templates t ON t.id=v.template_id WHERE v.id=?", sent.data.versionId)!;
  assert.deepEqual({ ...v }, { status: "submitted", author_id: a.user.id, kind: "theme" });
  assert.ok(one<{ last_used_at: number }>("SELECT last_used_at FROM submit_grants WHERE id=?", id)!.last_used_at);
  // Licence and rights are checked as always.
  assert.deepEqual((await direct(bearer(token), docPackage(), { rights: false })).data.fields, ["rights"]);
  assert.deepEqual((await direct(bearer(token), docPackage(), { license: "GPL-3.0" })).data.fields, ["license"]);
  assert.equal((await direct(bearer(token), null)).data.error, "package_missing");
  const broken = await direct(bearer(token), Buffer.from("not a zip"));
  assert.equal(broken.status, 422);
  assert.ok(broken.data.findings.some((f: { level: string; de: string; en: string }) => f.level === "error" && f.de && f.en));
  const tooBig = req("/api/direct/submissions", { method: "POST", headers: { ...bearer(token), "content-length": String(26 * 1024 * 1024) }, body: "x" });
  assert.equal((await handle(() => directSubmitRoute(tooBig), { cors: directCors(tooBig) })).status, 413);
  assert.equal((await direct(bearer(token), flowletPackage())).status, 201, "every kind");
});

test("only new templates: ?template= and ?edit= mean nothing here", async () => {
  const a = author();
  const first = await submitVia(a, docPackage());
  const { token } = createGrant(a.user, FLOWPLAN);
  const other = await direct(bearer(token), docPackage(), {}, `?template=${first.data.templateId}&edit=${first.data.versionId}`);
  assert.equal(other.status, 201);
  assert.notEqual(other.data.templateId, first.data.templateId);
});

test("submissions of both ways share one daily limit", async () => {
  const a = author();
  const { token } = createGrant(a.user, FLOWPLAN);
  run("INSERT INTO rate_limits(key,window_start,count) VALUES(?,?,19)", `submit:${a.user.id}`, now());
  assert.equal((await submitVia(a, docPackage())).status, 201);
  const limited = await direct(bearer(token));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("access-control-allow-origin"), FLOWPLAN, "Flowplan can read why");
  assert.ok(limited.data.retryAfter > 0);
});

test("wrong origin, unknown, expired, revoked or blocked: refused, all alike, nothing stored", async () => {
  const a = author();
  const count = templates();
  const refused = async (headers: Record<string, string>, why: string) => {
    const r = await direct(headers);
    assert.equal(r.status, 401, why);
    assert.equal(r.data.error, "grant_invalid", why);
    return r;
  };
  const good = createGrant(a.user, FLOWPLAN);
  const elsewhere = await refused(bearer(good.token, EVIL), "another origin");
  assert.notEqual(elsewhere.headers.get("access-control-allow-origin"), FLOWPLAN);
  await refused(bearer(good.token, "https://flowplan.example.org.evil.example"), "a longer name");
  await refused(bearer(good.token, "http://flowplan.example.org"), "http instead of https");
  await refused(bearer(good.token, null), "no origin");
  await refused(bearer(good.token, "null"), "a sandboxed page");
  await refused({ origin: FLOWPLAN }, "no token");
  await refused(bearer(good.token.slice(0, -1)), "cut token");
  await refused(bearer(sha256(good.token)), "the stored hash");
  await refused({ origin: FLOWPLAN, cookie: a.headers.cookie, "x-csrf-token": a.headers["x-csrf-token"] }, "a session is no grant");
  const old = createGrant(a.user, FLOWPLAN, now() - GRANT_DAYS * 86_400_000 - 1);
  await refused(bearer(old.token), "expired");
  assert.equal(cleanup().grants, 1);
  assert.equal(one("SELECT 1 FROM submit_grants WHERE id=?", old.id), undefined);
  run("UPDATE users SET blocked_at=? WHERE id=?", now(), a.user.id);
  await refused(bearer(good.token), "blocked");
  run("UPDATE users SET blocked_at=NULL WHERE id=?", a.user.id);
  // Flowplan disconnects: only from its own origin.
  const drop = (headers: Record<string, string>) => handle(() => directDisconnectRoute(req("/api/direct/grant", { method: "DELETE", headers })));
  assert.equal((await drop(bearer(good.token, EVIL))).status, 401);
  assert.equal((await handle(() => directGrantRoute(req("/api/direct/grant", { headers: bearer(good.token) })))).status, 200);
  assert.equal((await drop(bearer(good.token))).status, 200);
  await refused(bearer(good.token), "revoked");
  assert.equal(templates(), count);
});

test("a grant opens no other route, and the cookie route still takes only its session", async () => {
  const a = author();
  const sent = await submitVia(a, docPackage());
  const { token } = createGrant(a.user, FLOWPLAN);
  for (const origin of [FLOWPLAN, BASE]) {
    const headers = bearer(token, origin);
    const calls: [string, () => Promise<Response> | Response][] = [
      ["submit", () => submitRoute(req("/api/submissions", { method: "POST", headers, body: body(docPackage()) }))],
      ["edit", () => submitRoute(req(`/api/submissions?edit=${sent.data.versionId}`, { method: "POST", headers, body: body(null) }))],
      ["withdraw", () => withdrawRoute(req("/x", { method: "POST", headers }), sent.data.versionId)],
      ["rename", () => profileRoute(req("/api/me", { method: "POST", headers, json: { name: "Other" } }))],
      ["another grant", () => createGrantRoute(req("/api/me/grants", { method: "POST", headers, json: { origin: EVIL } }))],
    ];
    for (const [name, call] of calls) {
      const r = await handle(call);
      assert.equal(r.status, origin === BASE ? 401 : 403, name);
      assert.equal(r.headers.get("access-control-allow-origin"), null, name);
    }
  }
  assert.equal((await handle(() => inspectRoute(req("/api/packages/inspect", { method: "POST", headers: bearer(token), body: "x" })))).status, 403);
  // The cookie route from another origin or without the CSRF token: as before.
  const other = (headers: Record<string, string>) => handle(() => submitRoute(req("/api/submissions", { method: "POST", headers, body: body(docPackage()) })));
  assert.equal((await other({ ...a.headers, origin: FLOWPLAN })).status, 403);
  assert.equal((await other({ cookie: a.headers.cookie, origin: BASE })).status, 403);
});

test("preflight: names an acceptable origin, never *, no credentials", async () => {
  const pre = (origin: string) => directPreflight(req("/api/direct/submissions", { method: "OPTIONS", headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "authorization" } }));
  const ok = pre(FLOWPLAN);
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("access-control-allow-origin"), FLOWPLAN);
  assert.equal(ok.headers.get("access-control-allow-credentials"), null);
  assert.equal(ok.headers.get("access-control-allow-headers"), "Authorization");
  for (const bad of ["null", "http://public.example"]) assert.equal(pre(bad).headers.get("access-control-allow-origin"), null, bad);
  const info = directInfoRoute();
  assert.deepEqual(await info.json(), { submit: 1 });
  assert.equal(info.headers.get("access-control-allow-origin"), "*");
});

test("/me removes only one's own connections; the account takes them along", async () => {
  const a = author("Ada");
  const b = author("Bob");
  const mine = createGrant(a.user, FLOWPLAN);
  const remove = (headers: Record<string, string>, id: string, csrf = "") => {
    const data = new FormData();
    data.set("csrf", csrf);
    return handle(() => revokeGrantRoute(req(`/api/me/grants/${id}/revoke`, { method: "POST", headers, body: data }), id));
  };
  await remove(b.headers, mine.id);
  assert.equal(userGrants(a.user.id).length, 1, "someone else's stays");
  const { "x-csrf-token": csrf, ...plain } = a.headers;
  assert.equal((await remove(plain, mine.id)).status, 403, "no CSRF token");
  assert.equal((await remove({ ...plain, origin: EVIL }, mine.id, csrf)).status, 403);
  assert.equal(userGrants(a.user.id).length, 1);
  const done = await remove(plain, mine.id, csrf);
  assert.equal(done.headers.get("location"), "/me?disconnected=1#connections");
  assert.equal(userGrants(a.user.id).length, 0);
  // At most GRANTS_PER_USER: the oldest goes.
  const first = createGrant(a.user, FLOWPLAN, now() - 10_000_000);
  for (let i = 0; i < GRANTS_PER_USER; i++) {
    createGrant(a.user, FLOWPLAN, now() - 5_000_000 + i);
    run("DELETE FROM rate_limits WHERE key=?", `grant:${a.user.id}`);
  }
  assert.equal(userGrants(a.user.id).length, GRANTS_PER_USER);
  assert.ok(!userGrants(a.user.id).some((g) => g.id === first.id));
  assert.throws(() => {
    for (let i = 0; i < 30; i++) createGrant(b.user, FLOWPLAN);
  }, /rate limited/);
  const last = createGrant(a.user, FLOWPLAN);
  const data = new FormData();
  data.set("csrf", csrf);
  data.set("confirm", a.user.handle);
  assert.equal((await deleteAccountRoute(req("/api/me/delete", { method: "POST", headers: plain, body: data }))).status, 303);
  assert.equal(all("SELECT 1 FROM submit_grants WHERE user_id=?", a.user.id).length, 0);
  assert.equal((await direct(bearer(last.token))).status, 401, "deleted account");
});

// With "no-referrer" browsers post the page's form with "Origin: null",
// which requireSameOrigin refuses: the e-mail link would never sign in.
test("the page of the sign-in link lets its form name the origin", () => {
  const page = readFileSync(new URL("../app/login/confirm/page.tsx", import.meta.url), "utf8");
  assert.match(page, /referrer: "same-origin"/);
});
