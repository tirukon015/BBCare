import type { Metadata } from "next";
import { scenarioByKey } from "@bbcare/core";
import { getDictionary, localeOrDefault } from "@/i18n";
import { publicContactChannels } from "@/modules/support/contact";
import { getRouterModel } from "@/modules/router/service";
import { ContactHub } from "@/components/contact/contact-hub";
import { Breadcrumbs } from "@/components/site-cards";
import { Container } from "@/components/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(localeOrDefault((await params).locale)).contactHub.title };
}

/**
 * Human support contact hub. Channels come from admin settings; the router model, problem and
 * question arrive in the query string from the page the customer came from, so nothing is asked twice.
 */
export default async function ContactPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ model?: string; scenario?: string; step?: string; q?: string; via?: string }> }) {
  const locale = localeOrDefault((await params).locale);
  const t = getDictionary(locale);
  const sp = await searchParams;
  const [channels, router] = await Promise.all([
    publicContactChannels(locale),
    typeof sp.model === "string" && /^[a-z0-9-]{1,80}$/.test(sp.model) ? getRouterModel(sp.model) : Promise.resolve(null),
  ]);
  const scenario = typeof sp.scenario === "string" ? scenarioByKey(sp.scenario) : null;
  const context = {
    model: router ? { slug: router.slug, name: router.name, ecr: router.ecr } : null,
    mode: router ? ("mesh" as const) : null,
    scenario: scenario ? { key: scenario.key, title: locale === "ms" ? scenario.ms : scenario.en } : null,
    step: typeof sp.step === "string" && /^[a-z0-9_-]{1,40}$/i.test(sp.step) ? sp.step : null,
    question: typeof sp.q === "string" ? sp.q.slice(0, 300) : null,
  };
  const initial = sp.via === "whatsapp" || sp.via === "chat" || sp.via === "callback" ? sp.via : null;
  return (
    <Container className="max-w-2xl py-8">
      <Breadcrumbs items={[{ href: `/${locale}`, label: t.site.nav.home }, { label: t.contactHub.title }]} />
      <div className="mt-4">
        <ContactHub locale={locale} t={t} channels={channels} context={context} initial={initial} />
      </div>
    </Container>
  );
}
