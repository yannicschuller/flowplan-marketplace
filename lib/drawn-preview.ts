// The picture of a template without one of its own: drawn from what the
// package holds, so every card shows something of its content – a board, a
// calendar, a page, the whiteboard itself – instead of the same symbol.
//
// An SVG of 480 × 300, made of shapes and text only: everything from the
// package is untrusted, so texts are cut and escaped, colours have to be hex
// values, numbers finite, and nothing is ever linked or fetched. null when
// there is nothing to draw (blankPreview() then).
export const DRAWN = { w: 480, h: 300 } as const;
// Part of the picture's address: raise it when the drawings change.
export const DRAWING = 1;
// Kinds with a drawing; Flowlets and themes come with pictures of their own.
export const DRAWN_KINDS: readonly string[] = ["document", "database", "workflow", "whiteboard", "appearance", "link-rules"];

const INK = "#17172b",
  SOFT = "#5b5d7a",
  FAINT = "#9a9bb0",
  LINE = "#e6e4ee",
  BLUE = "#4146e6",
  PAPER = "#ffffff";
const FONT = "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Noto Sans, PingFang SC, Microsoft YaHei, sans-serif";
// Tag colours: [background, text].
const TONES = [
  ["#e7e8ff", "#2f33b8"],
  ["#def3e6", "#11643a"],
  ["#ffeccc", "#7a4a00"],
  ["#fde1e6", "#9b1c3b"],
  ["#e0f0fb", "#0d5480"],
  ["#efe4fc", "#5a2ca0"],
  ["#eceae3", "#4b4d58"],
] as const;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : fallback);
const r = (n: number) => Math.round(n * 10) / 10;
const color = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
// Control characters are not allowed in XML at all.
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hash = (s: string) => [...s.slice(0, 200)].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7);

// Text cannot be measured here: an estimate per character, a little wide.
const charWidth = (c: string) => (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]|\p{Extended_Pictographic}/u.test(c) ? 1.05 : /[iljtfrI.,:;'!|()[\] ]/.test(c) ? 0.33 : /[mwMW@%]/.test(c) ? 0.88 : /[A-ZÄÖÜ]/.test(c) ? 0.69 : 0.56);
const widthOf = (s: string, size: number) => [...s].reduce((w, c) => w + charWidth(c), 0) * size;
const clean = (s: string) => s.slice(0, 600).replace(/\s+/g, " ").trim();
function fit(text: string, size: number, max: number) {
  const s = clean(text);
  if (widthOf(s, size) <= max) return s;
  let out = "",
    w = size * 0.8;
  for (const c of s) {
    w += charWidth(c) * size;
    if (w > max) break;
    out += c;
  }
  return out.trim() ? `${out.trimEnd()}…` : "";
}
function wrap(text: string, size: number, max: number, lines: number): string[] {
  const out: string[] = [];
  let line = "";
  const words = clean(text).split(" ");
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (widthOf(next, size) <= max || !line) {
      line = next;
      continue;
    }
    if (out.length === lines - 1) return [...out, fit(`${line} ${words.slice(i).join(" ")}`, size, max)];
    out.push(fit(line, size, max));
    line = words[i];
  }
  return line ? [...out, fit(line, size, max)] : out;
}

type TextOptions = { size?: number; fill?: string; weight?: number; anchor?: "start" | "middle" | "end"; family?: string };
const text = (x: number, y: number, value: string, { size = 11, fill = INK, weight = 400, anchor = "start", family }: TextOptions = {}) =>
  value ? `<text x="${r(x)}" y="${r(y)}" font-size="${r(size)}" fill="${fill}"${weight === 400 ? "" : ` font-weight="${weight}"`}${anchor === "start" ? "" : ` text-anchor="${anchor}"`}${family ? ` font-family="${family}"` : ""}>${esc(value)}</text>` : "";
const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0, stroke = "") =>
  `<rect x="${r(x)}" y="${r(y)}" width="${r(Math.max(0, w))}" height="${r(Math.max(0, h))}" fill="${fill}"${rx ? ` rx="${r(rx)}"` : ""}${stroke ? ` stroke="${stroke}"` : ""}/>`;
const line = (x1: number, y1: number, x2: number, y2: number, stroke = LINE, width = 1) => `<path d="M${r(x1)} ${r(y1)}L${r(x2)} ${r(y2)}" stroke="${stroke}" stroke-width="${width}" fill="none"/>`;
const tag = (x: number, y: number, label: string, tone: number, max = 90) => {
  const s = fit(label, 9.5, max - 12);
  const [bg, fg] = TONES[tone % TONES.length];
  return s ? rect(x, y - 10, widthOf(s, 9.5) + 12, 15, bg, 7.5) + text(x + 6, y + 1, s, { size: 9.5, fill: fg, weight: 500 }) : "";
};
const svg = (background: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DRAWN.w} ${DRAWN.h}" width="${DRAWN.w}" height="${DRAWN.h}" font-family="${FONT}">${rect(0, 0, DRAWN.w, DRAWN.h, background)}${body}</svg>`;
// A sheet that runs out of the picture at the bottom, with a head line.
const X = 34,
  TOP = 30,
  W = DRAWN.w - 2 * X;
