// The sign-in link by e-mail, as the form sees it (components/login-options.tsx):
// what the server's answer to POST /api/auth/email means, and the words for
// it. Client-safe.
import { counted, type T } from "./i18n";

// The pause before the same address gets another link: the first one needs a
// moment to arrive, and the server sends three an hour (lib/auth.ts).
export const RESEND_SECONDS = 60;

// "address": the server does not take the address. "limited": too many
// attempts, `wait` seconds to go. "offline": no answer at all. "server": the
// server or a proxy before it failed, or could not hand the e-mail over.
export type LinkProblem = { problem: "address" | "limited" | "offline" | "server"; wait?: number };
export type LinkAnswer = { problem: null; demoLink?: string } | LinkProblem;

export async function linkAnswer(response: Response | null): Promise<LinkAnswer> {
  if (!response) return { problem: "offline" };
  const data = (await response.json().catch(() => null)) as { delivered?: boolean; demoLink?: string; retryAfter?: number } | null;
  // Taken, but not sent (the mail server refused it): no link is on its way.
  // The demo has no mail server and shows the link itself.
  if (response.ok && (data?.delivered || data?.demoLink)) return { problem: null, demoLink: data.demoLink };
  if (response.status === 400) return { problem: "address" };
  if (response.status === 429) return { problem: "limited", wait: data?.retryAfter || RESEND_SECONDS };
  return { problem: "server" };
}

// "Too many attempts" is no longer true once the wait is over; everything
// else stays until the next try.
export const isOver = ({ problem }: LinkProblem, wait: number) => problem === "limited" && wait <= 0;

// "45 Sekunden", "12 Minuten".
export const waitText = (t: T, seconds: number) =>
  seconds <= 90 ? counted(seconds, t("Sekunde", "second"), t("Sekunden", "seconds")) : counted(Math.ceil(seconds / 60), t("Minute", "minute"), t("Minuten", "minutes"));

export function problemText(t: T, { problem, wait = RESEND_SECONDS }: LinkProblem): string {
  switch (problem) {
    case "address":
      return t("Das hat nicht geklappt. Stimmt die Adresse?", "That didn't work. Is the address right?");
    case "limited":
      return t(`Zu viele Versuche. In ${waitText(t, wait)} geht es wieder.`, `Too many attempts. You can try again in ${waitText(t, wait)}.`);
    case "offline":
      return t("Keine Verbindung zum Marketplace. Prüfe dein Internet und versuch es noch einmal.", "No connection to the marketplace. Check your internet connection and try again.");
    default:
      return t("Bei uns ist etwas schiefgelaufen, der Link wurde nicht geschickt. Versuch es gleich noch einmal.", "Something went wrong on our side and the link was not sent. Please try again in a moment.");
  }
}
