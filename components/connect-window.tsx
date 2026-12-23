"use client";
// /connect: the window a Flowplan opens so that its person can submit from
// there (lib/connect.ts, lib/grants.ts). It shows which Flowplan asks – the
// origin of the window that opened it, as the browser reports it –, waits
// for the sign-in if needed and, only after "Erlauben", hands the grant to
// exactly that origin.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "./i18n";
import { LoginOptions, type LoginConfig } from "./login-options";
import { CONNECT_GRANT, CONNECT_READY, CONNECT_REFUSED, connectDone, connectRequest, type ConnectRequest, type RefusedReason } from "@/lib/connect";
import { PlugsConnected } from "@phosphor-icons/react/dist/ssr/PlugsConnected";
import { CheckCircle } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { XCircle } from "@phosphor-icons/react/dist/ssr/XCircle";
import { Warning } from "@phosphor-icons/react/dist/ssr/Warning";

// How long Flowplan has to ask, and to say that it stored the grant.
const REQUEST_MS = 8_000;
const DONE_MS = 6_000;
// "Erlauben" only works once the question has been in front for this long:
// a click meant for a window that was just on top does not count.
const DWELL_MS = 900;
const SESSION_POLL_MS = 2_500;

type Step = "waiting" | "no-opener" | "no-answer" | "ask" | "saving" | "done" | "lost" | "error";

