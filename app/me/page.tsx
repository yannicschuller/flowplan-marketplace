import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { pageSession, pageT } from "@/lib/page";
import { userGrants } from "@/lib/grants";
import { hostOf } from "@/lib/instance";
import { findingsOf, mySubmissions, parseJsonColumn } from "@/lib/store";
import { sourceOf } from "@/lib/github-source";
import { fieldLabels, type AdminEdit } from "@/lib/edit-labels";
import { canTransition, statusLabel } from "@/lib/status";
import { kindLabel } from "@/lib/catalog";
import { counted, formatDate } from "@/lib/i18n";
import { KindIcon } from "@/components/kind-icon";
import { WithdrawButton } from "@/components/withdraw-button";
import { ProfileForm } from "@/components/profile-form";
import { Plus } from "@phosphor-icons/react/dist/ssr/Plus";
import { SignOut } from "@phosphor-icons/react/dist/ssr/SignOut";
import { Trash } from "@phosphor-icons/react/dist/ssr/Trash";
import type { VersionRow } from "@/lib/store";
import type { T } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await pageT();
  return { title: t("Meine Einreichungen", "My submissions"), robots: { index: false } };
}

// What the review team's message on a version means, by its status.
const messageLabel = (t: T, v: VersionRow) =>
  ({
    changes_requested: t("Bitte ändern – Nachricht vom Prüfteam:", "Please change – message from the review team:"),
    rejected: t("Abgelehnt – Begründung vom Prüfteam:", "Rejected – reason from the review team:"),
  })[v.status as string] ?? t("Nachricht vom Prüfteam:", "Message from the review team:");

