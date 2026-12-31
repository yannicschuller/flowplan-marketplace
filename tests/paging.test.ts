// Long lists: every template is on exactly one page, also when many were
// published in the same moment, a page beyond the end is the last one, and
// the total is that of the list, not of the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useTempData } from "./helpers";
useTempData();
import { decide } from "../lib/admin";
import { all, run } from "../lib/db";
import { counted, translate } from "../lib/i18n";
import { PAGE_SIZE, templatesPage } from "../lib/store";
import { Pager } from "../components/pager";
import { docPackage } from "./fixtures";
import { author, submitVia } from "./flow";

const a = author("Viel Autorin");
const columns = (table: string) => all<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`).map((c) => c.name);
// Copies of a published template, all with its time of publishing.
async function fill(total: number) {
  const { templateId, versionId } = (await submitVia(a, await docPackage())).data;
  await decide(versionId, { decision: "publish" }, "Admin");
  const copy = (table: string, id: string, values: Record<string, string>) => {
    const names = columns(table);
    run(`INSERT INTO ${table}(${names.join(",")}) SELECT ${names.map((n) => (n in values ? "?" : n)).join(",")} FROM ${table} WHERE id=?`, ...names.filter((n) => n in values).map((n) => values[n]), id);
  };
  for (let i = 1; i < total; i++) {
    copy("templates", templateId, { id: `t${i}`, slug: `copy-${i}`, published_version_id: `v${i}` });
    copy("versions", versionId, { id: `v${i}`, template_id: `t${i}` });
  }
}

test("pages of a list: nothing twice, nothing left out", async () => {
  const total = PAGE_SIZE * 2 + 5;
  await fill(total);
  for (const sort of ["newest", "popular", "updated", "title"]) {
    const pages = ["1", "2", "3"].map((n) => templatesPage({ author: a.user.handle, sort }, n));
    assert.deepEqual(pages.map((p) => [p.rows.length, p.total, p.page, p.pages]), [[PAGE_SIZE, total, 1, 3], [PAGE_SIZE, total, 2, 3], [5, total, 3, 3]], sort);
    assert.equal(new Set(pages.flatMap((p) => p.rows.map((r) => r.slug))).size, total, sort);
  }
  const page = (wanted: string | undefined) => templatesPage({ author: a.user.handle }, wanted).page;
  assert.deepEqual([undefined, "", "0", "-1", "x", "2.5", "99", "9".repeat(30)].map(page), [1, 1, 1, 1, 1, 1, 3, 1]);
  const none = templatesPage({ author: "nobody" }, "4");
  assert.deepEqual([none.rows.length, none.total, none.page, none.pages], [0, 0, 1, 1]);
});

test("the pager leads on and back, and is only there when there is more than one page", () => {
  const html = (page: number, pages: number) => renderToStaticMarkup(createElement(Pager, { page, pages, href: (n: number) => `/?page=${n}`, t: translate("en") }));
  assert.equal(html(1, 1), "");
  assert.match(html(1, 3), /Page 1 of 3/);
  assert.deepEqual([...html(1, 3).matchAll(/rel="(\w+)"/g)].map((m) => m[1]), ["next"]);
  assert.deepEqual([...html(2, 3).matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/?page=1", "/?page=3"]);
  assert.deepEqual([...html(3, 3).matchAll(/rel="(\w+)"/g)].map((m) => m[1]), ["prev"]);
});

test("counted: one is singular, none and many are plural, separators stay", () => {
  assert.deepEqual([0, 1, 2].map((n) => counted(n, "template", "templates")), ["0 templates", "1 template", "2 templates"]);
  assert.equal(counted(1200, "download", "downloads", "1,200"), "1,200 downloads");
});