const sheet = (icon: string, title: string) =>
  rect(X, TOP + 3, W, 300, "#17172b", 14).replace("/>", ' opacity=".06"/>') +
  rect(X, TOP, W, 300, PAPER, 14, LINE) +
  (icon ? text(X + 16, TOP + 27, icon, { size: 15 }) : "") +
  text(X + (icon ? 40 : 16), TOP + 27, fit(title, 14, W - 70), { size: 14, weight: 650 });
const emoji = (v: unknown) => (typeof v === "string" && v.length <= 16 && /\p{Extended_Pictographic}/u.test(v) ? v : "");

// A canvas's dots, as one path.
function dotted(step: number, fill: string) {
  let d = "";
  for (let y = step; y < DRAWN.h; y += step) d += `M${step} ${y}h0` + `m${step} 0h0`.repeat(Math.ceil(DRAWN.w / step) - 2);
  return `<path d="${d}" stroke="${fill}" stroke-width="1.5" stroke-linecap="round" fill="none"/>`;
}

/* ---------- Databases ---------- */

type Field = { id: string; name: string; type: string; options: string[] };
type Row = Record<string, unknown>;
type View = { type: string; groupBy: string; dateField: string; endDateField: string };
const dayOf = (v: unknown) => {
  const s = str(obj(v).start ?? v);
  const t = /^\d{4}-\d{2}-\d{2}/.test(s) ? Date.parse(`${s.slice(0, 10)}T00:00:00Z`) : NaN;
  return Number.isFinite(t) ? Math.round(t / 864e5) : null;
};
const optionTone = (field: Field, value: string) => Math.max(0, field.options.indexOf(value));
const shortDate = (day: number) => ((d) => `${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}`)(new Date(day * 864e5));
const plain = (v: unknown): string => (Array.isArray(v) ? v.map(str).filter(Boolean).join(", ") : str(v));

