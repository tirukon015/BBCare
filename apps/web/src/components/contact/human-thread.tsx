"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Dictionary } from "@/i18n";
import { track } from "@/lib/client/analytics";
import type { PublicContactChannels } from "@/modules/support/contact";
import type { HubContext } from "./contact-hub";
import { cx, inputStyles } from "../ui";

/**
 * In-app conversation with a human representative. It is a support case with the "in_app"
 * channel: the customer keeps the reference and follow-up code (saved in this browser), the team
 * answers from the admin case page, and the thread is readable again with both values.
 * It is a separate experience from the AI assistant and never shows AI output.
 */
export interface ThreadCreds { reference: string; code: string; subject: string; at: number }
interface CaseView { reference: string; status: string; updatedAt: string; customerNote: string | null; modelName: string | null; messages: { at: string; from: "customer" | "team"; text: string }[] }

const KEY = "bbcare.human_threads";
const EVENT = "bbcare:threads";
export function parseThreads(raw: string): ThreadCreds[] {
  try { const v = JSON.parse(raw) as ThreadCreds[]; return Array.isArray(v) ? v.slice(0, 5) : []; } catch { return []; }
}
export function readThreadsRaw(): string {
  try { return localStorage.getItem(KEY) ?? "[]"; } catch { return "[]"; }
}
export function subscribeThreads(cb: () => void): () => void {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => { window.removeEventListener("storage", cb); window.removeEventListener(EVENT, cb); };
}
export function saveThread(t: ThreadCreds) {
  try {
    localStorage.setItem(KEY, JSON.stringify([t, ...parseThreads(readThreadsRaw()).filter((x) => x.reference !== t.reference)].slice(0, 5)));
    window.dispatchEvent(new Event(EVENT));
  } catch { /* storage unavailable: the reference and code are shown once */ }
}

