// The ZIP of a Flowlet (payload/flowlet.zip of a package of kind "flowlet"):
// read like Flowplan reads it (its lib/flowlet-bundle.ts), so what passes
// here installs there and has the same hash there. The hash is what the
// marketplace signs (lib/flowlet-sign.ts) – change both sides together.
import { createHash } from "node:crypto";
import { ZipError, readZip } from "./zip";
import { BUNDLE_PATH, flowletManifestSchema, isNetworkGrant, networkOrigin, type FlowletManifest } from "./flowlet-manifest";

export const FLOWLET_PAYLOAD = "payload/flowlet.zip";
export const FLOWLET_MANIFEST = "flowplan-plugin.json";
export const BUNDLE_LIMITS = {
  zipBytes: 5 * 1024 * 1024,
  files: 200,
  fileBytes: 2 * 1024 * 1024,
  unpackedBytes: 10 * 1024 * 1024,
  manifestBytes: 64 * 1024,
} as const;
export const BUNDLE_TYPES = new Set("html htm js mjs css json map txt md svg png jpg jpeg gif webp avif ico woff woff2 wasm".split(" "));
const extension = (path: string) => (/\.([a-z0-9]+)$/i.exec(path)?.[1] || "").toLowerCase();

export type Bundle = { manifest: FlowletManifest; files: Map<string, Buffer>; hash: string; size: number };
// What the template page, the submit form and the review show of it.
export type FlowletAnalysis = {
  name: string;
  version: string;
  hash: string;
  size: number;
  files: { path: string; size: number; sha256: string }[];
  grants: string[];
  // The origins of the network grants ("https://api.example.org").
  network: string[];
  blocks: { type: string; label: string }[];
  dataSources: { name: string; properties: string[] }[];
  actions: { name: string; op: "create" | "update" }[];
  events: string[];
};

export class BundleError extends Error {
  constructor(public code: string, public de: string, public en: string) {
    super(en);
  }
}
const fail = (code: string, de: string, en: string): never => {
  throw new BundleError(code, de, en);
};

// SHA-256 over the files in path order (path, length and bytes each).
export function bundleHash(files: Map<string, Buffer>) {
  const hash = createHash("sha256");
  for (const path of [...files.keys()].sort()) {
    const bytes = files.get(path)!;
    hash.update(`${path}\u0000${bytes.length}\u0000`);
    hash.update(bytes);
  }
  return hash.digest("hex");
}

export async function readBundle(zip: Buffer): Promise<Bundle> {
  if (zip.length > BUNDLE_LIMITS.zipBytes) fail("flowlet-too-large", "Das Flowlet ist größer als 5 MB.", "The Flowlet is larger than 5 MB.");
  const raw = await readZip(zip, { maxEntries: BUNDLE_LIMITS.files, maxEntryBytes: BUNDLE_LIMITS.fileBytes, maxTotalBytes: BUNDLE_LIMITS.unpackedBytes, maxRatio: 100 });
  // One folder around everything (as "Compress" makes it): taken away.
  const names = [...raw.keys()];
  const top = names.length && names.every((n) => n.includes("/")) ? `${names[0].split("/")[0]}/` : "";
  const prefix = top && names.every((n) => n.startsWith(top)) && !raw.has(FLOWLET_MANIFEST) ? top : "";
  const files = new Map<string, Buffer>();
  let size = 0;
  for (const [name, bytes] of raw) {
    const path = name.slice(prefix.length);
    if (!BUNDLE_PATH.test(path)) fail("flowlet-path", `Unzulässiger Dateiname im Flowlet: ${name.slice(0, 120)}`, `File name not allowed in a Flowlet: ${name.slice(0, 120)}`);
    if (!BUNDLE_TYPES.has(extension(path))) fail("flowlet-file-type", `Dieser Dateityp ist in Flowlets nicht erlaubt: ${path.slice(0, 120)}`, `This file type is not allowed in Flowlets: ${path.slice(0, 120)}`);
    size += bytes.length;
    files.set(path, bytes);
  }
  const manifestBytes = files.get(FLOWLET_MANIFEST) ?? fail("flowlet-manifest-missing", "Im Flowlet fehlt flowplan-plugin.json.", "The Flowlet has no flowplan-plugin.json.");
  if (manifestBytes.length > BUNDLE_LIMITS.manifestBytes) fail("flowlet-manifest", "Das Manifest des Flowlets ist größer als 64 KB.", "The Flowlet's manifest is larger than 64 KB.");
  let json: unknown;
  try {
    json = JSON.parse(manifestBytes.toString("utf8"));
  } catch {
    fail("flowlet-manifest", "Das Manifest des Flowlets ist kein gültiges JSON.", "The Flowlet's manifest is not valid JSON.");
  }
  const parsed = flowletManifestSchema.safeParse(json);
  if (!parsed.success) {
    const at = parsed.error.issues[0]?.path.join(".") || "manifest";
    return fail("flowlet-manifest", `Das Manifest des Flowlets ist ungültig: ${at}`, `The Flowlet's manifest is invalid: ${at}`);
  }
  const manifest = parsed.data;
  for (const entry of [manifest.entry, ...manifest.blocks.flatMap((b) => (b.entry ? [b.entry] : []))])
    if (!files.has(entry) || !/\.html?$/i.test(entry)) fail("flowlet-entry", `Die Einstiegsseite fehlt im Flowlet: ${entry}`, `The Flowlet's entry page is missing: ${entry}`);
  return { manifest, files, hash: bundleHash(files), size };
}

