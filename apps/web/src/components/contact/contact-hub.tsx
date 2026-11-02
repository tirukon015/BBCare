"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowLeft, ChevronRight, Headset, MessageCircle, PhoneCall, ShoppingBag, Store, Link2, Mail, Phone } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { track } from "@/lib/client/analytics";
import type { PublicContactChannels } from "@/modules/support/contact";
import { cx, inputStyles } from "../ui";
import { HumanThread, parseThreads, readThreadsRaw, subscribeThreads } from "./human-thread";

/** Router and problem the customer already told BBCare about, so no channel asks for it again. */
export interface HubContext {
  model?: { slug: string; name: string; ecr: string } | null;
  mode?: "mesh" | "ap" | null;
  scenario?: { key: string; title: string } | null;
  step?: string | null;
  question?: string | null;
}

interface Props {
  locale: "en" | "ms";
  t: Dictionary;
  channels: PublicContactChannels;
  context?: HubContext | null;
  sessionId?: string | null;
  compact?: boolean;
  initial?: Option | null;
  onBack?: () => void;
}

type Option = "whatsapp" | "chat" | "callback";

/** The message WhatsApp opens with. Only what the customer already shared in BBCare; never contact details. */
export function whatsappMessage(t: Dictionary, ctx: HubContext | null | undefined): string {
  const p = t.contactHub.prefill;
  const lines = [p.greeting];
  if (ctx?.model) lines.push(`${p.router}: ${ctx.model.name} (${t.router.ecr} ${ctx.model.ecr})`);
  if (ctx?.scenario) lines.push(`${p.problem}: ${ctx.scenario.title}`);
  if (ctx?.step) lines.push(`${p.step}: ${ctx.step}`);
  if (ctx?.question) lines.push(`${p.question}: ${ctx.question.slice(0, 300)}`);
  lines.push(`(${p.from})`);
  return lines.join("\n");
}

