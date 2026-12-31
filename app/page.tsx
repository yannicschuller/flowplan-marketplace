import Link from "next/link";
import { pageT } from "@/lib/page";
import { counted, type T } from "@/lib/i18n";
import { categoryCounts, kindCounts, publicTemplates, templatesPage } from "@/lib/store";
import { CATEGORIES, KINDS, categoryLabel, kindLabel } from "@/lib/catalog";
import { Pager, pageLabel } from "@/components/pager";
import { TemplateCard } from "@/components/template-card";
import { Symbol3D } from "@/components/symbol";
import { KindIcon } from "@/components/kind-icon";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { SealCheck } from "@phosphor-icons/react/dist/ssr/SealCheck";

type Search = { q?: string; kind?: string; category?: string; sort?: string; lang?: string; official?: string; page?: string; account?: string };

export default async function Home({ searchParams }: { searchParams: Promise<Search> }) {
  const { t, locale } = await pageT();
  const sp = await searchParams;
  const kind = (KINDS as readonly string[]).includes(sp.kind ?? "") ? sp.kind : undefined;
  const category = (CATEGORIES as readonly string[]).includes(sp.category ?? "") ? sp.category : undefined;
  const q = (sp.q ?? "").slice(0, 100);
  const sort = ["newest", "popular", "title"].includes(sp.sort ?? "") ? sp.sort : "newest";
  // "Official only": the templates built into Flowplan (lib/official.ts).
  const official = sp.official === "1" ? "1" : undefined;
  const filtering = !!(q || kind || category || sp.sort || official);
  const officialCount = publicTemplates({ official: true, limit: 1 }).total;
  const kinds = new Map(kindCounts().map((k) => [k.kind, k.n]));
  const categories = new Map(categoryCounts().map((c) => [c.category, c.n]));
  const link = (change: Partial<Search>) => {
    const p = new URLSearchParams();
    const next = { q, kind, category, sort: sp.sort, official, ...change };
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/?${s}#browse` : "/#browse";
  };

  const results = filtering ? templatesPage({ q, kind, category, sort, official: !!official, locale }, sp.page) : null;
  const featured = filtering ? null : publicTemplates({ featured: true, limit: 6 }).rows;
  const newest = filtering ? null : publicTemplates({ sort: "newest", limit: 6 }).rows;
  const popular = filtering ? null : publicTemplates({ sort: "popular", limit: 6 }).rows;

  return (
    <>
      {sp.account === "deleted" && (
        <p className="notice success" role="status">
          {t("Dein Konto und deine Vorlagen sind gelöscht.", "Your account and your templates have been deleted.")}
        </p>
      )}
      <section className="hero">
        <span className="planes" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <p className="eyebrow">Flowplan Marketplace</p>
        <h1>
          {t("Vorlagen, die andere", "Templates others have")} <em>{t("schon ausprobiert haben.", "already tried out.")}</em>
        </h1>
        <p className="lede">
          {t(
            "Dokumente, Datenbanken, Workflows, Whiteboards und Erscheinungsbilder für Flowplan – geteilt von der Community, vor der Veröffentlichung geprüft. Mit einem Klick in deiner eigenen Instanz.",
            "Documents, databases, workflows, whiteboards and looks for Flowplan – shared by the community, reviewed before they go live. One click and they're in your own instance.",
          )}
        </p>
        <form className="search" action="/#browse" method="get" role="search">
          <MagnifyingGlass size={18} aria-hidden="true" />
          <input type="search" name="q" defaultValue={q} placeholder={t("Vorlagen suchen …", "Search templates …")} aria-label={t("Vorlagen suchen", "Search templates")} maxLength={100} />
          {kind && <input type="hidden" name="kind" value={kind} />}
          {category && <input type="hidden" name="category" value={category} />}
          {sp.sort && <input type="hidden" name="sort" value={sort} />}
          {official && <input type="hidden" name="official" value={official} />}
          <button type="submit" className="button primary">
            {t("Suchen", "Search")}
          </button>
        </form>
      </section>

      <section id="browse" className="browse">
        <div className="filters">
          <nav className="chips" aria-label={t("Art", "Kind")}>
            <Link href={link({ kind: undefined })} className={`chip${!kind ? " active" : ""}`} aria-current={!kind || undefined}>
              {t("Alle", "All")}
            </Link>
            {KINDS.map((k) => (
              <Link key={k} href={link({ kind: kind === k ? undefined : k })} className={`chip${kind === k ? " active" : ""}`} aria-current={kind === k || undefined}>
                <KindIcon kind={k} size={15} />
                {kindLabel(t, k)}
                <Count n={kinds.get(k) ?? 0} className="chip-count" t={t} />
              </Link>
            ))}
          </nav>
          {officialCount > 0 && (
            <Link href={link({ official: official ? undefined : "1" })} className={`chip chip-official${official ? " active" : ""}`} aria-current={!!official || undefined}>
              <SealCheck size={15} weight="fill" aria-hidden="true" />
              {t("Nur offizielle", "Official only")}
              <Count n={officialCount} className="chip-count" t={t} />
            </Link>
          )}
        </div>

        {results ? (
          <>
            <div className="results-head">
              <h2>
                {t(counted(results.total, "Vorlage", "Vorlagen"), counted(results.total, "template", "templates"))}
                {category && <span className="muted"> · {categoryLabel(t, category)}</span>}
                {results.pages > 1 && <span className="muted"> · {pageLabel(t, results.page, results.pages)}</span>}
              </h2>
              <div className="sort" role="group" aria-label={t("Reihenfolge", "Order")}>
                {(["newest", "popular", "title"] as const).map((s) => (
                  <Link key={s} href={link({ sort: s })} className={sort === s ? "active" : ""} aria-current={sort === s || undefined}>
                    {{ newest: t("Neueste", "Newest"), popular: t("Beliebt", "Popular"), title: t("A–Z", "A–Z") }[s]}
                  </Link>
                ))}
                <Link href="/#browse" className="reset">
                  {t("Filter zurücksetzen", "Clear filters")}
                </Link>
              </div>
            </div>
            {results.rows.length ? (
              <div className="grid">
                {results.rows.map((row) => (
                  <TemplateCard key={row.t_id} row={row} locale={locale} />
                ))}
              </div>
            ) : (
              <p className="empty">{q ? t("Nichts gefunden. Versuch es mit einem anderen Wort.", "Nothing found. Try another word.") : t("Keine Vorlagen mit diesen Filtern.", "No templates with these filters.")}</p>
            )}
            <Pager page={results.page} pages={results.pages} href={(n) => link({ page: n > 1 ? String(n) : undefined })} t={t} />
          </>
        ) : (
          <>
            {!!featured?.length && (
              <Section title={t("Empfohlen", "Featured")} more={link({ sort: "popular" })} moreLabel={t("Alle beliebten", "All popular")}>
                {featured.map((row) => (
                  <TemplateCard key={row.t_id} row={row} locale={locale} />
                ))}
              </Section>
            )}
            <Section title={t("Neu im Marketplace", "New in the marketplace")} more={link({ sort: "newest" })} moreLabel={t("Alle neuen", "All new")}>
              {newest!.map((row) => (
                <TemplateCard key={row.t_id} row={row} locale={locale} />
              ))}
            </Section>
            <section className="section">
              <div className="section-head">
                <h2>{t("Kategorien", "Categories")}</h2>
              </div>
              <div className="categories">
                {CATEGORIES.map((c) => (
                  <Link key={c} href={link({ category: c })} className="category">
                    <span>{categoryLabel(t, c)}</span>
                    <Count n={categories.get(c) ?? 0} className="muted" t={t} />
                  </Link>
                ))}
              </div>
            </section>
            <Section title={t("Beliebt", "Popular")} more={link({ sort: "popular" })} moreLabel={t("Mehr", "More")}>
              {popular!.map((row) => (
                <TemplateCard key={row.t_id} row={row} locale={locale} />
              ))}
            </Section>
            <section className="section faq" aria-labelledby="faq-title">
              <div className="section-head">
                <p className="eyebrow">{t("Gut zu wissen", "Good to know")}</p>
                <h2 id="faq-title">{t("So funktioniert der Marketplace", "How the marketplace works")}</h2>
              </div>
              <div className="faq-list">
                <details>
                  <summary>{t("Wie kommt eine Vorlage in mein Flowplan?", "How does a template get into my Flowplan?")}</summary>
                  <p>
                    {t(
                      "Mit „In Flowplan öffnen“ auf der Seite der Vorlage, oder du lädst die Datei herunter und importierst sie. Vorlagen gehen direkt aus deinem Browser in deine Instanz – der Marketplace erfährt ihre Adresse nie.",
                      'With "Open in Flowplan" on the template\'s page, or download the file and import it. Templates go straight from your browser to your instance – the marketplace never learns its address.',
                    )}
                  </p>
                </details>
                <details>
                  <summary>{t("Wer prüft die Vorlagen?", "Who reviews the templates?")}</summary>
                  <p>
                    {t(
                      "Jede Einreichung wird geprüft, bevor sie erscheint – automatisch beim Hochladen und danach von Menschen. Fällt dir trotzdem etwas auf, melde die Vorlage auf ihrer Seite.",
                      "Every submission is reviewed before it appears – automatically on upload and then by people. If something still looks wrong, report the template on its page.",
                    )}
                  </p>
                </details>
                <details>
                  <summary>{t("Sind Workflows sicher?", "Are workflows safe?")}</summary>
                  <p>
                    {t(
                      "Ein Workflow kommt pausiert an, ohne Zugangsdaten – du prüfst und aktivierst ihn selbst. Seine Seite zeigt vorher den Ablauf und welche externen Dienste, KI-Schritte oder E-Mails er nutzt.",
                      "A workflow arrives paused, without credentials – you review and activate it yourself. Its page shows the flow first, and which external services, AI steps or e-mails it uses.",
                    )}
                  </p>
                </details>
                <details>
                  <summary>{t("Brauche ich ein Konto?", "Do I need an account?")}</summary>
                  <p>
                    {t(
                      "Zum Stöbern und Importieren nicht – nur zum Einreichen. Ohne Passwort: mit GitHub oder einem Link per E-Mail.",
                      "Not to browse and import – only to submit. No password: with GitHub or a link by e-mail.",
                    )}
                  </p>
                </details>
              </div>
            </section>
            <section className="section share">
              <Symbol3D name="package" size={88} />
              <h2>{t("Teile deine Vorlage", "Share your template")}</h2>
              <p>
                {t(
                  "In Flowplan: Vorlagenmenü → „Im Marketplace veröffentlichen…“. Oder lade eine .flowplan-template-Datei hoch. Wir prüfen jede Einreichung, bevor sie erscheint.",
                  'In Flowplan: template menu → "Publish in the marketplace…". Or upload a .flowplan-template file. We review every submission before it appears.',
                )}
              </p>
              <Link href="/submit" className="button light big">
                {t("Vorlage einreichen", "Submit a template")}
              </Link>
            </section>
          </>
        )}
      </section>
    </>
  );
}

// The number behind a filter; screen readers hear what it counts.
function Count({ n, className, t }: { n: number; className: string; t: T }) {
  return (
    <span className={className}>
      {n}
      <span className="visually-hidden"> {n === 1 ? t("Vorlage", "template") : t("Vorlagen", "templates")}</span>
    </span>
  );
}

function Section({ title, more, moreLabel, children }: { title: string; more: string; moreLabel: string; children: React.ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        <Link href={more}>{moreLabel} →</Link>
      </div>
      <div className="grid">{children}</div>
    </section>
  );
}
