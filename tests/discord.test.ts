// The messages to the admins' Discord channel (lib/discord.ts), with fetch
// replaced: nothing leaves the machine.
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { useTempData } from "./helpers";
useTempData();
import { decide } from "../lib/admin";
import { notifyReport } from "../lib/discord";
import { createReport } from "../lib/reports";
import { docPackage } from "./fixtures";
import { author, submitVia } from "./flow";

const WEBHOOK = "https://discord.com/api/webhooks/123456/not-a-real-one";
const real = globalThis.fetch;
const errors: string[] = [];
const realError = console.error;
let sent: { url: string; body: any }[] = [];
let answers: number[] = [];
beforeEach(() => {
  process.env.MARKETPLACE_DISCORD_WEBHOOK = WEBHOOK;
  process.env.MARKETPLACE_ADMIN_URL = "https://admin.example.org/";
  sent = [];
  answers = [];
  errors.length = 0;
  console.error = (...args: unknown[]) => void errors.push(args.join(" "));
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(null, { status: answers.shift() ?? 204 });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = real;
  console.error = realError;
});
const arrived = async (n: number) => {
  for (let i = 0; i < 200 && sent.length < n; i++) await new Promise((r) => setTimeout(r, 10));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(sent.length, n);
  return sent[n - 1].body.embeds[0] as { title: string; description: string };
};

test("a message for a new template, a new version, changes sent back and a report", async () => {
  const a = author("Geheime Person");
  const first = await submitVia(a, docPackage(), { title: "Plan @everyone **fett**" });
  const id = first.data.versionId;
  const made = await arrived(1);
  assert.equal(sent[0].url, WEBHOOK);
  assert.deepEqual(sent[0].body.allowed_mentions, { parse: [] });
  assert.equal(made.title, "Neue Vorlage zur Prüfung");
  assert.match(made.description, /^\*\*Plan \\@everyone \\\*\\\*fett\\\*\\\*\*\*\n.+, Version 1\nAutomatische Prüfung: /);
  assert.ok(made.description.endsWith(`](https://admin.example.org/marketplace/submissions/${id})`));
  // Changed while it waits: no second message.
  await submitVia(a, null, { title: "Plan" }, `?edit=${id}`);
  await arrived(1);
  await decide(id, { decision: "request_changes", message: "Bitte prüfen" }, "test");
  await submitVia(a, null, { title: "Plan" }, `?edit=${id}`);
  assert.equal((await arrived(2)).title, "Überarbeitete Einsendung");
  await decide(id, { decision: "publish" }, "test");
  createReport({ slug: first.data.slug, reason: "spam", text: "Schreib mir an privat@example.org" }, "192.0.2.9");
  const report = await arrived(3);
  assert.equal(report.title, "Vorlage gemeldet");
  assert.match(report.description, /Grund: Spam oder Werbung/);
  const next = await submitVia(a, docPackage(), { title: "Plan" }, `?template=${first.data.templateId}`);
  assert.equal(next.status, 201);
  assert.equal((await arrived(4)).title, "Neue Version zur Prüfung");
  // Nobody's name, address or words leave.
  assert.doesNotMatch(JSON.stringify(sent), /Geheime|example\.org(?!\/)|192\.0\.2/);
});

test("Discord down or the webhook gone: the submission stands, the address is never logged", async () => {
  const input = { title: "X", kind: "document", reason: "other" };
  answers = [500, 429, 204];
  assert.equal(await notifyReport(input, 1), true);
  assert.equal(sent.length, 3);
  answers = [404];
  assert.equal(await notifyReport(input, 1), false);
  assert.equal(sent.length, 4);
  answers = [404];
  assert.equal((await submitVia(author(), docPackage(), { title: "Trotzdem" })).status, 201);
  await arrived(5);
  for (const wrong of ["", "https://example.org/api/webhooks/1/secret-part", "http://discord.com/api/webhooks/1/secret-part"]) {
    process.env.MARKETPLACE_DISCORD_WEBHOOK = wrong;
    assert.equal(await notifyReport(input, 1), false);
  }
  assert.equal(sent.length, 5);
  assert.doesNotMatch(errors.join("\n"), /not-a-real-one|secret-part/);
});
