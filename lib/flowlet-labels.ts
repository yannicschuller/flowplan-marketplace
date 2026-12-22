// The grants of a Flowlet in plain words (the same meaning as in Flowplan's
// approval box). For server and browser.
type T = (de: string, en: string) => string;
export const grantLabel = (t: T, grant: string) =>
  ({
    "records.read": t("Datensätze der Datenbanken lesen, die du verknüpfst", "Read records of the databases you connect"),
    "records.subscribe": t("Änderungen dieser Datensätze verfolgen", "Follow changes to these records"),
    "records.update": t("Datensätze in diesen Datenbanken ändern", "Change records in these databases"),
    "records.create": t("Datensätze in diesen Datenbanken erstellen", "Create records in these databases"),
    "page.read": t("Den Titel der Seite lesen, auf der es liegt", "Read the title of the page it is on"),
    "user.self": t("Deinen Namen sehen (freiwillig)", "See your name (optional)"),
    "workflow.trigger": t("Workflows mit seinen Ereignissen starten", "Start workflows with its events"),
    snapshot: t("Ein Standbild für veröffentlichte Seiten und Exporte liefern", "Provide a still picture for published pages and exports"),
    live: t("Kurze Nachrichten an andere senden, die es gerade offen haben", "Send short messages to others who have it open"),
  })[grant] ?? grant;