function drawTable(fields: Field[], rows: Row[]) {
  const shown = fields.slice(0, 4);
  const widths = shown.length === 1 ? [1] : [0.4, ...shown.slice(1).map(() => 0.6 / (shown.length - 1))];
  const y0 = TOP + 42;
  let out = rect(X + 1, y0, W - 2, 26, "#f8f7f3") + line(X, y0 + 26, X + W, y0 + 26);
  let x = X + 16;
  shown.forEach((field, i) => {
    const w = widths[i] * (W - 24);
    out += text(x, y0 + 17, fit(field.name, 10, w - 12), { size: 10, fill: SOFT, weight: 550 });
    for (let n = 0; n < 7; n++) {
      const y = y0 + 26 + 30 * n;
      if (i === 0) out += line(X, y + 30, X + W, y + 30);
      const row = rows[n];
      const value = row?.[field.id];
      if (field.type === "checkbox" && row) out += rect(x, y + 9, 12, 12, value === true ? BLUE : PAPER, 3.5, value === true ? BLUE : FAINT);
      else if (field.type === "person" && row) out += `<circle cx="${r(x + 8)}" cy="${y + 15}" r="8" fill="${TONES[(n + 1) % 6][0]}"/>` + rect(x + 22, y + 12, w * 0.4, 6, LINE, 3);
      else if ((field.type === "select" || field.type === "multiselect") && row) out += tag(x, y + 18, str(Array.isArray(value) ? value[0] : value), optionTone(field, str(Array.isArray(value) ? value[0] : value)), w - 6);
      else if (plain(value) || dayOf(value) !== null) out += text(x, y + 19, fit(field.type === "date" && dayOf(value) !== null ? shortDate(dayOf(value)!) : plain(value), 11, w - 12), { size: 11, weight: i === 0 ? 550 : 400, fill: i === 0 ? INK : SOFT });
      // Rows the template does not have yet.
      else if (!row) out += rect(x, y + 12, w * (0.35 + ((n * 7 + i * 5) % 5) / 12), 6, "#efedf4", 3);
    }
    x += w;
  });
  return out;
}
function drawBoard(fields: Field[], rows: Row[], group: Field) {
  const columns = group.options.slice(0, 3),
    w = (W - 24 - (columns.length - 1) * 8) / columns.length;
  const side = fields.find((f) => f.type === "select" && f.id !== group.id);
  let out = "";
  columns.forEach((name, i) => {
    const x = X + 12 + i * (w + 8),
      y = TOP + 44;
    const cards = rows.filter((row) => str(row[group.id]) === name);
    out += rect(x, y, w, 240, "#f6f5f1", 10) + `<circle cx="${r(x + 13)}" cy="${y + 15}" r="4" fill="${TONES[i % TONES.length][1]}"/>` + text(x + 22, y + 19, fit(name, 10.5, w - 44), { size: 10.5, weight: 600 }) + text(x + w - 10, y + 19, String(cards.length || ""), { size: 10, fill: FAINT, anchor: "end" });
    let cy = y + 30;
    for (const row of cards.slice(0, 3)) {
      const lines = wrap(str(row.title), 10.5, w - 28, 2);
      const label = side && str(row[side.id]);
      const h = 16 + Math.max(1, lines.length) * 14 + (label ? 18 : 0);
      out += rect(x + 6, cy, w - 12, h, PAPER, 7, LINE);
      lines.forEach((l, k) => (out += text(x + 14, cy + 18 + k * 14, l, { size: 10.5, weight: 500 })));
      if (label) out += tag(x + 13, cy + h - 10, label, optionTone(side!, label) + 2, w - 26);
      cy += h + 6;
    }
    for (let n = cards.length ? 1 : 0; n < 4 - i && cy < 300; n++, cy += 40) out += rect(x + 6, cy, w - 12, 34, PAPER, 7, LINE) + rect(x + 14, cy + 14, (w - 28) * (0.8 - ((n + i) % 3) * 0.2), 6, "#e9e7ef", 3);
  });
  return out;
}
function drawCalendar(rows: Row[], view: View) {
  const events = rows.map((row) => ({ title: str(row.title), day: dayOf(row[view.dateField]) })).filter((e): e is { title: string; day: number } => e.day !== null);
  const first = events.length ? Math.min(...events.map((e) => e.day)) : 20_454;
  const date = new Date(first * 864e5);
  // From the Monday of the first event's week (day 0, 1970-01-01, was a Thursday).
  const start = first - ((((first + 3) % 7) + 7) % 7);
  // One entry in five weeks says little: another view shows more.
  if (events.filter((e) => e.day < start + 28).length < 2) return "";
  const w = (W - 2) / 7,
    h = 52,
    y0 = TOP + 44;
  let out = "";
  for (let i = 0; i < 35; i++) {
    const day = start + i,
      x = X + 1 + (i % 7) * w,
      y = y0 + Math.floor(i / 7) * h;
    const d = new Date(day * 864e5);
    out += rect(x, y, w, h, i % 7 > 4 ? "#faf9f6" : PAPER, 0, LINE) + text(x + 7, y + 14, String(d.getUTCDate()), { size: 9, fill: d.getUTCMonth() === date.getUTCMonth() ? SOFT : "#c9c8d4" });
    const own = events.filter((e) => e.day === day).slice(0, 2);
    own.forEach((e, k) => (out += rect(x + 3, y + 19 + k * 16, w - 6, 14, TONES[hash(e.title) % 6][0], 4) + text(x + 7, y + 29 + k * 16, fit(e.title, 8.5, w - 14), { size: 8.5, fill: TONES[hash(e.title) % 6][1], weight: 550 })));
  }
  return out;
}
function drawTimeline(rows: Row[], view: View) {
  const bars = rows
    .map((row) => ({ title: str(row.title), from: dayOf(row[view.dateField]), to: dayOf(row[view.endDateField] ?? row[view.dateField]) }))
    .filter((b): b is { title: string; from: number; to: number } => b.from !== null && b.to !== null && b.to >= b.from && b.to - b.from < 4000)
    .slice(0, 6);
  if (bars.length < 2) return "";
  const min = Math.min(...bars.map((b) => b.from)),
    span = Math.max(7, Math.max(...bars.map((b) => b.to)) - min + 1);
  let out = "";
  const x0 = X + 16,
    w = W - 32,
    y0 = TOP + 46;
  for (let i = 0; i <= 6; i++) out += line(x0 + (w * i) / 6, y0 + 8, x0 + (w * i) / 6, 300, "#f0eef5") + (i < 6 ? text(x0 + (w * i) / 6 + 5, y0 + 6, ((d) => `${d.getUTCDate()}.${d.getUTCMonth() + 1}.`)(new Date((min + (span * i) / 6) * 864e5)), { size: 9, fill: FAINT }) : "");
  bars.forEach((b, i) => {
    const x = x0 + ((b.from - min) / span) * w,
      bw = Math.max(16, ((b.to - b.from + 1) / span) * w),
      y = y0 + 20 + i * 34,
      label = fit(b.title, 10, bw - 16),
      tone = TONES[i % 6];
    out += rect(x, y, bw, 24, tone[0], 7);
    // Beside a short bar: right of it, or left where there is no room.
    if (widthOf(clean(b.title), 10) <= bw - 14) out += text(x + 9, y + 16, label, { size: 10, fill: tone[1], weight: 600 });
    else if (x + bw < x0 + w * 0.6) out += text(x + bw + 7, y + 16, fit(b.title, 10, x0 + w - x - bw - 10), { size: 10, fill: SOFT, weight: 500 });
    else out += text(x - 7, y + 16, fit(b.title, 10, x - x0 - 10), { size: 10, fill: SOFT, weight: 500, anchor: "end" });
  });
  return out;
}
function drawCard(front: string, back: string, hint: string, more: string[]) {
  let out = "";
  [-1, 1].forEach((side, i) => (out += `<g transform="rotate(${side * 7} 240 160)">${rect(110 + side * 26, 62, 260, 176, i ? "#efe4fc" : "#e0f0fb", 18, LINE)}${text(240 + side * 26, 80, "", {})}</g>`));
  out += rect(104, 54, 272, 192, PAPER, 18, LINE);
  const big = wrap(front, 25, 236, 2);
  big.forEach((l, k) => (out += text(240, 118 + k * 29 - (big.length - 1) * 14, l, { size: 25, weight: 700, anchor: "middle" })));
  out += line(136, 150, 344, 150);
  wrap(back, 15, 236, 2).forEach((l, k) => (out += text(240, 178 + k * 19, l, { size: 15, fill: BLUE, weight: 600, anchor: "middle" })));
  if (hint && widthOf(clean(back), 15) <= 236) out += text(240, 206, fit(hint, 11, 236), { size: 11, fill: SOFT, anchor: "middle" });
  more.slice(0, 5).forEach((_, i) => (out += `<circle cx="${240 - 24 + i * 12}" cy="230" r="3" fill="${i ? "#d9d7e6" : BLUE}"/>`));
  return out;
}
function drawDatabase(data: Obj, title: string) {
  const db = obj(data.database);
  const fields: Field[] = list(db.fields, 60).map((f) => ({ id: str(obj(f).id), name: str(obj(f).name), type: str(obj(f).type), options: list(obj(f).options, 20).map((o) => str(typeof o === "object" ? obj(o).name : o)).filter(Boolean) }));
  if (!fields.length) return null;
  const rows: Row[] = list(data.rows, 60).map((row) => obj(obj(row).cells));
  const views: View[] = list(db.views, 20).map((v) => ({ type: str(obj(v).type), groupBy: str(obj(v).groupBy), dateField: str(obj(v).dateField), endDateField: str(obj(v).endDateField) }));
  const study = obj(obj(db.settings).study);
  const cell = (row: Row, side: unknown) => plain(row[str(obj(side).field)]);
  const card = views.some((v) => v.type === "study") && rows.find((row) => cell(row, study.front) && cell(row, study.back));
  if (card) return svg("#eceaff", drawCard(cell(card, study.front), cell(card, study.back), cell(card, study.hint), rows.map(() => "")));
  // What this database is most itself in: any of its views, not always the
  // same one, so that neighbouring cards differ.
  const pictures: string[] = [];
  const seen = new Set<string>();
  for (const view of views) {
    if (seen.has(view.type)) continue;
    const group = fields.find((f) => f.id === view.groupBy && f.options.length > 1);
    const dated = rows.filter((row) => dayOf(row[view.dateField]) !== null).length;
    const drawn =
      view.type === "board" && group ? drawBoard(fields, rows, group) : view.type === "calendar" && dated > 1 ? drawCalendar(rows, view) : view.type === "timeline" ? drawTimeline(rows, view) : view.type === "table" ? drawTable(fields, rows) : "";
    if (drawn) {
      seen.add(view.type);
      pictures.push(drawn);
    }
  }
  const body = pictures.length ? pictures[hash(title) % pictures.length] : drawTable(fields, rows);
  return svg(["#eceaff", "#e6f1fb", "#e9f5ee", "#fdf1de"][hash(title) % 4], sheet(emoji(data.icon), title) + body);
}

