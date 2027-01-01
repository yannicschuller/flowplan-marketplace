// The sign-in link by e-mail: what the form says to each answer of the
// server, and that a sent link can be sent again or to another address. How
// it behaves in the browser (focus, the countdown) has no tests here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BASE, req, useTempData } from "./helpers";
useTempData();
import { LinkForm, LinkSent } from "../components/login-options";
import { handle } from "../lib/http";
import { translate } from "../lib/i18n";
import { RESEND_SECONDS, linkAnswer, problemText, waitText, type LinkAnswer, type LinkProblem } from "../lib/login-link";
import { emailLoginRoute } from "../lib/routes";

const de = translate("de");
const en = translate("en");
const ask = async (email: string, ip = "203.0.113.50") =>
  linkAnswer(await handle(() => emailLoginRoute(req("/api/auth/email", { method: "POST", json: { email, next: "/me" }, headers: { origin: BASE, "x-forwarded-for": ip } }))));
const says = (answer: LinkAnswer) => (answer.problem === null ? "" : problemText(en, answer));

// `run` with these settings of the server.
async function settings(env: Record<string, string>, run: () => Promise<void>) {
  Object.assign(process.env, env);
  try {
    await run();
  } finally {
    for (const key of Object.keys(env)) delete process.env[key];
  }
}

test("only an address the server refuses is asked about", async () => {
  assert.match(says(await ask("not-an-address")), /Is the address right\?/);
  const others = [null, new Response("<h1>Bad gateway</h1>", { status: 502 }), Response.json({ error: "internal" }, { status: 500 }), Response.json({ error: "rate_limited", retryAfter: 90 }, { status: 429 })];
  for (const response of others) assert.doesNotMatch(says(await linkAnswer(response)), /address/);
  assert.match(says(await linkAnswer(null)), /^No connection/);
  assert.match(says(await linkAnswer(others[1]!)), /^Something went wrong on our side/);
});

test("a link counts as sent only when the e-mail went out", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "info", () => {});
  // The mail server cannot be reached.
  await settings({ SMTP_HOST: "127.0.0.1", SMTP_PORT: "1", SMTP_FROM: "test@example.org" }, async () => {
    assert.deepEqual(await ask("nomail@example.org"), { problem: "server" });
  });
  // The demo has none and shows the link.
  await settings({ MARKETPLACE_DEMO: "1" }, async () => {
    const answer = await ask("demo-link@example.org");
    assert.equal(answer.problem, null);
    assert.match((answer as { demoLink: string }).demoLink, /\/login\/confirm\?token=/);
  });
  assert.deepEqual(await linkAnswer(Response.json({ ok: true, delivered: true })), { problem: null, demoLink: undefined });
});

test("too many attempts: how long it takes comes from the server", async (t) => {
  t.mock.method(console, "info", () => {});
  await settings({ MARKETPLACE_DEMO: "1" }, async () => {
    for (let i = 0; i < 3; i++) assert.equal((await ask("often@example.org", `198.51.100.${i}`)).problem, null);
    const answer = await ask("often@example.org", "198.51.100.9");
    assert.equal(answer.problem, "limited");
    assert.match(says(answer), /^Too many attempts\. You can try again in (59|60) minutes\.$/);
  });
});

test("the wait in words", () => {
  assert.deepEqual([1, 45, 90, 91, 3600].map((s) => waitText(de, s)), ["1 Sekunde", "45 Sekunden", "90 Sekunden", "2 Minuten", "60 Minuten"]);
  assert.equal(waitText(en, 1), "1 second");
});

const sentHtml = (over: Partial<ComponentProps<typeof LinkSent>>) =>
  renderToStaticMarkup(createElement(LinkSent, { email: "anna@example.org", sent: 1, wait: 0, busy: false, problem: null, onAgain() {}, onOther() {}, ...over }));

test("after the link: another address at any time, again after the pause", () => {
  const html = sentHtml;
  // [label, whether it is off]
  const buttons = (markup: string) => [...markup.matchAll(/<button([^>]*)>([^<]+)</g)].map((m) => [m[2], / disabled/.test(m[1])]);
  assert.deepEqual(buttons(html({ wait: RESEND_SECONDS })), [
    ["Use another address", false],
    ["Send again in 60 seconds", true],
  ]);
  assert.deepEqual(buttons(html({})), [
    ["Use another address", false],
    ["Send again", false],
  ]);
  assert.match(html({}), /We sent a link to anna@example\.org\./);
  // Sent once more: it says so. A failure leaves both there.
  assert.match(html({ sent: 2 }), /We sent another link to anna@example\.org\./);
  const failed = html({ problem: { problem: "offline" } });
  assert.match(failed, /role="alert">No connection/);
  assert.equal(buttons(failed).length, 2);
});

const formHtml = (over: Partial<ComponentProps<typeof LinkForm>>) =>
  renderToStaticMarkup(createElement(LinkForm, { alternative: true, email: "anna@example.org", wait: 0, busy: false, problem: null, onEmail() {}, onSubmit() {}, ...over }));

test("too many attempts: one wait on the page, and the message goes with it", () => {
  const limited: LinkProblem = { problem: "limited", wait: 2540 };
  // Ten minutes after the answer: the button counts down, so the message
  // beside it names no time of its own.
  const html = sentHtml({ problem: limited, wait: 1940 });
  assert.match(html, /role="alert">Too many attempts\.</);
  assert.deepEqual(html.match(/in \d+ minutes/g), ["in 33 minutes"]);
  assert.match(formHtml({ problem: limited, wait: 2540 }), /role="alert">Too many attempts\. You can try again in 43 minutes\.</);
  // Over: "Send again" works, nothing says otherwise.
  for (const over of [sentHtml({ problem: limited }), formHtml({ problem: limited })]) assert.doesNotMatch(over, /role="alert"/);
  assert.match(formHtml({ problem: { problem: "offline" } }), /role="alert">No connection/);
});

test("while the link is on its way, the address stays the one it goes to", () => {
  assert.match(formHtml({ busy: true }), /<input[^>]* readOnly=""/);
  assert.doesNotMatch(formHtml({}), /readOnly/);
});

test("the e-mail form says \"Or\" only below another way to sign in", () => {
  assert.match(formHtml({}), />Or with a link by e-mail</);
  assert.match(formHtml({ alternative: false }), />Sign in with a link by e-mail</);
});
