// What a Flowlet is allowed to do and what is in it – on its template page
// and in the submit preview. Everything from the package is React text.
import type { ReactNode } from "react";
import { CheckCircle } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { Database } from "@phosphor-icons/react/dist/ssr/Database";
import { Globe } from "@phosphor-icons/react/dist/ssr/Globe";
import { Lock } from "@phosphor-icons/react/dist/ssr/Lock";
import { grantLabel } from "@/lib/flowlet-labels";
import { counted } from "@/lib/i18n";
// Types only: lib/flowlet-bundle.ts reads ZIPs (server code), this also runs in the browser.
import type { FlowletAnalysis } from "@/lib/flowlet-bundle";

type T = (de: string, en: string) => string;
const Fact = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <li>
    {icon}
    <span>{children}</span>
  </li>
);

export function FlowletFacts({ flowlet, t, bytes, Heading = "h2" }: { flowlet: FlowletAnalysis; t: T; bytes: (n: number) => string; Heading?: "h2" | "h3" }) {
  return (
    <>
      <section className="box">
        <Heading>{t("Was dieses Flowlet darf", "What this Flowlet may do")}</Heading>
        <ul className="facts">
          {flowlet.grants.map((g) => (
            <Fact key={g} icon={<CheckCircle size={15} aria-hidden="true" />}>
              {grantLabel(t, g)}
            </Fact>
          ))}
          {!flowlet.grants.length && <li className="plain">{t("Es braucht keine Berechtigungen für deine Daten.", "It needs no grants for your data.")}</li>}
          {flowlet.network.map((origin) => (
            <Fact key={origin} icon={<Globe size={15} aria-hidden="true" />}>
              {t("Daten austauschen mit", "Exchange data with")} <code>{origin.replace(/^https:\/\//, "")}</code>
            </Fact>
          ))}
          {!flowlet.network.length && (
            <Fact icon={<Globe size={15} aria-hidden="true" />}>{t("Kein Zugriff auf das Internet", "No access to the internet")}</Fact>
          )}
          <Fact icon={<Lock size={15} aria-hidden="true" />}>
            {t(
              "Nichts davon gilt sofort: In deinem Workspace gibst du die Berechtigungen selbst frei, und Internet-Adressen muss die Administration erlauben. Es sieht immer nur, was die Person sehen darf, die es gerade offen hat.",
              "None of this applies at once: you approve the grants in your workspace yourself, and internet addresses have to be allowed by the administrators. It only ever sees what the person who has it open may see.",
            )}
          </Fact>
        </ul>
      </section>
      <section className="box">
        <Heading>{t("Was drin ist", "What's inside")}</Heading>
        <ul className="facts">
          <li className="plain">
            {t("Blöcke:", "Blocks:")} {flowlet.blocks.map((b) => b.label).join(", ")}
          </li>
          {flowlet.dataSources.map((d) => (
            <Fact key={d.name} icon={<Database size={15} aria-hidden="true" />}>
              {t(`Braucht eine Datenbank „${d.name}“ mit: ${d.properties.join(", ")}`, `Needs a database "${d.name}" with: ${d.properties.join(", ")}`)}
            </Fact>
          ))}
          {flowlet.actions.length > 0 && (
            <li className="plain">
              {t("Aktionen für Workflows:", "Actions for workflows:")} {flowlet.actions.map((a) => a.name).join(", ")}
            </li>
          )}
          {flowlet.events.length > 0 && (
            <li className="plain">
              {t("Ereignisse für Workflows:", "Events for workflows:")} {flowlet.events.join(", ")}
            </li>
          )}
        </ul>
        <details className="flowlet-files">
          <summary>{t(counted(flowlet.files.length, "Datei", "Dateien"), counted(flowlet.files.length, "file", "files"))}, {bytes(flowlet.size)}</summary>
          <ul>
            {flowlet.files.map((f) => (
              <li key={f.path}>
                <code>{f.path}</code> <span className="muted">{bytes(f.size)}</span>
              </li>
            ))}
          </ul>
        </details>
      </section>
    </>
  );
}