/* ---------- Documents ---------- */

type Block = { kind: "h" | "p" | "li" | "ol" | "task" | "note" | "cell"; level: number; text: string; checked?: boolean };
// What a template leaves to fill in ("…").
const blank = (s: string) => !s.replace(/[….\s·:-]/g, "");
const entity: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'" };
// The text blocks of a page's HTML, in order; read once from left to right.
function blocksOf(html: string): Block[] {
  const out: Block[] = [];
  const lists: string[] = [];
  let current = null as Block | null,
    note = 0,
    item = false,
    checked = false,
    row = 0;
  const open = (block: Block) => out.push((current = block));
  for (const [token] of html.slice(0, 60_000).matchAll(/<[^<>]*>|[^<]+/g)) {
    if (out.length > 40) break;
    if (token[0] !== "<") {
      const value = token.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, name: string) => entity[name]);
      if (current) current.text += value;
      continue;
    }
    const [, close, name] = /^<(\/?)([a-z0-9]+)/i.exec(token) ?? [];
    if (!name) continue;
    if (/^h[1-6]$/.test(name)) close ? (current = null) : open({ kind: "h", level: Number(name[1]), text: "" });
    else if (name === "ul" || name === "ol") close ? lists.pop() : lists.push(token.includes("taskList") ? "task" : name === "ol" ? "ol" : "li");
    else if (name === "aside") note += close ? -1 : 1;
    else if (name === "tr") row += close ? 0 : 1;
    else if (name === "li") {
      item = !close;
      checked = token.includes('data-checked="true"');
    } else if (name === "th" || name === "td") close ? (current = null) : open({ kind: "cell", level: row, text: "" });
    else if (name === "p" && !(current?.kind === "cell")) {
      if (close) current = null;
      else if (item && lists.length) {
        open({ kind: lists[lists.length - 1] as Block["kind"], level: lists.length, text: "", checked });
        item = false;
      } else open({ kind: note > 0 ? "note" : "p", level: 0, text: "" });
    }
  }
  return out;
}
function drawDocument(data: Obj, title: string) {
  const blocks = blocksOf(str(data.html));
  // Nothing that is text (a diagram, an embed): an empty page's lines.
  const diagram = !blocks.length && /drawio|diagram|mermaid/i.test(str(data.html).slice(0, 60_000));
  if (!blocks.length && !diagram) for (let i = 0; i < 9; i++) blocks.push({ kind: i % 4 ? "p" : "h", level: 2, text: "" });
  const x = 74,
    w = DRAWN.w - 2 * x;
  let out = rect(x - 32, 27, w + 64, 320, "#17172b", 12).replace("/>", ' opacity=".06"/>') + rect(x - 32, 24, w + 64, 320, PAPER, 12, LINE);
  const icon = emoji(data.icon);
  if (icon) out += text(x - 2, 62, icon, { size: 22 });
  const heading = wrap(title, 19, w - (icon ? 34 : 0), 1)[0] ?? "";
  out += text(x + (icon ? 34 : 0), 61, heading, { size: 19, weight: 700 });
  let y = 78,
    n = 0;
  // An empty line of the template, to be filled in: a soft bar.
  const bar = (bx: number, by: number, seed: number) => rect(bx, by - 7, (w - (bx - x)) * (0.45 + (seed % 4) / 9), 6, "#ecebf2", 3);
  for (let i = 0; i < blocks.length && y < 300; i++) {
    const b = blocks[i];
    n = b.kind === "ol" ? n + 1 : 0;
    if (b.kind === "h") {
      const size = b.level <= 2 ? 13.5 : 12;
      y += b.level <= 2 ? 25 : 22;
      out += b.text.trim() ? text(x, y, fit(b.text, size, w), { size, weight: 650 }) : rect(x, y - 9, w * 0.34, 9, "#dcdae6", 4);
    } else if (b.kind === "cell") {
      const table: Block[][] = [[b]];
      while (blocks[i + 1]?.kind === "cell") {
        const next = blocks[++i];
        if (next.level === table[table.length - 1][0].level) table[table.length - 1].push(next);
        else table.push([next]);
      }
      const across = Math.min(4, table[0].length),
        cw = w / across;
      y += 14;
      for (let m = 0; m < 3; m++)
        for (let k = 0; k < across; k++) {
          const value = table[m]?.[k]?.text ?? "";
          out += rect(x + k * cw, y + 24 * m, cw, 24, m ? PAPER : "#f8f7f3", 0, LINE);
          out += blank(value) ? rect(x + k * cw + 8, y + 24 * m + 9, cw * 0.45, 6, "#ecebf2", 3) : text(x + k * cw + 8, y + 24 * m + 16, fit(value, 10, cw - 14), { size: 10, weight: m ? 400 : 600, fill: m ? SOFT : INK });
        }
      y += 76;
    } else if (b.kind === "note") {
      const lines = wrap(b.text, 10.5, w - 34, 2);
      y += 10;
      out += rect(x, y, w, 14 + 15 * Math.max(1, lines.length), "#ecebff", 8) + rect(x, y + 6, 3, 2 + 15 * Math.max(1, lines.length), BLUE, 1.5);
      lines.forEach((l, k) => (out += text(x + 14, y + 18 + k * 15, l, { size: 10.5, fill: "#2f33b8" })));
      y += 14 + 15 * lines.length;
    } else {
      const inset = b.kind === "p" ? 0 : 18 + 14 * Math.max(0, Math.min(3, b.level) - 1);
      y += 18;
      if (b.kind === "task") out += rect(x + inset - 18, y - 10, 11, 11, b.checked ? BLUE : PAPER, 3, b.checked ? BLUE : FAINT);
      if (b.kind === "li") out += `<circle cx="${x + inset - 12}" cy="${r(y - 4)}" r="2" fill="${SOFT}"/>`;
      if (b.kind === "ol") out += text(x + inset - 18, y, `${n}.`, { size: 11, fill: SOFT });
      const lines = blank(b.text) ? [] : wrap(b.text, 11, w - inset, 2);
      if (!lines.length) out += bar(x + inset, y, i);
      lines.forEach((l, k) => (out += text(x + inset, y + k * 15, l, { size: 11, fill: "#3d3f58" })));
      y += 15 * Math.max(0, lines.length - 1);
    }
  }
  if (diagram)
    out +=
      `<path d="M240 122v22M240 180v14H140v18M240 194h100v18" fill="none" stroke="${FAINT}" stroke-width="1.5"/>` +
      ([[190, 88, 0], [190, 144, 5], [90, 212, 1], [290, 212, 2]] as const).map(([bx, by, tone]) => rect(bx, by, 100, 36, TONES[tone][0], 8, TONES[tone][1]) + rect(bx + 24, by + 15, 52, 6, TONES[tone][1], 3).replace("/>", ' opacity=".45"/>')).join("");
  return svg(["#f4f0e6", "#e9f0f7", "#f3ecf9", "#eaf3ec"][hash(title) % 4], out);
}

