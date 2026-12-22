// The theme file "flowplan.theme" (version 1): the payload of the package
// kind "theme" (payload/theme.json). A theme sets the design tokens of
// Flowplan's interface – colours for light and dark, three typefaces, the
// type scale, density, corners, spacing – and a fixed list of layout
// switches. Nothing else: no CSS, no markup, no code.
//
// KEEP IN SYNC with the Flowplan server: this is a port of the validation
// in flowplan's lib/ui-theme.ts (validateTheme, contrastProblems, the
// schemas), its colour maths in lib/workspace-theme.ts (parseHex,
// oklchToHex, luminance, contrast) and the font list in lib/theme-fonts.ts
// (BUNDLED_FONTS) – docs/specs/themes.md, "Marketplace hand-over". The
// marketplace must refuse exactly what Flowplan's import (readPackage →
// validateTheme) would refuse, so a published theme always installs. The
// code is copied, not imported: the repositories share no packages.
//
// Pure and client-safe: no Node APIs.
import { z } from "zod";

export const THEME_FORMAT = "flowplan.theme";
export const THEME_VERSION = 1;
export const THEME_PAYLOAD = "payload/theme.json";
export const THEME_LIMITS = { bytes: 16 * 1024, name: 60, description: 300, author: 80 } as const;
// The first Flowplan that installs themes (flowplan lib/marketplace-config.ts THEME_SINCE).
export const THEME_SINCE = "0.16.0";

// ---- Colour maths (flowplan lib/workspace-theme.ts) ----