export function ConnectWindow({ session, login }: { session: { name: string; detail: string; csrf: string } | null; login: LoginConfig }) {
  const t = useT();
  const router = useRouter();
  const [step, setStep] = useState<Step>("waiting");
  const [request, setRequest] = useState<ConnectRequest | null>(null);
  const [armed, setArmed] = useState(false);
  const asked = useRef<ConnectRequest | null>(null);
  const done = useRef<() => void>(() => {});
  const signedIn = !!session;

  // The first request of the opener counts for as long as the page is open:
  // if the opener goes to another address, that one gets nothing.
  useEffect(() => {
    const opener = window.opener as Window | null;
    if (!opener) {
      setStep("no-opener");
      return;
    }
    const onMessage = (event: MessageEvent) => {
      if (asked.current) {
        if (connectDone(event, window.opener, asked.current)) done.current();
        return;
      }
      const next = connectRequest(event, window.opener);
      if (!next) return;
      asked.current = next;
      window.clearTimeout(timer);
      setRequest(next);
      if (next.acceptable) setStep("ask");
      else refuse("origin", next);
    };
    window.addEventListener("message", onMessage);
    opener.postMessage(CONNECT_READY, "*");
    const timer = window.setTimeout(() => setStep("no-answer"), REQUEST_MS);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timer);
    };
  }, []);

  // Signed in meanwhile (the e-mail link opens in another tab): go on here.
  useEffect(() => {
    if (signedIn || step === "no-opener") return;
    let live = true;
    const look = async () => {
      const r = await fetch("/api/auth/session", { cache: "no-store" }).catch(() => null);
      const data = (await r?.json().catch(() => null)) as { user?: unknown } | null;
      if (live && data?.user) router.refresh();
    };
    const timer = window.setInterval(look, SESSION_POLL_MS);
    window.addEventListener("focus", look);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", look);
    };
  }, [signedIn, step, router]);

  const asking = signedIn && step === "ask" && !!request?.acceptable;
  useEffect(() => {
    if (!asking) return;
    let timer = 0;
    const wait = () => {
      setArmed(false);
      window.clearTimeout(timer);
      if (document.hasFocus() && document.visibilityState === "visible") timer = window.setTimeout(() => setArmed(true), DWELL_MS);
    };
    wait();
    window.addEventListener("focus", wait);
    window.addEventListener("blur", wait);
    document.addEventListener("visibilitychange", wait);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", wait);
      window.removeEventListener("blur", wait);
      document.removeEventListener("visibilitychange", wait);
    };
  }, [asking]);

  async function allow() {
    const opener = window.opener as Window | null;
    if (!session || !request?.acceptable || !armed) return;
    if (!opener) {
      setStep("lost");
      return;
    }
    setStep("saving");
    const headers = { "Content-Type": "application/json", "x-csrf-token": session.csrf };
    const r = await fetch("/api/me/grants", { method: "POST", headers, body: JSON.stringify({ origin: request.origin }) }).catch(() => null);
    const grant = (await r?.json().catch(() => null)) as { id: string; token: string; expiresAt: number; account: { name: string } } | null;
    if (!r?.ok || !grant?.token) {
      setStep("error");
      // Signed out or as someone else meanwhile: ask again with that account.
      if (r?.status === 401 || r?.status === 403) router.refresh();
      return;
    }
    // Nobody took it (Flowplan was closed or went elsewhere): it goes again.
    const timer = window.setTimeout(() => {
      done.current = () => {};
      setStep("lost");
      const body = new FormData();
      body.set("csrf", session.csrf);
      void fetch(`/api/me/grants/${grant.id}/revoke`, { method: "POST", body }).catch(() => null);
    }, DONE_MS);
    done.current = () => {
      window.clearTimeout(timer);
      setStep("done");
      window.close();
    };
    opener.postMessage({ type: CONNECT_GRANT, state: request.state, token: grant.token, expiresAt: grant.expiresAt, account: grant.account }, request.origin);
  }

  const back = t("Schließe dieses Fenster und klicke in Flowplan noch einmal auf „Verbinden“.", 'Close this window and choose "Connect" in Flowplan again.');
  const host = request && request.origin !== "null" ? new URL(request.origin).host : "";
  return (
    <div className="narrow panel connect">
      <header className="page-head">
        <PlugsConnected size={34} className="connect-icon" aria-hidden="true" />
        <h1>{t("Mit Flowplan verbinden", "Connect with Flowplan")}</h1>
      </header>
      {step === "waiting" && <p role="status">{t("Warte auf Flowplan …", "Waiting for Flowplan …")}</p>}
      {step === "no-opener" && (
        <p className="notice" role="status">
          {signedIn && <>{t(`Du bist angemeldet als ${session.name}.`, `You are signed in as ${session.name}.`)} </>}
          {t("Dieses Fenster ist nicht mit Flowplan verbunden.", "This window is not connected to Flowplan.")} {back}
        </p>
      )}
      {(step === "no-answer" || step === "lost") && (
        <p className="notice warning" role="alert">
          {t("Flowplan antwortet nicht. Es wurde nichts freigegeben.", "Flowplan doesn't answer. Nothing was allowed.")} {back}
        </p>
      )}
      {request && !request.acceptable && (
        <p className="notice error" role="alert">
          {host && <strong>{host}: </strong>}
          {t(
            "Direkt einreichen geht nur aus einem Flowplan mit https-Adresse (http nur auf diesem Computer und in privaten Netzen).",
            "Submitting directly only works from a Flowplan with an https address (http only on this computer and in private networks).",
          )}
        </p>
      )}
      {request?.acceptable && (step === "ask" || step === "saving" || step === "error") && (
        <>
          <p>{t("Dieses Flowplan möchte in deinem Namen Vorlagen einreichen:", "This Flowplan wants to submit templates in your name:")}</p>
          <p className="connect-origin">
            <strong>{host}</strong>
            <span>{request.origin}</span>
          </p>
          {request.origin.startsWith("http://") && (
            <p className="field-warning connect-http">
              <Warning size={16} aria-hidden="true" />
              {t("Diese Adresse ist nicht verschlüsselt (http).", "This address is not encrypted (http).")}
            </p>
          )}
          {!session ? (
            <>
              <p>{t("Melde dich zuerst an. Den Link aus der E-Mail öffnest du in diesem Browser, hier geht es dann von selbst weiter.", "Sign in first. Open the link from the e-mail in this browser; this window then continues by itself.")}</p>
              <LoginOptions config={login} next="/connect" mailNext="/connect/done" />
            </>
          ) : (
            <>
              <ul className="connect-scope">
                <li>
                  <CheckCircle size={18} weight="fill" className="yes" aria-hidden="true" />
                  {t("Neue Vorlagen zur Prüfung einreichen", "Submit new templates for review")}
                </li>
                <li>
                  <XCircle size={18} weight="fill" className="no" aria-hidden="true" />
                  {t("Nicht: dein Konto oder deine Einreichungen ansehen, ändern oder löschen", "Not: see, change or delete your account or your submissions")}
                </li>
              </ul>
              <p className="muted connect-note">
                {t(
                  "Erlaube das nur, wenn du gerade selbst in diesem Flowplan auf „Verbinden“ geklickt hast. Es gilt 90 Tage in diesem Browser und lässt sich unter „Meine Einreichungen“ jederzeit entfernen.",
                  'Only allow this if you just chose "Connect" in this Flowplan yourself. It lasts 90 days in this browser and can be removed at any time under "My submissions".',
                )}
              </p>
              {step === "error" && (
                <p className="field-error" role="alert">
                  {t("Das hat nicht geklappt. Versuch es gleich noch einmal.", "That didn't work. Please try again in a moment.")}
                </p>
              )}
              <p className="connect-account">
                {t("Angemeldet als", "Signed in as")} <strong>{session.name}</strong>
                {session.detail && <span className="muted"> · {session.detail}</span>}
              </p>
              <div className="connect-actions">
                <button type="button" className="button" disabled={step === "saving"} onClick={() => refuse("declined", request)}>
                  {t("Ablehnen", "Decline")}
                </button>
                <button type="button" className="button primary" disabled={!armed || step === "saving"} onClick={() => void allow()}>
                  {t("Erlauben", "Allow")}
                </button>
              </div>
            </>
          )}
        </>
      )}
      {step === "done" && (
        <p className="notice success" role="status">
          {t("Verbunden. Du kannst dieses Fenster schließen und in Flowplan weitermachen.", "Connected. You can close this window and continue in Flowplan.")}
        </p>
      )}
    </div>
  );
}

// Tells Flowplan that there is no grant; "Ablehnen" closes the window too.
function refuse(reason: RefusedReason, request: ConnectRequest) {
  // A page without an origin of its own ("null") cannot be addressed.
  if (request.origin !== "null") (window.opener as Window | null)?.postMessage({ type: CONNECT_REFUSED, state: request.state, reason }, request.origin);
  if (reason === "declined") window.close();
}