/* ---------- Whiteboards ---------- */

function drawWhiteboard(data: Obj) {
  type Item = Obj & { x: number; y: number; w: number; h: number };
  const items = list(data.items, 160).map(obj);
  const placed = items.filter((i) => i.type !== "connector" && num(i.w) > 0 && num(i.h) > 0).map((i) => ({ ...i, x: num(i.x), y: num(i.y), w: num(i.w), h: num(i.h) }) as Item);
  if (!placed.length) return null;
  const x0 = Math.min(...placed.map((i) => i.x)),
    y0 = Math.min(...placed.map((i) => i.y));
  const bw = Math.max(...placed.map((i) => i.x + i.w)) - x0,
    bh = Math.max(...placed.map((i) => i.y + i.h)) - y0;
  const s = Math.min((DRAWN.w - 36) / bw, (DRAWN.h - 36) / bh, 1.2);
  const px = (v: number) => (DRAWN.w - bw * s) / 2 + (v - x0) * s,
    py = (v: number) => (DRAWN.h - bh * s) / 2 + (v - y0) * s;
  let out = dotted(15, "#dcd9cf");
  const centre = new Map(placed.map((i) => [str(i.id), i]));
  const written = (i: Item, size: number, fill: string, middle: boolean) => {
    // Never smaller than can be read; text that finds no room is a bar.
    const fs = Math.max(6.5, Math.min(size * s, 18));
    const room = Math.floor((i.h * s - 4) / (fs * 1.25));
    const lines = room < 1 ? [] : str(i.text).slice(0, 400).split("\n").flatMap((l) => wrap(l, fs, i.w * s - 8, room)).slice(0, Math.min(room, 6));
    const top = middle ? py(i.y) + (i.h * s - lines.length * fs * 1.25) / 2 : py(i.y) + 3;
    return lines.map((l, k) => text(middle ? px(i.x) + (i.w * s) / 2 : px(i.x) + 5, top + fs * (1 + k * 1.25), l, { size: fs, fill, weight: i.bold ? 700 : 500, anchor: middle ? "middle" : "start" })).join("");
  };
  const at = (end: unknown) => {
    const e = obj(end);
    const target = centre.get(str(e.item ?? e.id ?? end));
    return target ? { x: px(target.x + target.w / 2), y: py(target.y + target.h / 2) } : typeof e.x === "number" && typeof e.y === "number" ? { x: px(num(e.x)), y: py(num(e.y)) } : null;
  };
  for (const i of placed.filter((p) => p.type === "frame")) out += rect(px(i.x), py(i.y), i.w * s, i.h * s, color(i.fill, PAPER), 5, "#d9d6e4");
  const frameTitles = placed
    .filter((p) => p.type === "frame")
    .map((i) => text(px(i.x) + 6, py(i.y) + Math.max(9, 13 * s) + 2, fit(str(i.text), Math.max(7.5, Math.min(12, 20 * s)), i.w * s - 10), { size: Math.max(7.5, Math.min(12, 20 * s)), weight: 650, fill: SOFT }))
    .join("");
  for (const i of items.filter((c) => c.type === "connector")) {
    const a = at(i.from ?? i.start),
      b = at(i.to ?? i.end);
    if (a && b) out += line(a.x, a.y, b.x, b.y, "#8a8ca6", 1.4);
  }
  for (const i of placed) {
    const x = px(i.x),
      y = py(i.y),
      w = i.w * s,
      h = i.h * s;
    const fill = color(i.fill, i.type === "sticky" ? "#fff6b6" : PAPER);
    if (i.type === "sticky") out += rect(x, y + 1.5, w, h, "#17172b", 3).replace("/>", ' opacity=".1"/>') + rect(x, y, w, h, fill, 3) + written(i, num(i.fontSize, 16), INK, true);
    else if (i.type === "shape") {
      const stroke = color(i.stroke, "#8a8ca6");
      const at = `fill="${fill}" stroke="${stroke}"`;
      out +=
        i.shape === "ellipse" ? `<ellipse cx="${r(x + w / 2)}" cy="${r(y + h / 2)}" rx="${r(w / 2)}" ry="${r(h / 2)}" ${at}/>` : i.shape === "diamond" ? `<path d="M${r(x + w / 2)} ${r(y)}L${r(x + w)} ${r(y + h / 2)}L${r(x + w / 2)} ${r(y + h)}L${r(x)} ${r(y + h / 2)}Z" ${at}/>` : rect(x, y, w, h, fill, i.shape === "rounded" ? 7 : 2, stroke);
      out += written(i, num(i.fontSize, 16), color(i.color, INK), true);
    } else if (i.type === "text") out += written(i, num(i.fontSize, 18), color(i.color, INK), i.align === "center");
    else if (i.type === "emoji") out += text(x + w / 2, y + h * 0.82, str(i.text ?? i.emoji).slice(0, 16), { size: Math.min(w, h) * 0.8, anchor: "middle" });
    else if (i.type === "table") {
      const cells = list(i.cells, 12).map((c) => list(c, 8).map(str));
      const cw = w / Math.max(1, cells[0]?.length ?? 1),
        ch = h / Math.max(1, cells.length);
      cells.forEach((row, a) => row.forEach((value, b) => (out += rect(x + b * cw, y + a * ch, cw, ch, a === 0 && i.header ? "#ecebff" : PAPER, 0, "#d9d6e4") + (ch > 8 ? text(x + b * cw + 4, y + a * ch + ch / 2 + 3, fit(value, 7.5, cw - 6), { size: 7.5, weight: a === 0 ? 650 : 400 }) : ""))));
    }
  }
  return svg("#faf9f5", out + frameTitles);
}

