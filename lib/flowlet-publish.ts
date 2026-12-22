// A stored Flowlet package that goes public (approval, republishing) or was
// signed with an earlier key: checked again, signed, written back. The other
// ways to publish – an admin's edit or package replacement and the official
// templates – sign while they build the package (lib/package.ts).
import { createHash } from "node:crypto";
import { all, one, run, transaction } from "./db";
import { config } from "./config";
import { HttpError } from "./http";
import { inspectPackage, signStoredPackage } from "./package";
import { requireSigningKey, signedByCurrentKey, signingKey } from "./flowlet-sign";
import { readPackage, savePackage } from "./storage";
import { recordReplacement, securityOf } from "./security-store";
import type { VersionRow } from "./store";

type Audit = (actor: string, action: string, target: string, details?: Record<string, unknown>) => void;
export type SignedPackage = { bytes: Buffer; before: string; sha256: string; hash: string };
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

// Without a key: refused before anything is read or decided (503).
export const requireFlowletSigning = (kind: string) => {
  if (kind === "flowlet") requireSigningKey();
};

// The signed package of a version; nothing is written yet. Only the bytes the
// row stands for are signed – those the reviewer saw and the scan covered.
export async function signedPackage(v: Pick<VersionRow, "id" | "template_id" | "number" | "sha256">): Promise<SignedPackage> {
  const stored = readPackage(v.id);
  if (sha256(stored) !== v.sha256) throw new HttpError(409, "package_changed", "The stored package is not the one that was reviewed.");
  const inspection = await inspectPackage(stored);
  if (!inspection.ok || !inspection.analysis.flowlet) throw new HttpError(409, "stored_package_invalid", "The stored package no longer passes the checks; replace it.", { findings: inspection.findings });
  const t = one<{ id: string; slug: string; name: string; handle: string }>("SELECT t.id, t.slug, u.name, u.handle FROM templates t JOIN users u ON u.id=t.author_id WHERE t.id=?", v.template_id)!;
  const meta = { author: { name: t.name, handle: t.handle }, marketplace: { id: t.id, slug: t.slug, version: v.number, url: `${config.publicUrl()}/t/${t.slug}` } };
  const raw = inspection.rawManifest as { marketplace?: { flowlet?: unknown } };
  if (signedByCurrentKey({ slug: t.slug, version: v.number, hash: inspection.analysis.flowlet.hash, publisher: t.handle }, raw.marketplace?.flowlet)) return { bytes: stored, before: v.sha256, sha256: v.sha256, hash: inspection.analysis.flowlet.hash };
  const bytes = signStoredPackage(inspection, meta);
  return { bytes, before: v.sha256, sha256: sha256(bytes), hash: inspection.analysis.flowlet.hash };
}

// Inside the caller's transaction: the row and the file, only while the
// version still is what was signed (its author or another admin may have
// changed it in the meantime).
export function storeSigned(v: Pick<VersionRow, "id" | "status">, signed: SignedPackage) {
  const current = one<{ sha256: string; status: string }>("SELECT sha256,status FROM versions WHERE id=?", v.id);
  if (current?.sha256 !== signed.before || current.status !== v.status) throw new HttpError(409, "package_changed", "The submission changed in the meantime – look at it again.");
  if (signed.sha256 === signed.before) return;
  run("UPDATE versions SET sha256=?,size=? WHERE id=?", signed.sha256, signed.bytes.length, v.id);
  savePackage(v.id, signed.bytes);
}

// The scan belongs to a package's SHA-256: made again for the signed one, and
// the reviewer's reason to publish past a block goes with it.
export async function rescanSigned(versionId: string, signed: SignedPackage, override: string | null, actor: string, audit: Audit) {
  if (signed.sha256 !== signed.before) await recordReplacement(versionId, override, actor, audit);
}

// On start: published versions whose signature is not the current key's
// (the key was changed) are signed again; the approval stays the reviewer's.
export async function resignFlowlets(audit: Audit, log: (message: string) => void = () => {}) {
  if (!signingKey()) return 0;
  let n = 0;
  for (const v of all<VersionRow>("SELECT v.* FROM versions v JOIN templates t ON t.id=v.template_id WHERE t.kind='flowlet' AND v.status='published' ORDER BY v.published_at"))
    try {
      const signed = await signedPackage(v);
      if (signed.sha256 === signed.before) continue;
      const override = (await securityOf(v.id))?.override?.reason ?? null;
      transaction(() => {
        storeSigned(v, signed);
        audit("system", "flowlet_resigned", v.id, { template: v.template_id, number: v.number, hash: signed.hash });
      });
      await rescanSigned(v.id, signed, override, "system", audit);
      n++;
    } catch (error) {
      log(`Flowlet version ${v.id} could not be signed again: ${error instanceof Error ? error.message : String(error)}`);
    }
  if (n) log(`${n} Flowlet version(s) signed with the current key.`);
  return n;
}
