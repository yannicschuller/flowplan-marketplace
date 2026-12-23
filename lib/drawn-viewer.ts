// The drawn picture (lib/drawn-preview.ts) of a stored version without a
// picture of its own, kept for a while per version and package hash.
import { readZip, DEFAULT_ZIP_LIMITS, type ZipLimits } from "./zip";
import { readPackage } from "./storage";
import { parseJsonColumn } from "./store";
import { WORKFLOW_META_PATH } from "./workflow-meta";
import { blankPreview, drawPreview } from "./drawn-preview";

type StoredVersion = { id: string; sha256: string; manifest: string };
const NESTED: ZipLimits = { maxEntries: 202, maxEntryBytes: 25 * 1024 * 1024, maxTotalBytes: 60 * 1024 * 1024, maxRatio: 100 };
const JSON_BYTES = 4 * 1024 * 1024;
const json = (bytes: Buffer | undefined): unknown => (bytes && bytes.length <= JSON_BYTES ? JSON.parse(bytes.toString("utf8")) : null);

async function draw(version: StoredVersion): Promise<string | null> {
  const m = parseJsonColumn<{ payload?: unknown; kind?: unknown; title?: unknown }>(version.manifest, {});
  if (typeof m.payload !== "string" || typeof m.kind !== "string") return null;
  const entries = await readZip(readPackage(version.id), DEFAULT_ZIP_LIMITS);
  let payload: unknown;
  if (m.payload.endsWith(".zip")) {
    // Documents and databases: a template file of its own, its content a JSON text.
    const inner = json((await readZip(entries.get(m.payload)!, NESTED)).get("template.json")) as { payload?: unknown } | null;
    payload = typeof inner?.payload === "string" && inner.payload.length <= JSON_BYTES ? JSON.parse(inner.payload) : null;
  } else payload = json(entries.get(m.payload));
  return drawPreview(m.kind, typeof m.title === "string" ? m.title : "", payload, m.kind === "workflow" ? json(entries.get(WORKFLOW_META_PATH)) : null);
}

const cache = new Map<string, string>();
const CACHE_SIZE = 256;
export async function versionDrawing(version: StoredVersion): Promise<string> {
  const key = `${version.id}:${version.sha256}`;
  const kept = cache.get(key);
  if (kept) return kept;
  const picture = (await draw(version).catch(() => null)) ?? blankPreview();
  if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
  cache.set(key, picture);
  return picture;
}