/* ---------- Workflows, link rules, looks ---------- */

const GROUP_TONE: Record<string, number> = { trigger: 1, logic: 2, notify: 0, ai: 5, web: 4, record: 6, document: 6, flow: 2 };
function drawWorkflow(data: Obj, meta: Obj) {
  const graph = obj(data.graph ?? data);
  const names = obj(meta.nodes);
  const nodes = list(graph.nodes, 60).map(obj);
  if (!nodes.length) return null;
  const edges = list(graph.edges, 120).map(obj);
  // By steps from the start, as the graph runs; its own positions are often far apart.
  const depth = new Map<string, number>();
  for (const n of nodes) if (!edges.some((e) => str(obj(e.to).node) === str(n.id))) depth.set(str(n.id), 0);
  for (let pass = 0; pass < nodes.length; pass++) {
    let changed = false;
    for (const e of edges) {
      const from = depth.get(str(obj(e.from).node)),
        to = str(obj(e.to).node);
      if (from !== undefined && !depth.has(to)) {
        depth.set(to, from + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const levels: Obj[][] = [];
  for (const n of nodes) (levels[Math.min(3, depth.get(str(n.id)) ?? 0)] ??= []).push(n);
  const card = (n: Obj, x: number, y: number, w: number) => {
    const type = str(n.type),
      info = obj(names[type]),
      group = str(info.group) || type.split(".")[0],
      tone = TONES[GROUP_TONE[group] ?? hash(group) % 6],
      icon = str(info.icon),
      name = str(obj(info.name).de) || str(obj(info.name).en);
    let out = rect(x, y - 27, w, 58, "#17172b", 12).replace("/>", ' opacity=".07"/>') + rect(x, y - 29, w, 58, PAPER, 12, LINE) + rect(x + 9, y - 13, 26, 26, tone[0], 8);
    if (/^[MmLlHhVvCcSsQqTtAaZz0-9 ,.\-]{1,4000}$/.test(icon)) out += `<path transform="translate(${r(x + 14)} ${r(y - 8)}) scale(.0625)" d="${icon}" fill="${tone[1]}"/>`;
    const label = str(n.label) || name || type;
    // The step's kind below its own name, where there is room.
    if (w > 180 && name && name !== label) return out + text(x + 44, y - 2, fit(label, 11.5, w - 54), { size: 11.5, weight: 650 }) + text(x + 44, y + 14, fit(name, 10, w - 54), { size: 10, fill: SOFT });
    const lines = wrap(label, w > 180 ? 11.5 : 10.5, w - 50, 2);
    return out + lines.map((l, m) => text(x + 42, y + 4 + (m - (lines.length - 1) / 2) * 14, l, { size: w > 180 ? 11.5 : 10.5, weight: 600 })).join("");
  };
  const dots = dotted(18, "#cbdccf");
  const single = [...depth.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => nodes.find((n) => str(n.id) === id)!);
  if (new Set(depth.values()).size === nodes.length) {
    const steps = single.slice(0, 3),
      w = 214,
      dx = steps.length > 2 ? 100 : 120,
      dy = 84,
      x0 = (DRAWN.w - w - dx * (steps.length - 1)) / 2,
      y0 = 150 - (dy * (steps.length - 1)) / 2;
    const cards = steps.map((n, i) => card(n, x0 + i * dx, y0 + i * dy, w)).join("");
    const wires = steps
      .slice(1)
      .map((_, i) => `<path d="M${x0 + i * dx + 50} ${y0 + i * dy + 29}V${y0 + (i + 1) * dy - 12}a12 12 0 0 0 12 12H${x0 + (i + 1) * dx}" fill="none" stroke="${BLUE}" stroke-width="2"/>`)
      .join("");
    return svg("#ebf5ee", dots + wires + cards);
  }
  const columns = levels.filter(Boolean).slice(0, 3);
  const w = columns.length > 2 ? 132 : 172,
    gap = columns.length > 2 ? 18 : 36,
    left = (DRAWN.w - columns.length * w - (columns.length - 1) * gap) / 2;
  const place = new Map<string, { x: number; y: number }>();
  let cards = "",
    wires = "";
  columns.forEach((column, i) => {
    const shown = column.slice(0, 3);
    shown.forEach((n, k) => {
      const x = left + i * (w + gap),
        y = 150 + (k - (shown.length - 1) / 2) * 78;
      place.set(str(n.id), { x, y });
      cards += card(n, x, y, w);
    });
  });
  for (const e of edges) {
    const a = place.get(str(obj(e.from).node)),
      b = place.get(str(obj(e.to).node));
    if (a && b && b.x > a.x) wires += `<path d="M${r(a.x + w)} ${r(a.y)}C${r(a.x + w + gap / 2)} ${r(a.y)} ${r(b.x - gap / 2)} ${r(b.y)} ${r(b.x)} ${r(b.y)}" fill="none" stroke="${BLUE}" stroke-width="2"/>`;
  }
  return svg("#ebf5ee", dots + wires + cards);
}
// An example a rule's pattern matches, made from the pattern's plain parts.
function sampleOf(pattern: string) {
  const s = pattern
    .slice(0, 300)
    .replace(/\\b|\^|\$|\(\?[:=!<][^)]*\)\??/g, "")
    .replace(/\((?:\?<\w+>)?([^()]*)\)/g, "$1")
    .replace(/\\d(?:\{(\d+)[\d,]*\}|[+*])?/g, (_, n?: string) => (n && n !== "1" ? "123456789".slice(0, Number(n)) : "123"))
    .replace(/\[A-Z\]\[A-Z0-9_?\]*(?:\{[\d,]+\}|[+*])?/g, "PROJ")
    // One of a few letters ("[Tt]icket") is the first; a longer class a short word.
    .replace(/\[([A-Za-z])[A-Za-z]\](?![{+*])/g, "$1")
    .replace(/\[\^?[\/\w-]*[A-Za-z]-[A-Za-z][^\]]*\](?:\{[\d,]+\}\??|[+*])/g, "4F2")
    .replace(/\[[^\]]*\](?:\{[\d,]+\}\??|[+*?])?/g, "")
    .replace(/\\s[+*]?/g, " ")
    .replace(/\\(.)/g, "$1")
    .replace(/[?*+]/g, "")
    .split("|")[0]
    .trim()
    .replace(/^\/(?=[#!])/, "");
  return /[\w§#]/.test(s) && !/[{}()[\]\\]/.test(s) ? s : "";
}
function drawLinkRules(data: Obj) {
  const rules = list(data.rules, 40).map(obj);
  if (!rules.length) return null;
  const rows = rules.slice(0, 4);
  let out = "";
  // Up to four lines: what the rules do not fill is soft.
  const at = (i: number) => 150 + (i - 1.5) * 62;
  for (let i = rows.length; i < 4; i++) out += rect(36, at(i) - 22, 408, 44, "#faf7fe", 12, LINE) + rect(52, at(i) - 3, 70 + ((i * 23) % 40), 6, "#e6e0f0", 3) + rect(242, at(i) - 3, 90 + ((i * 31) % 50), 6, "#e6e0f0", 3);
  rows.forEach((rule, i) => {
    const y = at(i),
      sample = sampleOf(str(rule.pattern)) || str(rule.name),
      host = /^https?:\/\/([a-z0-9.-]{1,80})/i.exec(str(rule.template))?.[1] ?? "";
    const label = fit(sample, 13, 130),
      tone = TONES[i % 6];
    out += rect(36, y - 22, 408, 44, PAPER, 12, LINE) + text(52, y + 5, label, { size: 13, weight: 600 }) + `<path d="M200 ${y}h26m-6 -5l6 5l-6 5" fill="none" stroke="${FAINT}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` + rect(242, y - 12, Math.min(190, widthOf(fit(host || str(rule.name), 11, 168), 11) + 20), 24, tone[0], 8) + text(252, y + 4, fit(host || str(rule.name), 11, 168), { size: 11, fill: tone[1], weight: 600 });
  });
  return svg("#f2ecfb", out);
}
const GROUND: Record<string, [string, string]> = { neutral: ["#f7f7f8", "#ececef"], warm: ["#faf7f0", "#f0ebdf"], cool: ["#f4f7fb", "#e6ecf4"] };
const familyName = (v: unknown, fallback: string) => (/^[a-z0-9-]{1,60}$/.test(str(v)) ? str(v).replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : fallback);
function drawLook(data: Obj, title: string) {
  const theme = obj(data.theme),
    fonts = obj(theme.fonts),
    accent = color(theme.accent, BLUE);
  const [ground, side] = GROUND[str(theme.background)] ?? GROUND.warm;
  const serif = /lora|serif|garamond|merriweather|playfair|literata|fraunces|newsreader|source-serif/.test(str(fonts.display)) ? "Georgia, serif" : undefined;
  const mix = (amount: number) => `<rect x="0" y="0" width="${DRAWN.w}" height="${DRAWN.h}" fill="${accent}" opacity="${amount}"/>`;
  let out = mix(0.14) + rect(34, 32, 412, 300, ground, 14, "#dcdae4") + `<path d="M34 46a14 14 0 0 1 14-14h90v268h-104z" fill="${side}"/>`;
  out += rect(48, 48, 18, 18, accent, 5) + rect(72, 54, 46, 6, "#c9c7d2", 3);
  [0, 1, 2, 3, 4].forEach((i) => (out += i === 1 ? rect(44, 80 + i * 24, 86, 20, accent, 6).replace("/>", ' opacity=".16"/>') + rect(54, 87 + i * 24, 50, 6, accent, 3) : rect(54, 87 + i * 24, 40 + ((i * 17) % 25), 6, "#c9c7d2", 3)));
  out += text(160, 78, fit(title, 21, 270), { size: 21, weight: 700, family: serif });
  out += text(160, 100, fit([familyName(fonts.display, ""), familyName(fonts.ui, "")].filter(Boolean).filter((f, i, all) => all.indexOf(f) === i).join(" · "), 11, 270), { size: 11, fill: SOFT });
  out += text(160, 158, "Aa", { size: 46, weight: 700, family: serif, fill: accent });
  [1, 0.7, 0.45, 0.22].forEach((o, i) => (out += `<circle cx="${262 + i * 34}" cy="142" r="14" fill="${accent}" opacity="${o}"/>`));
  out += rect(160, 184, 250, 6, "#d5d3dd", 3) + rect(160, 200, 210, 6, "#d5d3dd", 3) + rect(160, 224, 92, 28, accent, 8) + rect(176, 235, 60, 6, "#ffffff", 3) + rect(262, 224, 76, 28, PAPER, 8, "#d5d3dd") + rect(278, 235, 44, 6, "#b9b7c4", 3);
  return svg("#ffffff", out);
}

// `payload`: the parsed content (for documents and databases the inner
// template's payload), `meta`: payload/workflow-meta.json.
export function drawPreview(kind: string, title: string, payload: unknown, meta?: unknown): string | null {
  const data = obj(payload);
  try {
    if (kind === "database") return drawDatabase(data, title);
    if (kind === "document") return drawDocument(data, title);
    if (kind === "whiteboard") return drawWhiteboard(data);
    if (kind === "workflow") return drawWorkflow(data, obj(meta));
    if (kind === "link-rules") return drawLinkRules(data);
    if (kind === "appearance") return drawLook(data, title);
  } catch {
    // A payload shaped like nothing expected.
  }
  return null;
}
export const blankPreview = () => svg("#f4f0e6", sheet("", "") + [0, 1, 2, 3, 4, 5, 6].map((i) => rect(X + 16, TOP + 30 + i * 32, (W - 32) * (i % 3 ? 0.5 + (i % 4) / 9 : 0.3), 8, i % 3 ? "#ecebf2" : "#dcdae6", 4)).join(""));
