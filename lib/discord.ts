// A message for the admins in a Discord channel when something waits for them:
// a new submission or a report. Sent through the channel's webhook
// (MARKETPLACE_DISCORD_WEBHOOK, a secret: never logged). Unset: nothing is
// sent. Discord gets the title, kind, version, result of the security scan or
// the reason of the report and a link to flowplan-admin; never who sent it,
// nor a report's own words.
import { kindLabel } from "./catalog";
import { config } from "./config";
import { reportReasonLabel } from "./report-reasons";
import { securityOf } from "./security-store";

const de = (german: string) => german;
const COLORS = { clean: 0x2e9e5b, review: 0xd9930d, block: 0xd13b3b };
const plain = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, 150).replace(/[\\`*_~|<>[\]()#:@-]/g, "\\$&");

type Message = { title: string; name: string; lines: string[]; path: string; color: number };

// Never throws and never holds up the author: a failure is logged by status only.
async function send(message: Message, wait = 5000) {
  const webhook = config.discordWebhook();
  if (!webhook) return false;
  const admin = config.adminUrl();
  const body = JSON.stringify({
    allowed_mentions: { parse: [] },
    embeds: [{ title: message.title, description: [`**${plain(message.name)}**`, ...message.lines, ...(admin ? [`[Im Admin öffnen](${admin}${message.path})`] : [])].join("\n"), color: message.color }],
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, wait * attempt).unref());
    let reason: string;
    try {
      const response = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body, redirect: "error", signal: AbortSignal.timeout(10_000) });
      await response.body?.cancel();
      if (response.ok) return true;
      reason = String(response.status);
      // A webhook that is gone or refuses the message will not change its mind.
      if (response.status < 500 && response.status !== 429) attempt = 3;
    } catch {
      reason = "no answer";
    }
    console.error(`discord message failed: ${reason}`);
  }
  return false;
}

export async function notifySubmission(input: { versionId: string; title: string; kind: string; number: number; again?: boolean }, wait?: number) {
  if (!config.discordWebhook()) return false;
  const security = await securityOf(input.versionId).catch(() => null);
  return send(
    {
      title: input.again ? "Überarbeitete Einsendung" : input.number > 1 ? "Neue Version zur Prüfung" : "Neue Vorlage zur Prüfung",
      name: input.title,
      lines: [`${kindLabel(de, input.kind)}, Version ${input.number}`, `Automatische Prüfung: ${security?.label.de ?? "kein Ergebnis"}`],
      path: `/marketplace/submissions/${encodeURIComponent(input.versionId)}`,
      color: COLORS[security?.verdict ?? "review"],
    },
    wait,
  );
}

export const notifyReport = (input: { title: string; kind: string; reason: string }, wait?: number) =>
  send({ title: "Vorlage gemeldet", name: input.title, lines: [kindLabel(de, input.kind), `Grund: ${reportReasonLabel(de, input.reason)}`], path: "/marketplace/reports", color: COLORS.block }, wait);
