// The security scan of a Flowlet's files (lib/security-scan.ts calls it):
// what the code asks for, where it wants to go and what a reviewer can't
// read. Flowplan runs a Flowlet in a sandboxed frame without network access
// (except for the origins its manifest names and the instance's
// administrators allow), so most findings are "look here", not "block".
// Pure text patterns, linear, nothing is run.
import { findSecrets, findUrls } from "./security-patterns";
import { BundleError, FLOWLET_MANIFEST, analyzeBundle, readBundle } from "./flowlet-bundle";
import { networkOrigin, isNetworkGrant } from "./flowlet-manifest";

type Add = (severity: "block" | "warn" | "info", code: string, at: string, de: string, en: string, sample?: string) => void;

const TEXT = /\.(?:html?|m?js|css|json|map|txt|md|svg)$/i;
const CODE = /\.(?:html?|m?js|svg)$/i;
// Addresses that are names, not places (XML namespaces, licences in comments).
const NAMESPACES = new Set(["www.w3.org", "w3.org", "json-schema.org"]);

const CODE_RULES: [RegExp, "block" | "warn" | "info", string, string, string][] = [
  [/\beval\s*\(|\bnew\s+Function\s*\(|\bFunction\s*\(\s*["'`]|\bset(?:Timeout|Interval)\s*\(\s*["'`]/, "warn", "flowlet-eval", "Führt Text als Code aus (eval, new Function) – der eigentliche Code ist hier nicht zu sehen.", "Runs text as code (eval, new Function) – the real code can't be seen here."],
  [/\bWebAssembly\b/, "warn", "flowlet-wasm", "Lädt WebAssembly – der Code ist nicht lesbar.", "Loads WebAssembly – the code can't be read."],
  [/\bRTC(?:PeerConnection|DataChannel)\b/, "block", "flowlet-webrtc", "Nutzt WebRTC – damit ließen sich Daten an der Netzwerk-Freigabe vorbei senden.", "Uses WebRTC – it could send data past the network approval."],
  [/\b(?:window|top|parent|self)\s*\.\s*open\s*\(|\b(?:top|parent)\s*\.\s*location\b/, "warn", "flowlet-navigation", "Öffnet Fenster oder leitet die Seite um.", "Opens windows or redirects the page."],
  [/\blocation\s*(?:\.\s*href\s*)?=(?!=)|\blocation\s*\.\s*(?:assign|replace)\s*\(/, "warn", "flowlet-navigation", "Öffnet Fenster oder leitet die Seite um.", "Opens windows or redirects the page."],
  [/\bpostMessage\s*\(/, "info", "flowlet-postmessage", "Schickt selbst Nachrichten an die Seite (statt nur über das SDK).", "Sends messages to the page itself (not only through the SDK)."],
  [/\b(?:serviceWorker|SharedWorker|new\s+Worker)\b/, "warn", "flowlet-worker", "Startet Hintergrund-Skripte (Worker).", "Starts background scripts (workers)."],
  [/\bnavigator\s*\.\s*(?:geolocation|mediaDevices|clipboard|credentials|usb|bluetooth|serial)\b/, "warn", "flowlet-device", "Greift auf Standort, Kamera, Mikrofon, Zwischenablage oder Geräte zu.", "Uses location, camera, microphone, clipboard or devices."],
  [/type\s*=\s*\\?["']?password\b/i, "warn", "flowlet-password", "Fragt nach einem Passwort.", "Asks for a password."],
  [/\b_0x[0-9a-f]{4,}\b|(?:\\x[0-9a-f]{2}){40}/i, "warn", "flowlet-obfuscated", "Verschleierter Code – nicht prüfbar.", "Obfuscated code – can't be reviewed."],
];
// Trojan Source: overrides and isolates (left-to-right marks are common in translations).
const BIDI_OVERRIDE = /[\u202a-\u202e\u2066-\u2069]/;
const NETWORK_CALL = /\bfetch\s*\(|\bXMLHttpRequest\b|\bnew\s+(?:WebSocket|EventSource)\b|\bsendBeacon\s*\(/;

export async function scanFlowlet(zip: Buffer, at: string, add: Add) {
  let bundle: Awaited<ReturnType<typeof readBundle>>;
  try {
    bundle = await readBundle(zip);
  } catch (error) {
    const known = error instanceof BundleError ? error : null;
    return add("block", known?.code ?? "flowlet-invalid", at, known?.de ?? "Das Flowlet lässt sich nicht lesen.", known?.en ?? "The Flowlet can't be read.");
  }
  const analysis = analyzeBundle(bundle);
  const manifestAt = `${at}!${FLOWLET_MANIFEST}`;
  if (analysis.grants.length) add("info", "flowlet-grants", manifestAt, "Bittet um Berechtigungen", "Asks for grants", analysis.grants.join(", "));
  if (analysis.grants.some((g) => g === "records.update" || g === "records.create")) add("info", "flowlet-writes", manifestAt, "Kann Datensätze ändern oder erstellen.", "Can change or create records.");
  if (analysis.network.length) add("warn", "flowlet-network", manifestAt, "Will Daten mit diesen Adressen austauschen", "Wants to exchange data with these addresses", analysis.network.join(", "));
  const approved = new Set(bundle.manifest.grants.filter(isNetworkGrant).map((g) => new URL(networkOrigin(g)).hostname));

  for (const [path, bytes] of bundle.files) {
    const where = `${at}!${path}`;
    if (/\.wasm$/i.test(path)) add("warn", "flowlet-wasm", where, "Lädt WebAssembly – der Code ist nicht lesbar.", "Loads WebAssembly – the code can't be read.");
    if (!TEXT.test(path)) continue;
    const text = bytes.toString("utf8");
    if (text.includes("\u0000") || text.includes("\ufffd")) add("warn", "flowlet-encoding", where, "Textdatei ist kein sauberes UTF-8.", "Text file is not clean UTF-8.");
    if (BIDI_OVERRIDE.test(text)) add("block", "flowlet-bidi", where, "Unsichtbare Steuerzeichen für die Schreibrichtung – der Code sieht anders aus, als er ist.", "Invisible bidi control characters – the code looks different from what it is.");
    for (const hit of findSecrets(text)) add(hit.severity, `secret-${hit.kind}`, where, `Sieht aus wie Zugangsdaten (${hit.kind}) – vor dem Veröffentlichen entfernen`, `Looks like credentials (${hit.kind}) – remove before publishing`, hit.sample);
    for (const url of findUrls(text)) {
      if (!url.host || url.scheme === "data" || NAMESPACES.has(url.host)) continue;
      if (url.kind === "tracker") add("warn", "url-tracker", where, "Bekannter Tracking-Dienst", "Known tracking service", url.host);
      else if (!approved.has(url.host)) add("info", "flowlet-url", where, "Nennt Adressen, die nicht im Manifest stehen (der Rahmen kann sie nicht laden)", "Names addresses that are not in the manifest (the frame can't load them)", url.host);
    }
    if (!CODE.test(path)) continue;
    for (const [re, severity, code, de, en] of CODE_RULES) if (re.test(text)) add(severity, code, where, de, en);
    if (NETWORK_CALL.test(text) && !analysis.network.length)
      add("warn", "flowlet-network-undeclared", where, "Will ins Netz, ohne es im Manifest anzugeben (Flowplan sperrt das).", "Wants to reach the net without saying so in the manifest (Flowplan blocks it).");
    if (/<script[^>]+src\s*=\s*["']?(?:https?:)?\/\//i.test(text) || /\bimport\s*\(?\s*["'`]https?:/i.test(text))
      add("block", "flowlet-remote-code", where, "Lädt Code aus dem Netz – der ist nicht Teil der Prüfung.", "Loads code from the net – it is not part of the review.");
    if (text.split("\n").some((line) => line.length > 3000)) add("info", "flowlet-minified", where, "Sehr lange Zeilen (zusammengefasster Code) – schwer zu lesen.", "Very long lines (bundled code) – hard to read.");
  }
}