export function analyzeBundle({ manifest, files, hash, size }: Bundle): FlowletAnalysis {
  return {
    name: manifest.name,
    version: manifest.version,
    hash,
    size,
    files: [...files].map(([path, bytes]) => ({ path, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") })).sort((a, b) => (a.path < b.path ? -1 : 1)),
    grants: manifest.grants.filter((g) => !isNetworkGrant(g)),
    network: manifest.grants.filter(isNetworkGrant).map(networkOrigin),
    blocks: manifest.blocks.map((b) => ({ type: b.type, label: b.label })),
    dataSources: Object.values(manifest.dataSources).map((d) => ({ name: d.name, properties: Object.values(d.properties).map((p) => p.name) })),
    actions: Object.values(manifest.actions).map((a) => ({ name: a.name, op: a.op })),
    events: Object.values(manifest.events).map((e) => e.name),
  };
}

// Findings of the upload check for a payload (lib/package.ts checkPayload).
export async function checkFlowlet(payload: Buffer): Promise<{ analysis: FlowletAnalysis } | { error: { code: string; de: string; en: string } }> {
  try {
    return { analysis: analyzeBundle(await readBundle(payload)) };
  } catch (error) {
    if (error instanceof BundleError) return { error: { code: error.code, de: error.de, en: error.en } };
    if (error instanceof ZipError) return { error: { code: "flowlet-zip", de: `Das Flowlet ist keine zulässige ZIP-Datei (${error.message}).`, en: `The Flowlet is not an acceptable ZIP file (${error.message}).` } };
    throw error;
  }
}

// What changed against the published version, for the review.
export function flowletDiff(before: FlowletAnalysis | undefined, after: FlowletAnalysis | undefined) {
  const added = (from: string[] = [], to: string[] = []) => to.filter((x) => !from.includes(x));
  const old = new Map(before?.files.map((f) => [f.path, f.sha256]));
  const current = new Map(after?.files.map((f) => [f.path, f.sha256]));
  return {
    grantsAdded: added(before?.grants, after?.grants),
    grantsRemoved: added(after?.grants, before?.grants),
    networkAdded: added(before?.network, after?.network),
    networkRemoved: added(after?.network, before?.network),
    filesAdded: [...current.keys()].filter((p) => !old.has(p)),
    filesRemoved: [...old.keys()].filter((p) => !current.has(p)),
    filesChanged: [...current].filter(([p, sha]) => old.has(p) && old.get(p) !== sha).map(([p]) => p),
  };
}