export default async function MePage({ searchParams }: { searchParams: Promise<{ sent?: string; delete?: string; error?: string; disconnected?: string }> }) {
  const { t, locale } = await pageT();
  const session = await pageSession();
  if (!session) redirect("/login?next=/me");
  const sp = await searchParams;
  const sent = sp.sent;
  const confirmDelete = sp.delete === "1";
  const items = mySubmissions(session.user);
  const grants = userGrants(session.user.id);
  const listedCount = items.filter(({ template: x }) => x.published_version_id && !x.unpublished_at && !x.withdrawn_at).length;
  const versionCount = items.reduce((n, i) => n + i.versions.length, 0);
  return (
    <div className="me">
      <header className="page-head with-actions">
        <div>
          <h1>{t("Meine Einreichungen", "My submissions")}</h1>
          <p className="lede">
            {t("Angemeldet als", "Signed in as")} <strong>{session.user.name}</strong>
            {session.user.github_login ? ` · GitHub @${session.user.github_login}` : session.user.email ? ` · ${session.user.email}` : ""} ·{" "}
            <Link href={`/u/${session.user.handle}`}>{t("Dein Profil", "Your profile")}</Link>
          </p>
        </div>
        <div className="row">
          <Link href="/submit" className="button primary">
            <Plus size={15} weight="bold" aria-hidden="true" /> {t("Neue Vorlage", "New template")}
          </Link>
          <form action="/api/auth/logout" method="post">
            <button type="submit" className="button ghost">
              <SignOut size={15} aria-hidden="true" /> {t("Abmelden", "Sign out")}
            </button>
          </form>
        </div>
      </header>
      {!session.user.email && (
        <p className="notice">
          {t(
            "Dein Konto hat keine E-Mail-Adresse. Entscheidungen des Prüfteams – veröffentlicht, Änderungen nötig, abgelehnt oder vom Team zurückgezogen – findest du deshalb nur hier, jeweils mit der Nachricht des Teams.",
            "Your account has no e-mail address, so the review team's decisions – published, changes requested, rejected or taken down by the team – are shown only here, each with the team's message.",
          )}
        </p>
      )}
      {sent && (
        <p className="notice success" role="status">
          {t("Eingereicht! Wir melden uns, sobald wir es geprüft haben.", "Submitted! We'll get back to you once we've reviewed it.")}
        </p>
      )}
      {items.length === 0 ? (
        <div className="me-empty">
          <p>
            <strong>{t("Noch nichts eingereicht.", "Nothing submitted yet.")}</strong>{" "}
            {t(
              "Teile eine Vorlage, eine Ansicht oder ein Paket aus deinem Flowplan – nach der Prüfung erscheint sie im Marketplace.",
              "Share a template, view or package from your Flowplan – once reviewed, it appears in the marketplace.",
            )}
          </p>
          <Link href="/submit" className="button primary">
            <Plus size={15} weight="bold" aria-hidden="true" /> {t("Erste Vorlage einreichen", "Submit your first template")}
          </Link>
        </div>
      ) : (
        <ul className="submissions">
          {items.map(({ template, versions }) => {
            const listed = !!template.published_version_id && !template.unpublished_at && !template.withdrawn_at;
            const pending = versions.some((v) => ["submitted", "in_review", "changes_requested"].includes(v.status));
            return (
              <li key={template.id} className="submission">
                <div className="submission-head">
                  <span className="kind-badge">
                    <KindIcon kind={template.kind} size={14} />
                    {kindLabel(t, template.kind)}
                  </span>
                  <h2>{listed ? <Link href={`/t/${template.slug}`}>{versions.find((v) => v.id === template.published_version_id)?.title ?? versions[0].title}</Link> : versions[0].title}</h2>
                  {template.unpublished_at && <span className="status unpublished">{statusLabel(t, "unpublished")}</span>}
                  {template.withdrawn_at && <span className="status withdrawn">{statusLabel(t, "withdrawn")}</span>}
                  {listed && !pending && session.user.github_id && sourceOf(versions.find((v) => v.id === template.published_version_id)!) && (
                    <Link href={`/submit?template=${template.id}&github=1`} className="button small github-update">
                      {t("Aus GitHub aktualisieren", "Update from GitHub")}
                    </Link>
                  )}
                  {listed && !pending && (
                    <Link href={`/submit?template=${template.id}`} className="button small">
                      {t("Neue Version", "New version")}
                    </Link>
                  )}
                </div>
                {template.unpublished_at && (
                  <p className="review-message decision rejected">
                    <strong>
                      {statusLabel(t, "unpublished")} {t("am", "on")} {formatDate(locale, template.unpublished_at)}. {t("Grund:", "Reason:")}
                    </strong>{" "}
                    {template.unpublish_reason || t("(kein Grund angegeben)", "(no reason given)")}
                  </p>
                )}
                <ol className="version-list">
                  {versions.map((v) => {
                    const findings = findingsOf(v).filter((f) => f.level !== "info");
                    const source = sourceOf(v);
                    return (
                      <li key={v.id} id={`v-${v.id}`} className={sent === v.id ? "highlight" : ""}>
                        <div className="version-line">
                          <span className="version-meta">
                            <span>
                              {t("Version", "Version")} {v.number}
                            </span>
                            <span className={`status ${v.status}`}>{statusLabel(t, v.status)}</span>
                            <span className="muted">{formatDate(locale, v.updated_at)}</span>
                            {source && (
                              <a className="muted" href={source.releaseUrl} target="_blank" rel="noopener noreferrer">
                                GitHub {source.tag}
                              </a>
                            )}
                          </span>
                          <span className="version-actions">
                            {canTransition(v.status, v.status === "changes_requested" ? "resubmit" : "edit", "author") && (
                              <Link href={`/submit?edit=${v.id}`} className="button small">
                                {v.status === "changes_requested" ? t("Überarbeiten", "Revise") : t("Bearbeiten", "Edit")}
                              </Link>
                            )}
                            {canTransition(v.status, "withdraw", "author") && <WithdrawButton versionId={v.id} csrf={session.csrf} published={v.status === "published"} title={`${v.title} · ${t("Version", "Version")} ${v.number}`} />}
                          </span>
                        </div>
                        {v.review_message && (
                          <p className={`review-message decision ${v.status}`}>
                            <strong>{messageLabel(t, v)}</strong>
                            {v.decided_at ? <span className="muted"> ({formatDate(locale, v.decided_at)})</span> : null} {v.review_message}
                          </p>
                        )}
                        {parseJsonColumn<AdminEdit[]>(v.admin_edits, [])
                          .filter((e) => e.notify)
                          .map((e, i) => (
                            <p key={`edit-${i}`} className="review-message admin-edit">
                              <strong>{t("Vom Prüfteam angepasst:", "Adjusted by the review team:")}</strong> {fieldLabels(e.fields, locale)}
                              <span className="muted"> ({formatDate(locale, e.at)})</span>
                              {e.message ? ` – ${e.message}` : ""}
                            </p>
                          ))}
                        {findings.length > 0 && (
                          <ul className="findings compact">
                            {findings.map((f, i) => (
                              <li key={i} className={`finding ${f.level}`}>
                                {locale === "de" ? f.de : f.en}
                                {f.at && <code>{f.at}</code>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </li>
            );
          })}
        </ul>
      )}
      <section className="section me-card" aria-labelledby="name-title">
        <h2 id="name-title">{t("Name an deinen Vorlagen", "Name on your templates")}</h2>
        <p>{t("So erscheinst du als Autorin oder Autor bei deinen Vorlagen und auf deinem Profil.", "This is how you appear as the author of your templates and on your profile.")}</p>
        <ProfileForm name={session.user.name} csrf={session.csrf} />
      </section>
      {(grants.length > 0 || sp.disconnected) && (
        <section className="section me-card" id="connections" aria-labelledby="connections-title">
          <h2 id="connections-title">{t("Verbundene Flowplans", "Connected Flowplans")}</h2>
          <p>
            {t(
              "Aus diesen Flowplans kannst du direkt einreichen. Sie dürfen nur neue Vorlagen zur Prüfung schicken; jede Verbindung gilt für einen Browser und läuft von selbst ab.",
              "You can submit straight from these Flowplans. They may only send new templates for review; each connection is for one browser and runs out by itself.",
            )}
          </p>
          {sp.disconnected && (
            <p className="notice success" role="status">
              {t("Verbindung entfernt.", "Connection removed.")}
            </p>
          )}
          {grants.length > 0 && (
            <ul className="connections">
              {grants.map((g) => (
                <li key={g.id}>
                  <div>
                    <strong>{hostOf(g.origin)}</strong>
                    <span className="muted">
                      {t("Verbunden", "Connected")} {formatDate(locale, g.created_at)} · {g.last_used_at ? `${t("zuletzt benutzt", "last used")} ${formatDate(locale, g.last_used_at)}` : t("noch nicht benutzt", "not used yet")} · {t("läuft ab", "runs out")}{" "}
                      {formatDate(locale, g.expires_at)}
                    </span>
                  </div>
                  <form action={`/api/me/grants/${g.id}/revoke`} method="post">
                    <input type="hidden" name="csrf" value={session.csrf} />
                    <button type="submit" className="button small danger" aria-label={t(`Verbindung mit ${hostOf(g.origin)} entfernen`, `Remove the connection with ${hostOf(g.origin)}`)}>
                      {t("Entfernen", "Remove")}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <section className="section danger-zone" id="delete" aria-labelledby="delete-title">
        <h2 id="delete-title">{t("Konto löschen", "Delete account")}</h2>
        <p>
          {t(
            "Löscht dein Konto mit Name, E-Mail-Adresse bzw. GitHub-Verknüpfung und Anmeldungen, dazu alle deine Vorlagen mit allen Versionen, Paketen und Vorschaubildern. Veröffentlichte Vorlagen verschwinden sofort aus dem Marketplace. Kopien, die andere schon heruntergeladen haben, bleiben bei ihnen und dürfen nach ihrer Lizenz weiter genutzt werden.",
            "Deletes your account with its name, e-mail address or GitHub link and sign-ins, and all your templates with every version, package and preview image. Published templates disappear from the marketplace at once. Copies others have already downloaded stay with them and may still be used under their licence.",
          )}
        </p>
        {!confirmDelete ? (
          <Link href="/me?delete=1#delete" className="button danger">
            <Trash size={15} aria-hidden="true" /> {t("Konto löschen …", "Delete account …")}
          </Link>
        ) : (
          <form className="delete-confirm" action="/api/me/delete" method="post">
            <p className="notice error" role={sp.error ? "alert" : undefined}>
              {sp.error === "confirm"
                ? t("Das war nicht dein Handle. Nichts wurde gelöscht – gib ihn genau so ein, wie er unten steht.", "That wasn't your handle. Nothing was deleted – type it exactly as shown below.")
                : t(
                    `Das kann nicht rückgängig gemacht werden. Mit dem Konto löschst du ${counted(items.length, "Vorlage", "Vorlagen")} mit ${counted(versionCount, "Version", "Versionen")}, davon ${listedCount} veröffentlicht.`,
                    `This can't be undone. With the account you delete ${counted(items.length, "template", "templates")} with ${counted(versionCount, "version", "versions")}, ${listedCount} of them published.`,
                  )}
            </p>
            <input type="hidden" name="csrf" value={session.csrf} />
            <label className="field">
              <span>
                {t("Gib zur Bestätigung deinen Handle ein:", "Type your handle to confirm:")} <code>{session.user.handle}</code>
              </span>
              <input name="confirm" required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={60} autoFocus />
            </label>
            {session.user.email && (
              <p className="muted">{t(`Wir schicken eine Bestätigung an ${session.user.email}, danach ist die Adresse gelöscht.`, `We'll send a confirmation to ${session.user.email}; after that the address is deleted.`)}</p>
            )}
            <div className="row">
              <button type="submit" className="button danger-solid">
                <Trash size={15} aria-hidden="true" /> {t("Konto endgültig löschen", "Delete my account for good")}
              </button>
              <Link href="/me" className="button ghost">
                {t("Abbrechen", "Cancel")}
              </Link>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
