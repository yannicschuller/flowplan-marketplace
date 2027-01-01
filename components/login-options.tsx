"use client";
// Sign-in without passwords: GitHub, a one-time e-mail link, and in demo
// mode a button that signs in as the demo author.
import { useEffect, useRef, useState, type Ref } from "react";
import { useT } from "./i18n";
import { useFocusNext } from "./focus-next";
import { RESEND_SECONDS, isOver, linkAnswer, problemText, waitText, type LinkProblem } from "@/lib/login-link";
import { GithubLogo } from "@phosphor-icons/react/dist/ssr/GithubLogo";
import { EnvelopeSimple } from "@phosphor-icons/react/dist/ssr/EnvelopeSimple";

export type LoginConfig = { github: boolean; email: boolean; demo: boolean };

// mailNext: where the link from the e-mail leads instead (it opens in a tab of its own).
export function LoginOptions({ config, next, mailNext = next }: { config: LoginConfig; next: string; mailNext?: string }) {
  const t = useT();
  const [email, setEmail] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const message = useRef<HTMLDivElement>(null);
  const focusNext = useFocusNext();
  // How often a link went to this address; 0 shows the form.
  const [sent, setSent] = useState(0);
  const [demoLink, setDemoLink] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<LinkProblem | null>(null);
  const [wait, setWait] = useCountdown();

  async function sendLink() {
    const pressed = document.activeElement as HTMLElement | null;
    setBusy(true);
    setProblem(null);
    const r = await fetch("/api/auth/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, next: mailNext }) }).catch(() => null);
    const answer = await linkAnswer(r);
    setBusy(false);
    if (answer.problem === null) {
      focusNext(() => message.current);
      setSent(sent + 1);
      setDemoLink(answer.demoLink);
      setWait(RESEND_SECONDS);
      return;
    }
    setProblem(answer);
    if (answer.problem === "address") setSent(0);
    if (answer.wait) setWait(answer.wait);
    // The button lost the focus while it was off; it gets it back unless it
    // has to wait or the address is what to change.
    focusNext(() => (answer.problem === "address" ? field.current : sent && answer.wait ? message.current : pressed));
  }
  function otherAddress() {
    setSent(0);
    setProblem(null);
    // Selected: typing replaces it, and a typo is still there to correct.
    focusNext(() => {
      field.current?.select();
      return field.current;
    });
  }

  return (
    <div className="login-options">
      {config.github && (
        <a className="button big github" href={`/api/auth/github?next=${encodeURIComponent(next)}`}>
          <GithubLogo size={18} weight="bold" aria-hidden="true" />
          {t("Mit GitHub anmelden", "Sign in with GitHub")}
        </a>
      )}
      {config.email &&
        (sent > 0 ? (
          <LinkSent ref={message} email={email} sent={sent} demoLink={demoLink} wait={wait} busy={busy} problem={problem} onAgain={() => void sendLink()} onOther={otherAddress} />
        ) : (
          <LinkForm
            ref={field}
            alternative={config.github}
            email={email}
            wait={wait}
            busy={busy}
            problem={problem}
            onEmail={setEmail}
            onSubmit={(e) => {
              e.preventDefault();
              void sendLink();
            }}
          />
        ))}
      {config.demo && (
        <form action="/api/auth/demo" method="post" className="demo-login">
          <input type="hidden" name="next" value={next} />
          <button type="submit" className="button ghost">
            {t("Demo: als Demo-Autorin anmelden", "Demo: sign in as the demo author")}
          </button>
        </form>
      )}
      {!config.github && !config.email && !config.demo && <p className="notice warning">{t("Anmelden ist auf diesem Server noch nicht eingerichtet.", "Signing in is not set up on this server yet.")}</p>}
    </div>
  );
}

// The address. It stays as it is while the link is on its way: the message
// after it names the address in the field, and "Erneut senden" takes it.
export function LinkForm({
  alternative,
  email,
  wait,
  busy,
  problem,
  onEmail,
  onSubmit,
  ref,
}: {
  // Another way to sign in stands above it.
  alternative: boolean;
  email: string;
  wait: number;
  busy: boolean;
  problem: LinkProblem | null;
  onEmail: (email: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  ref?: Ref<HTMLInputElement>;
}) {
  const t = useT();
  return (
    <form className="email-login" onSubmit={onSubmit}>
      <label htmlFor="login-email">{alternative ? t("Oder mit einem Link per E-Mail", "Or with a link by e-mail") : t("Mit einem Link per E-Mail anmelden", "Sign in with a link by e-mail")}</label>
      <div className="row">
        <input id="login-email" ref={ref} type="email" autoComplete="email" required readOnly={busy} value={email} onChange={(e) => onEmail(e.target.value)} placeholder={t("du@beispiel.de", "you@example.org")} />
        <button type="submit" className="button" disabled={busy}>
          <EnvelopeSimple size={16} aria-hidden="true" />
          {t("Link senden", "Send link")}
        </button>
      </div>
      {problem && !isOver(problem, wait) && (
        <p className="field-error" role="alert">
          {problemText(t, problem)}
        </p>
      )}
    </form>
  );
}

// After the form: where the link went, and what to do when it does not
// arrive. `wait`: seconds until "Erneut senden" works.
export function LinkSent({
  email,
  sent,
  demoLink,
  wait,
  busy,
  problem,
  onAgain,
  onOther,
  ref,
}: {
  email: string;
  sent: number;
  demoLink?: string;
  wait: number;
  busy: boolean;
  problem: LinkProblem | null;
  onAgain: () => void;
  onOther: () => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const t = useT();
  return (
    <div className="email-sent">
      <div className="notice success" ref={ref} tabIndex={-1}>
        <p>
          {sent > 1
            ? t(`Wir haben dir noch einen Link an ${email} geschickt. Er gilt 15 Minuten.`, `We sent another link to ${email}. It is valid for 15 minutes.`)
            : t(`Wir haben dir einen Link an ${email} geschickt. Er gilt 15 Minuten.`, `We sent a link to ${email}. It is valid for 15 minutes.`)}
        </p>
        {demoLink && (
          <p>
            {t("Demo ohne E-Mail-Versand:", "Demo without e-mail delivery:")} <a href={demoLink}>{t("Link öffnen", "Open the link")}</a>
          </p>
        )}
      </div>
      <div className="email-sent-actions">
        <button type="button" className="button small" onClick={onOther} disabled={busy}>
          {t("Andere Adresse verwenden", "Use another address")}
        </button>
        <button type="button" className="button small" onClick={onAgain} disabled={busy || wait > 0}>
          {wait > 0 ? t(`Erneut senden in ${waitText(t, wait)}`, `Send again in ${waitText(t, wait)}`) : t("Erneut senden", "Send again")}
        </button>
      </div>
      {problem && !isOver(problem, wait) && (
        <p className="field-error" role="alert">
          {/* How long it takes is on the button and counts down there. */}
          {problem.problem === "limited" ? t("Zu viele Versuche.", "Too many attempts.") : problemText(t, problem)}
        </p>
      )}
    </div>
  );
}

// Seconds that count down to 0, by the clock: a tab in the background runs
// its timers late.
function useCountdown() {
  const until = useRef(0);
  const [left, setLeft] = useState(0);
  const running = left > 0;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setLeft(Math.max(0, Math.ceil((until.current - Date.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const start = (seconds: number) => {
    until.current = Date.now() + seconds * 1000;
    setLeft(seconds);
  };
  return [left, start] as const;
}
