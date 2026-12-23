// Direct submission from Flowplan (README "Direct submission"): a grant lets
// one Flowplan origin submit new templates in the name of one account, from
// the browser and without cookies. The token is random; the database keeps
// only its SHA-256. A grant can do nothing else: only the /api/direct routes
// know it, and it dies with its time, its removal or the account.
import { all, newId, now, one, run, transaction } from "./db";
import { randomToken, sha256 } from "./secret";
import { HttpError } from "./http";
import { hit } from "./rate-limit";
import { instanceOrigin } from "./connect";
import type { User } from "./auth";

export const GRANT_DAYS = 90;
// More connections than this replace the oldest one.
export const GRANTS_PER_USER = 20;
const TOKEN = /^Bearer (mpg_[A-Za-z0-9_-]{43})$/;

export type Grant = { id: string; user_id: string; origin: string; created_at: number; expires_at: number; last_used_at: number | null };

export function createGrant(user: Pick<User, "id">, originInput: unknown, at = now()) {
  const origin = instanceOrigin(originInput);
  if (!origin) throw new HttpError(400, "invalid_origin", "This is not the address of a Flowplan instance.");
  hit(`grant:${user.id}`, 20, 3600, at);
  const token = `mpg_${randomToken()}`;
  const id = newId();
  const expiresAt = at + GRANT_DAYS * 86_400_000;
  transaction(() => {
    run("INSERT INTO submit_grants(id,token_hash,user_id,origin,created_at,expires_at) VALUES(?,?,?,?,?,?)", id, sha256(token), user.id, origin, at, expiresAt);
    run("DELETE FROM submit_grants WHERE user_id=? AND id NOT IN (SELECT id FROM submit_grants WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?)", user.id, user.id, GRANTS_PER_USER);
  });
  return { id, token, expiresAt };
}

// The grant of a request: the token of its Authorization header, valid only
// from the origin it was given to (the browser's Origin header). Every
// reason to refuse gives the same answer.
export function requireGrant(request: Request, at = now()): { user: User; grant: Grant } {
  const token = TOKEN.exec(request.headers.get("authorization") || "")?.[1];
  const origin = instanceOrigin(request.headers.get("origin"));
  const grant = token && origin ? one<Grant>("SELECT id,user_id,origin,created_at,expires_at,last_used_at FROM submit_grants WHERE token_hash=?", sha256(token)) : undefined;
  const user = grant && grant.origin === origin && grant.expires_at > at ? one<User>("SELECT * FROM users WHERE id=?", grant.user_id) : undefined;
  if (!grant || !user || user.blocked_at || user.system) throw new HttpError(401, "grant_invalid", "This connection has run out or was removed.");
  return { user, grant };
}

export const touchGrant = (id: string, at = now()) => void run("UPDATE submit_grants SET last_used_at=? WHERE id=?", at, id);
export const deleteGrant = (id: string) => void run("DELETE FROM submit_grants WHERE id=?", id);
export const userGrants = (userId: string, at = now()) =>
  all<Grant>("SELECT id,user_id,origin,created_at,expires_at,last_used_at FROM submit_grants WHERE user_id=? AND expires_at>? ORDER BY created_at DESC, rowid DESC", userId, at);
// The account's own grant by its id; someone else's is not found.
export function revokeGrant(user: Pick<User, "id">, id: string) {
  if (Number(run("DELETE FROM submit_grants WHERE id=? AND user_id=?", id, user.id).changes) !== 1) throw new HttpError(404, "not_found", "Connection not found.");
}