type Rgb = [number, number, number];
type Oklch = { l: number; c: number; h: number };
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
function parseHex(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`not a colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
const channel = (v: number) =>
  Math.round(Math.min(1, Math.max(0, v)) * 255)
    .toString(16)
    .padStart(2, "0");
const toHex = ([r, g, b]: Rgb) => `#${channel(r)}${channel(g)}${channel(b)}`;
function oklchToLinear({ l: L, c, h }: Oklch): Rgb {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const inGamut = (rgb: Rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
// Into sRGB at the same lightness and hue: as much chroma as fits.
function oklchToHex(color: Oklch) {
  const l = Math.min(1, Math.max(0, color.l));
  let target = { ...color, l };
  if (!inGamut(oklchToLinear(target))) {
    let lo = 0,
      hi = color.c;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLinear({ ...target, c: mid }))) lo = mid;
      else hi = mid;
    }
    target = { ...target, c: lo };
  }
  return toHex(oklchToLinear(target).map(fromLinear) as Rgb);
}
// WCAG 2 relative luminance and contrast ratio.
function luminance(hex: string) {
  const [r, g, b] = parseHex(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const MIN_CONTRAST = 4.5;

// ---- Colours ----

// "#rrggbb" or "oklch(L C H)" (L 0–1 or 0–100 %, C 0–0.5, H 0–360, an
// optional "deg"); anything else is refused. Normalised to "#rrggbb".
const OKLCH = /^oklch\(\s*([0-9]*\.?[0-9]+)(%?)\s+([0-9]*\.?[0-9]+)\s+([0-9]*\.?[0-9]+)(?:deg)?\s*\)$/i;
export function parseColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const m = OKLCH.exec(v);
  if (!m) return null;
  const l = Number(m[1]) / (m[2] ? 100 : 1);
  const c = Number(m[3]);
  const h = Number(m[4]);
  if (!(l >= 0 && l <= 1 && c >= 0 && c <= 0.5 && h >= 0 && h <= 360)) return null;
  return oklchToHex({ l, c, h: h % 360 });
}
const color = z
  .string()
  .max(40)
  .transform((v, ctx) => {
    const hex = parseColor(v);
    if (!hex) {
      ctx.addIssue({ code: "custom", message: "colour" });
      return z.NEVER;
    }
    return hex;
  });

export const COLOR_ROLES = ["bg", "surface", "sidebar", "hover", "border", "text", "secondary", "muted", "accent"] as const;
const modeColors = z
  .object({ bg: color, surface: color, sidebar: color, hover: color.optional(), border: color, text: color, secondary: color, muted: color, accent: color })
  .strict();

// ---- Typefaces (flowplan lib/theme-fonts.ts BUNDLED_FONTS) ----

export const FONT_SLOTS = ["ui", "display", "mono"] as const;
export const BUNDLED_FONT_IDS = [
  "instrument-sans",
  "instrument-serif",
  "jetbrains-mono",
  "system",
  "inter",
  "atkinson-hyperlegible-next",
  "ibm-plex-sans",
  "source-sans-3",
  "nunito-sans",
  "work-sans",
  "lexend",
  "source-serif-4",
  "lora",
  "literata",
  "merriweather",
  "eb-garamond",
  "ibm-plex-mono",
  "fira-code",
  "source-code-pro",
] as const;
const CUSTOM_PREFIX = "custom:";
// Flowplan's schema also takes a workspace's uploaded face ("custom:<id>");
// a theme that leaves an instance never names one (checked after parsing,
// as Flowplan does without `customFonts`).
const fontRef = z
  .string()
  .max(60)
  .refine((v) => (BUNDLED_FONT_IDS as readonly string[]).includes(v) || new RegExp(`^${CUSTOM_PREFIX}[0-9a-f-]{36}$`, "i").test(v), "font");

// ---- Numbers ----

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const num = (min: number, max: number) => z.number().min(min).max(max);

export const tokensSchema = z
  .object({
    colors: z.object({ light: modeColors, dark: modeColors }).strict(),
    fonts: z.object({ ui: fontRef.optional(), display: fontRef.optional(), mono: fontRef.optional() }).strict().optional(),
    type: z
      .object({
        base: int(13, 18).optional(),
        sidebar: int(12, 16).optional(),
        section: int(13, 24).optional(),
        doc: int(14, 19).optional(),
        docLeading: num(1.3, 2).optional(),
        title: int(26, 48).optional(),
        titleWeight: int(500, 800)
          .refine((v) => v % 50 === 0, "weight")
          .optional(),
        titleTracking: num(-0.05, 0.02).optional(),
      })
      .strict()
      .optional(),
    density: z.object({ sidebarRow: int(26, 36).optional(), control: int(28, 40).optional() }).strict().optional(),
    radius: z.object({ panel: int(0, 20).optional(), control: int(0, 12).optional() }).strict().optional(),
    spacing: num(0.75, 1.25).optional(),
  })
  .strict();
export type ThemeTokens = z.infer<typeof tokensSchema>;

// ---- Layout switches ----

export const switchesSchema = z
  .object({
    sidebarLayout: z.enum(["classic", "notion"]).optional(),
    sidebarFooter: z.boolean().optional(),
    quietActiveRow: z.boolean().optional(),
    formattingToolbar: z.enum(["always", "on-demand"]).optional(),
    propertyRow: z.enum(["always", "hover"]).optional(),
    viewTools: z.enum(["row", "icons"]).optional(),
    topbar: z.enum(["classic", "quiet"]).optional(),
    emptyPageStarters: z.boolean().optional(),
  })
  .strict();
// Flowplan's own layout; a switch set to anything else changes something.
export const SWITCH_DEFAULTS: Record<string, string | boolean> = {
  sidebarLayout: "classic",
  sidebarFooter: false,
  quietActiveRow: false,
  formattingToolbar: "always",
  propertyRow: "always",
  viewTools: "row",
  topbar: "classic",
  emptyPageStarters: false,
};

// ---- The file ----

const localized = (max: number, required: boolean) =>
  z
    .object({ de: z.string().trim().max(max).optional(), en: required ? z.string().trim().min(1).max(max) : z.string().trim().max(max).optional() })
    .strict();
export const themeFileSchema = z
  .object({
    format: z.literal(THEME_FORMAT),
    version: z.literal(THEME_VERSION),
    name: localized(THEME_LIMITS.name, true),
    description: localized(THEME_LIMITS.description, false).optional(),
    author: z.object({ name: z.string().trim().max(THEME_LIMITS.author) }).strict().optional(),
    tokens: tokensSchema,
    switches: switchesSchema.default({}),
  })
  .strict();
export type ThemeFile = z.infer<typeof themeFileSchema>;

// The keys the file may have, as a tree (for the security scan, which reads
// the file leniently and reports every unknown key). `true` is a leaf.
type KeyTree = { [key: string]: KeyTree | true };
const leaves = (keys: readonly string[]): KeyTree => Object.fromEntries(keys.map((k) => [k, true]));
const modeKeys = leaves(COLOR_ROLES);
export const THEME_KEYS: KeyTree = {
  format: true,
  version: true,
  name: leaves(["de", "en"]),
  description: leaves(["de", "en"]),
  author: leaves(["name"]),
  tokens: {
    colors: { light: modeKeys, dark: modeKeys },
    fonts: leaves(FONT_SLOTS),
    type: leaves(["base", "sidebar", "section", "doc", "docLeading", "title", "titleWeight", "titleTracking"]),
    density: leaves(["sidebarRow", "control"]),
    radius: leaves(["panel", "control"]),
    spacing: true,
  },
  switches: leaves(Object.keys(SWITCH_DEFAULTS)),
};

// ---- Readability ----

export type ContrastProblem = { mode: "light" | "dark"; role: "text" | "secondary" | "muted"; on: "bg" | "surface" | "sidebar" | "hover"; ratio: number; reversed?: true };
// Text, secondary and muted text must reach 4.5:1 on the page, the raised
// surfaces and the sidebar in both modes; the accent is fitted by Flowplan,
// never refused. Text and secondary text also on the hover colour, where
// the theme sets one; light is dark text on light surfaces, dark the other
// way round (else `reversed`).
export function contrastProblems(tokens: Pick<ThemeTokens, "colors">): ContrastProblem[] {
  const problems: ContrastProblem[] = [];
  for (const mode of ["light", "dark"] as const) {
    const c = tokens.colors[mode];
    for (const role of ["text", "secondary", "muted"] as const)
      for (const on of ["bg", "surface", "sidebar", "hover"] as const) {
        const ground = c[on];
        if (!ground || (on === "hover" && role === "muted")) continue;
        const ratio = Math.round(contrast(c[role], ground) * 100) / 100;
        if (contrast(c[role], ground) < MIN_CONTRAST - 1e-6) problems.push({ mode, role, on, ratio });
        else if (luminance(c[role]) > luminance(ground) !== (mode === "dark")) problems.push({ mode, role, on, ratio, reversed: true });
      }
  }
  return problems;
}

export type ThemeErrorCode = "too-large" | "encoding" | "json" | "format" | "invalid" | "custom-font" | "contrast";
export class ThemeError extends Error {
  constructor(
    message: string,
    readonly code: ThemeErrorCode,
    readonly problems: ContrastProblem[] = [],
    // Where an invalid theme first went wrong ("tokens.colors.light.bg").
    readonly where = "",
  ) {
    super(message);
  }
}

// payload/theme.json as Flowplan's import reads it: at most 16 KB of UTF-8
// JSON, only known keys, colours as hex or oklch, bundled fonts only (no
// uploaded faces), numbers in their ranges, readable text.
export function validateTheme(input: Uint8Array | string): ThemeFile {
  let text: string;
  if (typeof input === "string") text = input;
  else {
    if (input.byteLength > THEME_LIMITS.bytes) throw new ThemeError("larger than 16 KB", "too-large");
    try {
      // ignoreBOM keeps a byte order mark, so JSON.parse refuses it as
      // Flowplan's Buffer#toString("utf8") + JSON.parse does.
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(input);
    } catch {
      throw new ThemeError("not UTF-8", "encoding");
    }
  }
  if (new TextEncoder().encode(text).length > THEME_LIMITS.bytes) throw new ThemeError("larger than 16 KB", "too-large");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ThemeError("not JSON", "json");
  }
  if (!data || typeof data !== "object" || (data as { format?: unknown }).format !== THEME_FORMAT) throw new ThemeError("not flowplan.theme", "format");
  const parsed = themeFileSchema.safeParse(data);
  if (!parsed.success) throw new ThemeError("invalid", "invalid", [], parsed.error.issues[0]?.path.join(".") || "");
  const theme = parsed.data;
  const custom = FONT_SLOTS.find((slot) => theme.tokens.fonts?.[slot]?.startsWith(CUSTOM_PREFIX));
  if (custom) throw new ThemeError("uploaded typeface", "custom-font", [], `tokens.fonts.${custom}`);
  const problems = contrastProblems(theme.tokens);
  if (problems.length) throw new ThemeError("unreadable", "contrast", problems);
  return theme;
}

// The switches that change Flowplan's layout (for the review).
export const changedSwitches = (theme: ThemeFile) =>
  Object.entries(theme.switches ?? {})
    .filter(([k, v]) => v !== undefined && v !== SWITCH_DEFAULTS[k])
    .map(([k]) => k);