export function whatsappHref(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export function ContactHub({ locale, t, channels, context, sessionId = null, compact = false, initial = null, onBack }: Props) {
  const h = t.contactHub;
  const [option, setOption] = useState<Option | null>(initial);
  // Conversations this browser started, so a customer can continue them; read from local storage without an effect.
  const rawThreads = useSyncExternalStore(subscribeThreads, readThreadsRaw, () => "[]");
  const threads = useMemo(() => parseThreads(rawThreads), [rawThreads]);

  const ctxLine = context?.model
    ? `${context.model.name} · ${t.router.ecr} ${context.model.ecr}${context.scenario ? ` · ${context.scenario.title}` : ""}${context.step ? ` · ${context.step}` : ""}`
    : null;
  const anyChannel = channels.whatsapp || channels.humanChatEnabled || channels.callbackEnabled || channels.shopeeUrl || channels.storeUrl || channels.channels.length > 0;

  const Header = (
    <div className="flex items-start gap-3">
      {onBack && !option ? <button type="button" onClick={onBack} aria-label={h.back} className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line hover:bg-sand"><ArrowLeft className="h-4 w-4" aria-hidden="true" /></button> : null}
      <div className="min-w-0">
        <h2 className={cx("font-bold text-ink", compact ? "text-base" : "text-2xl")} data-testid="contact-hub-title">{h.title}</h2>
        {!compact ? <p className="mt-1 text-sm text-ink-soft">{h.intro}</p> : null}
        <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-sand px-2.5 py-1 text-xs text-ink-soft"><Headset className="h-3.5 w-3.5 text-primary" aria-hidden="true" />{h.humanNote}</p>
        {ctxLine ? <p className="mt-2 text-xs text-ink-soft" data-testid="contact-hub-context"><span className="text-muted">{h.sharing}: </span><strong>{ctxLine}</strong></p> : null}
      </div>
    </div>
  );

  if (option) {
    return (
      <section className="space-y-4" data-testid={`contact-option-${option}`}>
        <button type="button" onClick={() => setOption(null)} className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-primary-dark hover:underline" data-testid="contact-hub-back"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{h.back}</button>
        {option === "whatsapp" && channels.whatsapp ? <WhatsAppPanel t={t} number={channels.whatsapp} context={context} /> : null}
        {option === "chat" ? <HumanThread locale={locale} t={t} channels={channels} context={context} sessionId={sessionId} threads={threads} /> : null}
        {option === "callback" ? <CallbackForm locale={locale} t={t} channels={channels} context={context} sessionId={sessionId} /> : null}
      </section>
    );
  }

  return (
    <section className="space-y-4" data-testid="contact-hub">
      {Header}
      {!anyChannel ? <p className="rounded-lg border border-line bg-sand px-4 py-3 text-sm text-ink-soft">{h.none}</p> : null}
      <ul className="grid gap-3">
        {channels.whatsapp ? (
          <li>
            <OptionCard icon={<MessageCircle className="h-6 w-6" aria-hidden="true" />} title={h.whatsapp.title} body={h.whatsapp.body} badge={h.recommended} tone="primary" testId="contact-whatsapp"
              onClick={() => { setOption("whatsapp"); track("contact_channel_selected", { channel: "whatsapp" }); }} />
          </li>
        ) : null}
        {channels.humanChatEnabled ? (
          <li>
            <OptionCard icon={<Headset className="h-6 w-6" aria-hidden="true" />} title={h.chat.title} body={h.chat.body} testId="contact-chat"
              status={{ ok: channels.humanAvailable, text: channels.humanAvailable ? h.chat.available : h.chat.unavailable }}
              badge={threads.length ? `${h.chat.yourThreads}: ${threads.length}` : undefined}
              onClick={() => { setOption("chat"); track("contact_channel_selected", { channel: "in_app" }); }} />
          </li>
        ) : null}
        {channels.callbackEnabled ? (
          <li>
            <OptionCard icon={<PhoneCall className="h-6 w-6" aria-hidden="true" />} title={h.callback.title} body={h.callback.body} testId="contact-callback"
              onClick={() => { setOption("callback"); track("contact_channel_selected", { channel: "callback" }); }} />
          </li>
        ) : null}
        {channels.shopeeUrl ? (
          <li>
            <ExternalCard icon={<ShoppingBag className="h-6 w-6" aria-hidden="true" />} title={h.shopee.title} body={h.shopee.body} cta={h.shopee.cta} href={channels.shopeeUrl} testId="contact-shopee" trackAs="shopee" />
          </li>
        ) : null}
        {channels.storeUrl ? (
          <li>
            <ExternalCard icon={<Store className="h-6 w-6" aria-hidden="true" />} title={h.store.title} body={h.store.body} cta={h.store.cta} href={channels.storeUrl} testId="contact-store" trackAs="store" />
          </li>
        ) : null}
      </ul>
      {channels.channels.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold text-ink">{h.other.title}</h3>
          <ul className="mt-2 flex flex-wrap gap-2" data-testid="contact-other-channels">
            {channels.channels.map((c) => (
              <li key={c.key}>
                <a href={c.href} target={c.kind === "link" ? "_blank" : undefined} rel={c.kind === "link" ? "noopener" : undefined} data-track="contact.channel" data-channel={c.key}
                  onClick={() => track("contact_channel_selected", { channel: "other", key: c.key })}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-medium text-ink hover:border-primary hover:text-primary-dark">
                  {c.kind === "email" ? <Mail className="h-4 w-4" aria-hidden="true" /> : c.kind === "phone" ? <Phone className="h-4 w-4" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}{c.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {channels.hours || channels.responseTime ? (
        <dl className="grid gap-2 rounded-lg border border-line bg-sand px-4 py-3 text-xs text-ink-soft sm:grid-cols-2" data-testid="contact-hours">
          {channels.hours ? <div><dt className="font-semibold text-ink">{h.hours}</dt><dd>{channels.hours}</dd></div> : null}
          {channels.responseTime ? <div><dt className="font-semibold text-ink">{h.responseTime}</dt><dd>{channels.responseTime}</dd></div> : null}
        </dl>
      ) : null}
    </section>
  );
}

function OptionCard({ icon, title, body, badge, status, tone, onClick, testId }: { icon: React.ReactNode; title: string; body: string; badge?: string; status?: { ok: boolean; text: string }; tone?: "primary"; onClick: () => void; testId: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId}
      className={cx("flex w-full items-center gap-4 rounded-[var(--radius-card)] border bg-white p-4 text-left shadow-[var(--shadow-card)] transition-colors hover:border-primary", tone === "primary" ? "border-primary ring-1 ring-primary/30" : "border-line")}>
      <span className={cx("flex h-12 w-12 shrink-0 items-center justify-center rounded-full", tone === "primary" ? "bg-primary text-white" : "bg-primary-soft text-primary")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-ink">{title}</span>{badge ? <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary-dark">{badge}</span> : null}</span>
        <span className="mt-0.5 block text-sm text-ink-soft">{body}</span>
        {status ? <span className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-ink-soft" data-testid={`${testId}-status`} data-available={status.ok ? "1" : "0"}><span className={cx("inline-block h-2 w-2 rounded-full", status.ok ? "bg-ok" : "bg-muted")} aria-hidden="true" />{status.text}</span> : null}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" />
    </button>
  );
}

function ExternalCard({ icon, title, body, cta, href, testId, trackAs }: { icon: React.ReactNode; title: string; body: string; cta: string; href: string; testId: string; trackAs: string }) {
  return (
    <a href={href} target="_blank" rel="noopener" data-testid={testId} data-track={`contact.${trackAs}`} onClick={() => track("contact_channel_selected", { channel: trackAs })}
      className="flex w-full items-center gap-4 rounded-[var(--radius-card)] border border-line bg-white p-4 text-left shadow-[var(--shadow-card)] transition-colors hover:border-primary">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-sm text-ink-soft">{body}</span>
        <span className="mt-1 block text-xs font-semibold text-primary-dark">{cta} ↗</span>
      </span>
    </a>
  );
}

function WhatsAppPanel({ t, number, context }: { t: Dictionary; number: string; context: HubContext | null | undefined }) {
  const h = t.contactHub;
  const text = whatsappMessage(t, context);
  const href = whatsappHref(number, text);
  return (
    <div className="space-y-4 rounded-[var(--radius-card)] border border-line bg-white p-5">
      <div>
        <h3 className="text-lg font-semibold text-ink">{h.whatsapp.title}</h3>
        <p className="mt-1 text-sm text-ink-soft">{h.whatsapp.body}</p>
        <p className="mt-2 text-sm"><span className="text-muted">{h.whatsapp.number}:</span> <span className="font-mono">+{number}</span> <span className="ml-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary-dark">{h.official}</span></p>
      </div>
      <pre className="whitespace-pre-wrap rounded-lg border border-line bg-sand px-3 py-2 text-xs text-ink-soft" data-testid="whatsapp-preview">{text}</pre>
      <a href={href} target="_blank" rel="noopener" data-testid="whatsapp-open" data-track="contact.whatsapp" onClick={() => track("contact_whatsapp_opened", { has_model: !!context?.model })}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 text-sm font-semibold text-white hover:opacity-90">
        <MessageCircle className="h-5 w-5" aria-hidden="true" />{h.whatsapp.cta}
      </a>
    </div>
  );
}

function CallbackForm({ locale, t, channels, context, sessionId }: { locale: "en" | "ms"; t: Dictionary; channels: PublicContactChannels; context: HubContext | null | undefined; sessionId: string | null }) {
  const h = t.contactHub.callback;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ reference: string } | null>(null);

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/public/callbacks", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionId, locale,
          name: String(f.get("name") ?? ""), phone: String(f.get("phone") ?? ""), preferredTime: String(f.get("preferredTime") ?? "anytime"),
          description: String(f.get("description") ?? "") || undefined, consent: f.get("consent") === "on",
          router: context?.model && context.mode && context.scenario ? { model: context.model.ecr, mode: context.mode, scenario: context.scenario.key } : null,
        }),
      });
      if (res.status === 429) throw new Error(t.support.rateLimited);
      if (res.status === 400) {
        const data = (await res.json()) as { fields?: string[] };
        throw new Error(data.fields?.includes("phone") ? h.invalidPhone : t.support.error);
      }
      if (!res.ok) throw new Error(t.support.error);
      const data = (await res.json()) as { reference: string };
      track("callback_requested", { has_model: !!context?.model, time: String(f.get("preferredTime") ?? "anytime") });
      setDone(data);
    } catch (e) { setError(e instanceof Error ? e.message : t.support.error); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="rounded-[var(--radius-card)] border border-primary-soft bg-primary-soft p-5" role="status" data-testid="callback-success">
        <p className="font-semibold text-primary-dark">{h.success} <span className="font-mono">{done.reference}</span></p>
        <p className="mt-1 text-sm text-primary-dark">{h.successNext}{channels.responseTime ? ` ${t.contactHub.responseTime}: ${channels.responseTime}.` : ""}</p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4 rounded-[var(--radius-card)] border border-line bg-white p-5" aria-labelledby="callback-title">
      <div><h3 id="callback-title" className="text-lg font-semibold text-ink">{h.title}</h3><p className="mt-1 text-sm text-ink-soft">{h.body}</p></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5"><label htmlFor="cb-name" className="text-sm font-medium">{h.name}</label><input id="cb-name" name="name" required maxLength={120} autoComplete="name" className={inputStyles} /></div>
        <div className="flex flex-col gap-1.5"><label htmlFor="cb-phone" className="text-sm font-medium">{h.phone}</label><input id="cb-phone" name="phone" required type="tel" inputMode="tel" autoComplete="tel" maxLength={20} className={inputStyles} aria-describedby="cb-phone-why" /></div>
      </div>
      <p id="cb-phone-why" className="text-xs text-muted">{h.phoneWhy}</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cb-time" className="text-sm font-medium">{h.time}</label>
        <select id="cb-time" name="preferredTime" className={inputStyles} defaultValue="anytime">
          {(["anytime", "morning", "afternoon", "evening"] as const).map((k) => <option key={k} value={k}>{h.times[k]}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cb-desc" className="text-sm font-medium">{h.description}</label>
        <textarea id="cb-desc" name="description" maxLength={2000} rows={3} className={inputStyles} defaultValue={context?.question ?? ""} />
        <p className="text-xs text-muted">{t.router.noSecrets}</p>
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" required className="mt-1 h-5 w-5" /><span>{h.consent} <Link href={`/${locale}/privacy`} className="text-primary underline">{t.nav.privacy}</Link></span></label>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60" data-testid="callback-submit">{h.submit}</button>
    </form>
  );
}
