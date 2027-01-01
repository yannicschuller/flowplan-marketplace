// The submit form: what it says is missing agrees with what the server
// refuses, every answer of the server (or none) ends the sending, details
// kept over a sign-in only come back to the same submission and package, and
// a link that no longer fits gets its reason instead of an empty form. How
// it behaves in the browser (focus, sign-in) has no tests here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useTempData } from "./helpers";
useTempData();
import { decide, unpublish } from "../lib/admin";
import { run } from "../lib/db";
import { HttpError } from "../lib/http";
import { translate } from "../lib/i18n";
import { parseAuthorForm } from "../lib/store";
import { EMPTY_FIELDS, answerOf, belongsTo, detailsFor, formProblems, refusedFields, tagsOf, type Fields } from "../lib/submit-form";
import { submitTarget } from "../lib/submit-target";
import { SubmitForm } from "../components/submit-form";
import { docPackage } from "./fixtures";
import { author, submitVia } from "./flow";

const t = translate("en");
const filled: Fields = { ...EMPTY_FIELDS, titleEn: "Weekly plan", summaryEn: "Plans a week", tags: "plan, #week", rights: true };
// The fields the server names, null when it takes the form.
const refused = (fields: Fields): string[] | null => {
  try {
    parseAuthorForm({ ...fields, tags: tagsOf(fields.tags) });
    return null;
  } catch (error) {
    assert.ok(error instanceof HttpError);
    return (error.extra as { fields: string[] }).fields;
  }
};
const cases: Record<string, Partial<Fields>> = {
  complete: {},
  "one summary is enough": { summaryDe: "Plant die Woche", summaryEn: "" },
  "no title": { titleEn: " " },
  "a German title only": { titleDe: "Wochenplan", titleEn: "" },
  "a title of one character": { titleEn: "W" },
  "a German title of one character": { titleDe: "W" },
  "no summary": { summaryEn: "  " },
  "eleven tags": { tags: "a,b,c,d,e,f,g,h,i,j,k" },
  "a long tag": { tags: "x".repeat(33) },
  "no version number": { minVersion: "0.17" },
  "rights not confirmed": { rights: false },
};

for (const required of [true, false])
  test(`the form marks what the server would refuse (English title ${required ? "required" : "not required yet"})`, () => {
    process.env.MARKETPLACE_REQUIRE_ENGLISH_TITLE = required ? "on" : "";
    try {
      for (const [name, over] of Object.entries(cases)) {
        const fields = { ...filled, ...over };
        const marked = Object.keys(formProblems(t, fields, { englishRequired: required }));
        const names = refused(fields)?.map((n) => n.split(".")[0]);
        assert.equal(marked.length > 0, !!names, `${name}: ${marked} / ${names}`);
        if (names) assert.ok(marked.some((m) => names.includes(m)), `${name}: ${marked} / ${names}`);
      }
      // An untouched form names everything at once, each with a sentence.
      const all = formProblems(t, EMPTY_FIELDS, { englishRequired: required });
      assert.deepEqual(Object.keys(all).sort(), ["rights", "summaryDe", "summaryEn", "titleEn"]);
    } finally {
      delete process.env.MARKETPLACE_REQUIRE_ENGLISH_TITLE;
    }
  });

test("fields only the server refuses are marked as well", () => {
  const found = refusedFields(t, ["tags.3", "category", "unknown"], filled);
  assert.deepEqual(Object.keys(found), ["tags", "category"]);
  assert.ok(Object.values(found).every(Boolean));
});

test("a lost connection or a proxy's error page is an answer without anything in it", async () => {
  assert.deepEqual(await answerOf(null), {});
  assert.deepEqual(await answerOf(new Response("<h1>Bad gateway</h1>", { status: 502 })), {});
  assert.deepEqual(await answerOf(new Response("null")), {});
  assert.deepEqual(await answerOf(Response.json({ error: "signed_out" }, { status: 401 })), { error: "signed_out" });
});

