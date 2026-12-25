// Packages from an author's own public GitHub repository (flowplan#1781,
// README "Packages from GitHub"): the server fetches the package of the
// newest release, the author submits it like an upload, and the version
// remembers where it came from. Only github.com's API and its download hosts
// are ever asked; no repository is watched.
import { config } from "./config";
import { HttpError } from "./http";
import { LIMITS } from "./limits";
import { hmac, safeEqual, sha256 } from "./secret";
import type { User } from "./auth";

export type GithubSource = { repo: string; tag: string; asset: string; sha256: string };
type Fetcher = typeof fetch;

const API = "https://api.github.com";
const HOSTS = new Set(["api.github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"]);
const TIMEOUT_MS = 30_000;
const TOKEN_MS = 24 * 60 * 60 * 1000;
const PACKAGE_NAME = /\.flowplan-template$/i;

// "owner/name" or the address of a repository (also of a page in it).
export function parseRepo(input: unknown): string | null {
  const text = String(input ?? "").trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "");
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$/.exec(text);
  const name = m?.[2].replace(/\.git$/i, "");
  return m && name && !/^\.+$/.test(name) ? `${m[1]}/${name}` : null;
}

const failed = () => new HttpError(502, "github_unreachable", "GitHub did not answer as expected. Please try again later.");

// Redirects are followed by hand, so none leads to another host, and the
// OAuth app's credentials (only for the higher rate limit) stay with the API.
async function ask(url: string, accept: string, fetcher: Fetcher): Promise<Response> {
  const github = config.github();
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let next = new URL(url);
  for (let hop = 0; hop < 4; hop++) {
    if (next.protocol !== "https:" || !HOSTS.has(next.host)) throw failed();
    const headers: Record<string, string> = { Accept: accept, "User-Agent": "flowplan-marketplace" };
    if (github && next.host === "api.github.com") headers.Authorization = `Basic ${Buffer.from(`${github.clientId}:${github.clientSecret}`).toString("base64")}`;
    let r: Response;
    try {
      r = await fetcher(next.href, { headers, redirect: "manual", signal });
    } catch {
      throw failed();
    }
    const location = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (!location) return r;
    await r.body?.cancel().catch(() => {});
    next = new URL(location, next);
  }
  throw failed();
}
async function read(r: Response, limit: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of (r.body ?? []) as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > limit) break;
      chunks.push(chunk);
    }
  } catch {
    throw failed();
  }
  if (size > limit) throw new HttpError(413, "too_large", "The package is larger than 25 MB.");
  return Buffer.concat(chunks);
}
async function api<T>(path: string, missing: HttpError, fetcher: Fetcher): Promise<T> {
  const r = await ask(`${API}${path}`, "application/vnd.github+json", fetcher);
  if (r.status === 404) throw missing;
  if (!r.ok) throw failed();
  try {
    return JSON.parse((await read(r, 4 * 1024 * 1024)).toString("utf8")) as T;
  } catch {
    throw failed();
  }
}

// The package of the newest release (GitHub's "latest": no drafts, no
// pre-releases) – or the names to choose from, when it has several.
export async function latestPackage(user: User, input: { repo: unknown; asset?: unknown }, fetcher: Fetcher = fetch): Promise<{ choose: string[]; repo: string } | { bytes: Buffer; source: GithubSource }> {
  if (!user.github_id) throw new HttpError(403, "github_account", "Sign in with GitHub to submit from a repository.");
  const wanted = parseRepo(input.repo);
  if (!wanted) throw new HttpError(400, "invalid_repo", "Enter the repository as owner/name.");
  const repo = await api<{ full_name?: string; private?: boolean; owner?: { id?: number } }>(`/repos/${wanted}`, new HttpError(404, "repo_missing", "There is no such public repository."), fetcher);
  const name = parseRepo(repo.full_name);
  if (!name || repo.private) throw new HttpError(404, "repo_missing", "There is no such public repository.");
  // By id: logins can be renamed and taken by somebody else.
  if (String(repo.owner?.id ?? "") !== user.github_id) throw new HttpError(403, "not_your_repo", "The repository belongs to another GitHub account.");
  const release = await api<{ tag_name?: string; assets?: { id?: number; name?: string; size?: number }[] }>(`/repos/${name}/releases/latest`, new HttpError(404, "no_release", "The repository has no release yet."), fetcher);
  const packages = (release.assets ?? []).filter((a) => typeof a.name === "string" && PACKAGE_NAME.test(a.name) && Number.isInteger(a.id));
  if (!packages.length) throw new HttpError(404, "no_package", "The newest release has no .flowplan-template file.");
  const asset = typeof input.asset === "string" && input.asset ? packages.find((a) => a.name === input.asset) : packages.length === 1 ? packages[0] : undefined;
  if (!asset) return { choose: packages.map((a) => a.name!), repo: name };
  if (Number(asset.size) > LIMITS.packageBytes) throw new HttpError(413, "too_large", "The package is larger than 25 MB.");
  const file = await ask(`${API}/repos/${name}/releases/assets/${asset.id}`, "application/octet-stream", fetcher);
  if (!file.ok) throw failed();
  const bytes = await read(file, LIMITS.packageBytes);
  return { bytes, source: { repo: name, tag: String(release.tag_name ?? "").slice(0, 200), asset: asset.name!.slice(0, 255), sha256: sha256(bytes) } };
}

// ---- The source on its way through the browser ----
// The browser gets the bytes and hands them in again with the form. This
// signed note says where they came from, so an entry never names a repository
// its package is not from.

const PURPOSE = "github-source";
export function sourceToken(user: User, source: GithubSource, at = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...source, user: user.id, until: at + TOKEN_MS })).toString("base64url");
  return `${body}.${hmac(PURPOSE, body)}`;
}
// The source of exactly these bytes, or null: then it is a plain upload.
export function sourceFromToken(user: User, token: unknown, bytes: Uint8Array, at = Date.now()): GithubSource | null {
  if (typeof token !== "string" || token.length > 4096) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature || !safeEqual(signature, hmac(PURPOSE, body))) return null;
  const note = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as GithubSource & { user: string; until: number };
  if (note.user !== user.id || note.until < at || note.sha256 !== sha256(bytes)) return null;
  return { repo: note.repo, tag: note.tag, asset: note.asset, sha256: note.sha256 };
}

// The stored column (JSON, or '' for an upload) with its public addresses.
export function sourceOf(version: { source: string }) {
  if (!version.source) return null;
  let s: GithubSource;
  try {
    s = JSON.parse(version.source) as GithubSource;
  } catch {
    return null;
  }
  const repo = parseRepo(s.repo);
  if (!repo) return null;
  return { repo, tag: s.tag, asset: s.asset, sha256: s.sha256, url: `https://github.com/${repo}`, releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(s.tag)}` };
}
