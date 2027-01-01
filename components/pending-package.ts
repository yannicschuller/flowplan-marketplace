"use client";
// The package being submitted, kept in IndexedDB so it survives the sign-in
// redirect (GitHub or the e-mail link) – up to 25 MB, too big for
// sessionStorage. Dropped after a day or once submitted. It belongs to one
// submission (`target`): a package left for a new template does not show up
// in the next version of another one. When the sign-in ran out while
// submitting, the details typed in so far wait next to it.
import { belongsTo, detailsFor, type Fields, type KeptDetails } from "@/lib/submit-form";

// `source`: the server's signed note of the GitHub release it came from.
export type PendingPackage = { name: string; bytes: ArrayBuffer; origin: string | null; source?: string; at: number };

const DB = "flowplan-marketplace";
const STORE = "pending";
const KEY = "package";
const DETAILS = "details";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function savePending(pkg: PendingPackage, target: string) {
  try {
    await withStore("readwrite", (s) => s.put({ ...pkg, target }, KEY));
  } catch {}
}
export async function loadPending(target: string): Promise<PendingPackage | null> {
  try {
    const saved = (await withStore("readonly", (s) => s.get(KEY))) as (PendingPackage & { target?: string }) | undefined;
    if (!saved || !(saved.bytes instanceof ArrayBuffer) || Date.now() - saved.at > MAX_AGE_MS || !belongsTo(saved, target)) return null;
    const { target: _, ...pkg } = saved;
    return pkg;
  } catch {
    return null;
  }
}
export async function saveDetails(details: KeptDetails) {
  try {
    await withStore("readwrite", (s) => s.put(details, DETAILS));
  } catch {}
}
export async function loadDetails(target: string, pkg: PendingPackage | null): Promise<Fields | null> {
  try {
    const kept = (await withStore("readonly", (s) => s.get(DETAILS))) as KeptDetails | undefined;
    return kept && Date.now() - kept.at <= MAX_AGE_MS ? detailsFor(kept, target, pkg?.at ?? null) : null;
  } catch {
    return null;
  }
}
export async function clearPending() {
  try {
    await withStore("readwrite", (s) => s.clear());
  } catch {}
}