test("details kept over a sign-in come back to the same submission and package only", () => {
  const kept = { target: "version:a", package: 5, fields: filled, at: 0 };
  assert.equal(detailsFor(kept, "version:a", 5), filled);
  assert.equal(detailsFor(kept, "new", 5), null);
  assert.equal(detailsFor(kept, "version:a", 6), null);
  assert.equal(detailsFor(kept, "version:a", null), null);
  assert.equal(detailsFor(undefined, "new", null), null);
});

test("a package kept in the browser shows up in its own submission only", () => {
  assert.equal(belongsTo({ target: "version:a" }, "version:a"), true);
  assert.equal(belongsTo({ target: "version:a" }, "new"), false);
  assert.equal(belongsTo({ target: "new" }, "version:a"), false);
  assert.equal(belongsTo({}, "new"), true);
  assert.equal(belongsTo({}, "edit:b"), false);
});

test("/submit: the form for what is possible, the reason for what is not", async () => {
  const a = author("Zielautorin");
  const other = author("Anderer");
  const { templateId, versionId } = (await submitVia(a, await docPackage())).data as { templateId: string; versionId: string };
  const edit = (who = a) => submitTarget(t, who.user, { edit: versionId });
  const next = (who = a) => submitTarget(t, who.user, { template: templateId });
  const reason = (target: ReturnType<typeof edit>) => ("blocked" in target ? target.blocked : assert.fail("not blocked"));
  const mode = (target: ReturnType<typeof edit>) => ("mode" in target ? target.mode.type : assert.fail(target.blocked));

  assert.equal(mode(submitTarget(t, a.user, {})), "new");
  assert.equal(mode(edit()), "edit");
  assert.match(reason(edit(other)), /no such submission/);
  assert.match(reason(submitTarget(t, a.user, { edit: "gone" })), /no such submission/);
  assert.match(reason(next()), /not in the marketplace/);
  run("UPDATE versions SET status='in_review' WHERE id=?", versionId);
  assert.match(reason(edit()), /being reviewed/);
  await decide(versionId, { decision: "request_changes", message: "Please add a picture." }, "Admin");
  assert.equal(mode(edit()), "edit");
  run("UPDATE versions SET status='submitted' WHERE id=?", versionId);
  await decide(versionId, { decision: "publish" }, "Admin");
  assert.match(reason(edit()), /can no longer be edited/);
  assert.equal(mode(next()), "version");
  assert.match(reason(next(other)), /no such submission/);

  // What the page lets through, the server takes, and the other way round.
  const second = await submitVia(a, await docPackage(), {}, `?template=${templateId}`);
  assert.equal(second.status, 201, JSON.stringify(second.data));
  assert.match(reason(next()), /still waiting for review/);
  assert.equal((await submitVia(a, await docPackage(), {}, `?template=${templateId}`)).data.error, "pending_version");
  await decide(second.data.versionId, { decision: "reject", message: "No." }, "Admin");
  assert.equal(mode(next()), "version");
  await unpublish(templateId, { reason: "Rights unclear" }, "Admin");
  // Taken down by the team: a corrected version may follow.
  assert.equal(mode(next()), "version");
  assert.equal((await submitVia(a, await docPackage(), {}, `?template=${templateId}`)).status, 201);
});

test("the form can always be sent, and its status line is there before anything appears in it", () => {
  const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
  const html = renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router as never },
      createElement(SubmitForm, {
        session: { name: "A", csrf: "x", github: false },
        githubStart: null,
        mode: { type: "new" },
        initial: null,
        login: { github: false, email: true, demo: false },
        returnTo: "/submit?restore=1",
        englishRequired: true,
      }),
    ),
  );
  assert.match(html, /<button type="submit" class="button primary big">/);
  assert.equal(html.match(/<div class="step-status" role="status"><\/div>/g)?.length, 2);
  // Every field has its label.
  const ids = [...html.matchAll(/<(?:input|textarea|select)[^>]* id="([^"]+)"/g)].map((m) => m[1]).filter((id) => !["submit-package", "submit-rights"].includes(id));
  assert.ok(ids.length >= 10);
  for (const id of ids) assert.ok(html.includes(`<label for="${id}">`), id);
});
