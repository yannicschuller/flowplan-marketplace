// The official Flowlet "Custom calendar" as it lies in seed/official: it
// passes the package check, the scan finds nothing to look at, and the
// packed calendar.js counts days as it should (that the seed signs and
// publishes it: flowlets.test.ts). Source and the complete arithmetic tests: official-flowlets/
// custom-calendar in the Flowplan repository.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInThisContext } from "node:vm";
import { inspectPackage } from "../lib/package";
import { scanPackage } from "../lib/security-scan";
import { readZip } from "../lib/zip";

const bytes = readFileSync(join(import.meta.dirname, "../seed/official/flowlet-custom-calendar.flowplan-template"));

test("passes the check and the scan: records of its database, no network", async () => {
  const { findings, analysis } = await inspectPackage(bytes);
  assert.deepEqual(findings.filter((f) => f.level !== "info"), []);
  assert.deepEqual(analysis.flowlet!.grants, ["records.create", "records.read", "records.subscribe", "records.update"]);
  assert.deepEqual(analysis.flowlet!.network, []);
  const scan = await scanPackage(bytes);
  assert.equal(scan.verdict, "clean");
  assert.deepEqual(scan.findings.map((f) => f.code).sort(), ["flowlet-grants", "flowlet-writes"]);
});

test("the packed calendar: ten-day weeks, uneven months, week length 1, days before the first", async () => {
  const bundle = await readZip((await readZip(bytes)).get("payload/flowlet.zip")!);
  runInThisContext(bundle.get("calendar.js")!.toString("utf8"));
  const C = (globalThis as any).calendar;
  const make = (week: number, days: number[], format: object[] = [{ p: "day" }]) => C.make({ week: Array.from({ length: week }, (_, i) => `W${i + 1}`), start: 0, months: days.map((d, i) => ({ n: i ? `M${i + 1}` : "Tethmarifrin", d })), first: 1, era: "", before: "", format });
  const tendays = make(10, Array(15).fill(40), [{ p: "weekdayNumber", a: "-ten of " }, { p: "week", s: "th", a: ", " }, { p: "month" }]);
  assert.equal(C.format(tendays, 0), "1-ten of 1st, Tethmarifrin");
  assert.deepEqual([C.rows(tendays, { year: 1, month: 0 }).length, C.rows(make(1, [3]), { year: 1, month: 0 }).length], [4, 3]);
  for (const c of [tendays, make(7, [31, 1, 28, 5]), make(1, [3, 1])])
    for (let n = -2 * c.length - 1; n <= 2 * c.length; n++) assert.equal(C.toNumber(c, C.toDate(c, n)), n);
  const { year, month, day } = C.toDate(tendays, -1);
  assert.deepEqual([year, month, day], [0, 14, 40]);
});
