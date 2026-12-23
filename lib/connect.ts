// "Connect once" (README "Direct submission"): the messages between the
// connect window (/connect) and the Flowplan that opened it, as pure
// functions. Client-safe: no Node APIs.
//
//   connect window → opener   {type: "flowplan-connect-ready"} (to "*": says nothing)
//   Flowplan → window         {type: "flowplan-connect-request", state}
//   window → Flowplan         {type: "flowplan-connect-grant", state, token, expiresAt, account}
//                             or {type: "flowplan-connect-refused", state, reason}
//   Flowplan → window         {type: "flowplan-connect-done", state}
//
// Which Flowplan it is, only the browser says: the origin of the request's
// message event. Nothing in the address or in the message can name another.
import { checkInstanceUrl } from "./handover";

export const CONNECT_READY = { type: "flowplan-connect-ready" } as const;
export const CONNECT_REQUEST = "flowplan-connect-request";
export const CONNECT_GRANT = "flowplan-connect-grant";
export const CONNECT_REFUSED = "flowplan-connect-refused";
export const CONNECT_DONE = "flowplan-connect-done";
export type RefusedReason = "origin" | "declined";

// The origin of a Flowplan instance, exactly as browsers write it, by the
// rules of the address field (lib/handover.ts): https, http only for
// localhost and private networks. Anything else (a path, "null", another
// spelling) is null.
export function instanceOrigin(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300 || !/^https?:\/\//.test(value)) return null;
  const check = checkInstanceUrl(value);
  return check.ok && check.origin === value ? value : null;
}

const STATE = /^[A-Za-z0-9_-]{32,100}$/;
type MessageLike = { origin: string; source: unknown; data: unknown };
const dataOf = (data: unknown) => (data && typeof data === "object" ? (data as Record<string, unknown>) : {});

export type ConnectRequest = { origin: string; state: string; acceptable: boolean };
// The request of the window that opened us; null for every other message.
export function connectRequest(event: MessageLike, opener: unknown): ConnectRequest | null {
  if (!opener || event.source !== opener) return null;
  const m = dataOf(event.data);
  if (m.type !== CONNECT_REQUEST || typeof m.state !== "string" || !STATE.test(m.state)) return null;
  return { origin: event.origin, state: m.state, acceptable: instanceOrigin(event.origin) !== null };
}
// Flowplan has stored the grant: only from the window and the origin it went to.
export function connectDone(event: MessageLike, opener: unknown, request: ConnectRequest) {
  const m = dataOf(event.data);
  return !!opener && event.source === opener && event.origin === request.origin && m.type === CONNECT_DONE && m.state === request.state;
}
