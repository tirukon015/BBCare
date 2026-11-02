import Image from "next/image";
import Link from "next/link";
import { getDictionary, localeOrDefault } from "@/i18n";
import { listRouterModels } from "@/modules/router/service";
import { listArticles } from "@/modules/knowledge/service";
import { RouterModelGrid } from "@/components/router/model-card";
import { OpenAssistantButton } from "@/components/assistant/router-context";
import { PRODUCT_ART } from "@/components/brand";
import { SearchForm } from "@/components/search-form";
import { EmptyState, GuideCard, IssueCard, ProductEntryCard, SectionHeader } from "@/components/site-cards";
import { ButtonLink, Container } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const locale = localeOrDefault((await params).locale);
  const t = getDictionary(locale);
  const s = t.site;
  // Catalogue and guides come from the published tables only; the page never depends on customer records.
  const [models, guides] = await Promise.all([listRouterModels(), listArticles({ locale, limit: 4 })]);
  const q = (term: string) => `/${locale}/search?q=${encodeURIComponent(term)}`;
  const issues = [...s.issues.router.slice(0, 4), ...s.issues.laptop.slice(0, 5)];
  return (
    <>
      {/* Hero: the BBTech design reference. Text and search on the left, the product scene on the right. */}
      <section className="hero-sky relative overflow-hidden border-b border-line">
        <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6">
          <Image src={PRODUCT_ART.heroScene} alt="" width={788} height={416} priority
            className="pointer-events-none absolute bottom-0 right-0 top-0 hidden h-full w-[52%] select-none object-contain object-right-bottom lg:block" aria-hidden="true" />
          <div className="relative z-10 max-w-xl py-10 sm:py-14 lg:min-h-[27rem] lg:py-16">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-primary-dark shadow-[var(--shadow-card)] ring-1 ring-white">
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 11.5V4.5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H6l-3 2.5Z" /></svg>
              {s.home.badge}
            </span>
            <h1 className="mt-4 text-4xl font-extrabold leading-[1.05] tracking-tight text-ink sm:text-5xl lg:text-6xl">
              {s.home.heading1}<br /><span className="text-gradient">{s.home.heading2}</span>
            </h1>
            <p className="mt-4 max-w-md text-base text-ink-soft sm:text-lg">{s.home.intro}</p>
            <div className="mt-6 max-w-xl"><SearchForm locale={locale} t={t} size="lg" /></div>
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
              <span className="font-medium">{s.home.popular}</span>
              {s.home.popularTerms.map((term) => <Link key={term} href={q(term)} data-track="home.popular_term" className="rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-ink-soft ring-1 ring-line hover:text-primary-dark hover:ring-primary">{term}</Link>)}
            </p>
          </div>
          <Image src={PRODUCT_ART.heroScene} alt="" width={788} height={416} className="mx-auto -mb-2 mt-2 h-auto w-full max-w-md lg:hidden" aria-hidden="true" />
        </div>
      </section>

      <Container className="mt-8 grid gap-4 md:grid-cols-2">
        <ProductEntryCard href={`/${locale}/laptops`} title={s.home.laptopTitle} body={s.home.laptopBody} kind="laptop" cta={s.nav.laptops} />
        <ProductEntryCard href={`/${locale}/routers`} title={s.home.routerTitle} body={s.home.routerBody} kind="router" cta={s.nav.routers} />
      </Container>

      <Container className="mt-12">
        <SectionHeader title={s.home.troubleshooting} href={`/${locale}/troubleshooting`} linkLabel={s.home.viewAll} />
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 xl:grid-cols-9" data-testid="popular-issues">
          {issues.map((i) => <li key={`${i.key}-${i.title}`}><IssueCard href={q(i.q)} title={i.title} iconKey={i.key} tile /></li>)}
        </ul>
      </Container>

      <Container className="mt-12">
        <SectionHeader title={s.home.latestGuides} href={`/${locale}/guides`} linkLabel={s.home.viewAll} />
        {guides.length === 0 ? <EmptyState title={s.home.noGuides} /> : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {guides.map((a, i) => <li key={a.id}><GuideCard a={a} locale={locale} t={t} index={i} kindLabel={s.article.kind[a.kind as keyof typeof s.article.kind] ?? a.kind} /></li>)}
          </ul>
        )}
      </Container>

      <Container className="mt-12">
        <SectionHeader id="routers" title={s.home.routersTitle} intro={s.home.routersIntro} href={`/${locale}/routers`} linkLabel={s.home.viewAll} />
        <RouterModelGrid models={models} locale={locale} t={t} />
      </Container>

      <Container className="mt-12 grid gap-4 md:grid-cols-2">
        <div className="rounded-[var(--radius-card)] border border-primary-soft bg-primary-soft p-6">
          <h2 className="text-lg font-bold text-ink">{s.home.aiTitle}</h2>
          <p className="mt-1 text-sm text-ink-soft">{s.home.aiBody}</p>
          <div className="mt-4"><OpenAssistantButton label={s.home.aiCta} testId="home-open-assistant" /></div>
        </div>
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-6 shadow-[var(--shadow-card)]">
          <h2 className="text-lg font-bold text-ink">{s.home.humanTitle}</h2>
          <p className="mt-1 text-sm text-ink-soft">{s.home.humanBody}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <ButtonLink href={`/${locale}/support/case`} variant="secondary" data-track="home.case">{s.nav.case}</ButtonLink>
            <ButtonLink href={`/${locale}/contact`} variant="secondary" data-track="home.contact">{s.home.humanCta}</ButtonLink>
          </div>
        </div>
      </Container>
    </>
  );
}
