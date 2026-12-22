// Signing Flowlets. A Flowlet is code that runs inside other people's
// workspaces, so Flowplan installs one from a package only with the
// marketplace's signature: Ed25519 over
//
//   flowplan-flowlet/1\n<slug>\n<version>\n<hash>\n<publisher>
//
// (slug and version number of the template, the hash of the bundle's files –
// lib/flowlet-bundle.ts – and the author's handle). Flowplan knows the
// public keys (its FLOWPLAN_MARKETPLACE_KEYS); the private key exists only
// in this service's environment (MARKETPLACE_FLOWLET_KEY).
//
// Only what is published gets a signature: on approval (lib/admin.ts), when
// an admin edits or replaces a published package (lib/admin-edit.ts) and for
// official templates. A waiting submission never has one, and whatever a
// submitted template.json claims is dropped. Without a key nothing of kind
// "flowlet" can be published: closed, not open.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from "node:crypto";
import { config } from "./config";
import { HttpError } from "./http";

const PREFIX = "flowplan-flowlet/1";
export type FlowletSignature = { hash: string; key: string; signature: string };
export type Signed = { slug: string; version: number; hash: string; publisher: string };

// Exactly one way to read every message: no field can hold a line break.
export function signedMessage({ slug, version, hash, publisher }: Signed) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug) || !Number.isSafeInteger(version) || version < 1 || !/^[0-9a-f]{64}$/.test(hash) || !/^[a-z0-9_-]{1,80}$/.test(publisher)) throw new Error("Not signable.");
  return Buffer.from([PREFIX, slug, version, hash, publisher].join("\n"));
}

const spki = (key: KeyObject) => key.export({ type: "spki", format: "der" }) as Buffer;
// Tells keys apart after a change of the key: the start of the public key's SHA-256.
export const keyId = (publicKey: KeyObject) => createHash("sha256").update(spki(publicKey)).digest("hex").slice(0, 16);

const demo = globalThis as unknown as { marketplaceDemoFlowletKey?: KeyObject };
// MARKETPLACE_FLOWLET_KEY: PKCS#8, as base64 (DER) in one line or as PEM.
// null: not set. A value that is no Ed25519 key is a configuration error; the
// message never repeats it. The demo makes a throwaway key per start.
export function signingKey(): KeyObject | null {
  const value = config.flowletKey();
  if (!value) {
    if (!config.demo()) return null;
    return (demo.marketplaceDemoFlowletKey ??= generateKeyPairSync("ed25519").privateKey);
  }
  let key: KeyObject | null = null;
  try {
    key = value.includes("-----BEGIN") ? createPrivateKey(value.replace(/\\n/g, "\n")) : createPrivateKey({ key: Buffer.from(value, "base64"), format: "der", type: "pkcs8" });
  } catch {}
  if (key?.asymmetricKeyType !== "ed25519") throw new HttpError(503, "signing_misconfigured", "MARKETPLACE_FLOWLET_KEY is not an Ed25519 private key (PKCS#8).");
  return key;
}
export function requireSigningKey(): KeyObject {
  const key = signingKey();
  if (!key) throw new HttpError(503, "signing_off", "Flowlets can't be published: no signing key is configured (MARKETPLACE_FLOWLET_KEY).");
  return key;
}
// For flowplan-admin (GET /api/admin/stats): is signing on, and the public
// key that belongs into Flowplan's FLOWPLAN_MARKETPLACE_KEYS.
export function signingStatus() {
  try {
    const key = signingKey();
    if (!key) return { configured: false, keyId: null, publicKey: null, error: null };
    const pub = createPublicKey(key);
    return { configured: true, keyId: keyId(pub), publicKey: spki(pub).toString("base64"), error: null };
  } catch (error) {
    return { configured: false, keyId: null, publicKey: null, error: error instanceof HttpError ? error.code : "signing_misconfigured" };
  }
}

export function signFlowlet(what: Signed): FlowletSignature {
  const key = requireSigningKey();
  return { hash: what.hash, key: keyId(createPublicKey(key)), signature: sign(null, signedMessage(what), key).toString("base64") };
}
// Is this the signature of exactly this, by the key configured now?
export function signedByCurrentKey(what: Signed, given: unknown): boolean {
  const s = given as Partial<FlowletSignature> | null | undefined;
  const key = signingKey();
  if (!key || !s || s.hash !== what.hash || typeof s.signature !== "string") return false;
  return verify(null, signedMessage(what), createPublicKey(key), Buffer.from(s.signature, "base64"));
}