export function HumanThread({ locale, t, channels, context, sessionId, threads }: {
  locale: "en" | "ms"; t: Dictionary; channels: PublicContactChannels; context: HubContext | null | undefined; sessionId: string | null; threads: ThreadCreds[];
}) {
  const h = t.contactHub.chat;
  const [creds, setCreds] = useState<ThreadCreds | null>(null);
  const [view, setView] = useState<CaseView | null>(null);
  const [showCode, setShowCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fmt = (iso: string) => new Date(iso).toLocaleString(locale === "ms" ? "ms-MY" : "en-MY", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" });

  const load = useCallback(async (c: ThreadCreds) => {
    const res = await fetch("/api/public/cases/status", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference: c.reference, code: c.code }) });
    if (!res.ok) throw new Error(t.router.caseNotFound);
    setView((await res.json()) as CaseView);
  }, [t.router.caseNotFound]);

  // Poll gently while a thread is open so a staff reply appears without a reload.
  useEffect(() => {
    if (!creds) return;
    const id = setInterval(() => { load(creds).catch(() => {}); }, 20_000);
    return () => clearInterval(id);
  }, [creds, load]);

  async function open(c: ThreadCreds) {
    setBusy(true); setError(null);
    try { await load(c); setCreds(c); } catch (e) { setError(e instanceof Error ? e.message : t.support.error); } finally { setBusy(false); }
  }

  async function start(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const subject = String(f.get("subject") ?? "").trim() || context?.scenario?.title || context?.question?.slice(0, 120) || t.contactHub.chat.title;
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/public/cases", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionId, locale, name: String(f.get("name") ?? ""), channel: "in_app", contact: String(f.get("contact") ?? ""),
          subject, description: String(f.get("first") ?? "") || undefined, consent: f.get("consent") === "on",
          router: context?.model && context.mode && context.scenario ? { model: context.model.ecr, mode: context.mode, scenario: context.scenario.key, answers: {} } : null,
        }),
      });
      if (res.status === 429) throw new Error(t.support.rateLimited);
      if (!res.ok) throw new Error(t.support.error);
      const data = (await res.json()) as { reference: string; followUpCode: string };
      const c: ThreadCreds = { reference: data.reference, code: data.followUpCode, subject, at: Date.now() };
      saveThread(c); setShowCode(data.followUpCode);
      track("human_chat_started", { has_model: !!context?.model, available: channels.humanAvailable });
      await load(c); setCreds(c);
    } catch (e) { setError(e instanceof Error ? e.message : t.support.error); } finally { setBusy(false); }
  }

  async function send(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!creds) return;
    const form = ev.currentTarget;
    const text = String(new FormData(form).get("text") ?? "").trim();
    if (text.length < 2) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/public/cases/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference: creds.reference, code: creds.code, text }) });
      if (res.status === 429) throw new Error(t.support.rateLimited);
      if (!res.ok) throw new Error(t.support.error);
      form.reset();
      track("human_chat_message", {});
      await load(creds);
    } catch (e) { setError(e instanceof Error ? e.message : t.support.error); } finally { setBusy(false); }
  }

  const availability = (
    <p className="inline-flex items-center gap-1.5 text-xs text-ink-soft" data-testid="human-availability" data-available={channels.humanAvailable ? "1" : "0"}>
      <span className={cx("inline-block h-2 w-2 rounded-full", channels.humanAvailable ? "bg-ok" : "bg-muted")} aria-hidden="true" />{channels.humanAvailable ? h.available : h.unavailable}
    </p>
  );

  if (creds && view) {
    return (
      <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4" data-testid="human-thread">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="font-semibold text-ink">{h.title}</h3><p className="font-mono text-xs text-muted" data-testid="human-thread-ref">{view.reference}</p></div>
          <button type="button" onClick={() => { setCreds(null); setView(null); }} className="text-sm text-primary-dark underline">{h.newThread}</button>
        </div>
        {availability}
        {showCode ? (
          <p className="rounded-lg border border-primary-soft bg-primary-soft px-3 py-2 text-xs text-primary-dark" role="status" data-testid="human-thread-started">
            {h.started} <span className="font-mono">{view.reference}</span>. {h.keepCode} <span className="font-mono" data-testid="human-thread-code">{showCode}</span>
          </p>
        ) : null}
        <ol className="max-h-72 space-y-2 overflow-y-auto text-sm" aria-live="polite" data-testid="human-thread-log">
          {view.messages.map((m, i) => (
            <li key={i} className={cx("flex", m.from === "team" ? "justify-start" : "justify-end")}>
              <span className={cx("max-w-[85%] rounded-2xl px-3 py-2", m.from === "team" ? "rounded-bl-sm bg-primary-soft text-ink" : "rounded-br-sm bg-primary text-white")}>
                <span className={cx("block text-[11px]", m.from === "team" ? "text-ink-soft" : "text-white/80")}>{m.from === "team" ? h.teamLabel : t.support.you} · {fmt(m.at)}</span>{m.text}
              </span>
            </li>
          ))}
          {view.messages.every((m) => m.from === "customer") ? <li className="text-xs text-muted">{h.waiting}</li> : null}
        </ol>
        {view.status === "closed" ? <p className="text-sm text-muted">{h.closed}</p> : (
          <form onSubmit={send} className="flex gap-2">
            <label htmlFor="ht-text" className="sr-only">{h.placeholder}</label>
            <input id="ht-text" name="text" required minLength={2} maxLength={2000} placeholder={h.placeholder} autoComplete="off" className={inputStyles} data-testid="human-thread-input" />
            <button type="submit" disabled={busy} className="min-h-11 shrink-0 rounded-full bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60" data-testid="human-thread-send">{h.send}</button>
          </form>
        )}
        <p className="text-xs text-muted">{t.router.noSecrets}</p>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {threads.length > 0 ? (
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
          <h3 className="text-sm font-semibold text-ink">{h.yourThreads}</h3>
          <ul className="mt-2 divide-y divide-line text-sm">
            {threads.map((c) => (
              <li key={c.reference} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0"><span className="block truncate font-medium text-ink">{c.subject}</span><span className="font-mono text-xs text-muted">{c.reference}</span></span>
                <button type="button" onClick={() => open(c)} disabled={busy} className="min-h-9 shrink-0 rounded-full border border-line px-3 text-sm font-medium hover:border-primary" data-testid="human-thread-resume">{h.resume}</button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form onSubmit={start} className="space-y-4 rounded-[var(--radius-card)] border border-line bg-white p-5" aria-labelledby="ht-title">
        <div><h3 id="ht-title" className="text-lg font-semibold text-ink">{h.title}</h3><p className="mt-1 text-sm text-ink-soft">{h.body}</p></div>
        {availability}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5"><label htmlFor="ht-name" className="text-sm font-medium">{h.name}</label><input id="ht-name" name="name" required maxLength={120} autoComplete="name" className={inputStyles} /></div>
          <div className="flex flex-col gap-1.5"><label htmlFor="ht-contact" className="text-sm font-medium">{h.contactOptional}</label><input id="ht-contact" name="contact" maxLength={200} autoComplete="off" className={inputStyles} /></div>
        </div>
        <div className="flex flex-col gap-1.5"><label htmlFor="ht-subject" className="text-sm font-medium">{h.subject}</label><input id="ht-subject" name="subject" maxLength={200} defaultValue={context?.scenario?.title ?? ""} className={inputStyles} /></div>
        <div className="flex flex-col gap-1.5"><label htmlFor="ht-first" className="text-sm font-medium">{h.first}</label><textarea id="ht-first" name="first" required minLength={2} maxLength={2000} rows={3} defaultValue={context?.question ?? ""} className={inputStyles} /><p className="text-xs text-muted">{t.router.noSecrets}</p></div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" required className="mt-1 h-5 w-5" /><span>{h.consent} <Link href={`/${locale}/privacy`} className="text-primary underline">{t.nav.privacy}</Link></span></label>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60" data-testid="human-thread-start">{h.start}</button>
      </form>
    </div>
  );
}
