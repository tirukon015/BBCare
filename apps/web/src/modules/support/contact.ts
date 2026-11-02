import "server-only";
import { z } from "zod";
import { decryptSecret, encryptSecret, redactSecrets, routerModelByEcr, scenarioByKey, scrubPersonalData } from "@bbcare/core";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { audit } from "@/modules/audit/service";
import type { StaffUser } from "@/modules/identity/service";
import type { SessionRow } from "./service";

/**
 * Human support contact hub: admin-editable contact settings, callback requests and the
 * availability signal for in-app human conversations. Contact details are encrypted at rest,
 * revealed only to authorized staff (audited) and purged by the retention job.
 */

export const CHANNEL_KINDS = ["link", "email", "phone"] as const;
export const channelSchema = z.object({
  key: z.string().regex(/^[a-z0-9_-]{2,30}$/),
  label_en: z.string().trim().min(1).max(60),
  label_ms: z.string().trim().min(1).max(60),
  kind: z.enum(CHANNEL_KINDS),
  // Links must be https; emails and phones are validated by kind.
  value: z.string().trim().min(3).max(300),
}).refine((c) => (c.kind === "link" ? /^https:\/\/[^\s]+$/.test(c.value) : c.kind === "email" ? z.email().safeParse(c.value).success : /^\+?[\d\s-]{8,20}$/.test(c.value)), { path: ["value"] });
export type OfficialChannel = z.infer<typeof channelSchema>;

export interface ContactSettings {
  whatsappNumber: string | null; showWhatsapp: boolean;
  shopeeUrl: string | null; showShopee: boolean;
  storeUrl: string | null; showStore: boolean;
  channels: OfficialChannel[];
  callbackEnabled: boolean; humanChatEnabled: boolean; humanAvailable: boolean;
  hoursEn: string | null; hoursMs: string | null; responseTimeEn: string | null; responseTimeMs: string | null;
  updatedAt: Date; updatedBy: string | null;
}

interface SettingsRow {
  whatsapp_number: string | null; show_whatsapp: boolean; shopee_url: string | null; show_shopee: boolean; store_url: string | null; show_store: boolean;
  channels: unknown; callback_enabled: boolean; human_chat_enabled: boolean; human_available: boolean;
  hours_en: string | null; hours_ms: string | null; response_time_en: string | null; response_time_ms: string | null; updated_at: Date; updated_by: string | null;
}

function toSettings(r: SettingsRow): ContactSettings {
  const channels = z.array(channelSchema).safeParse(r.channels);
  return {
    whatsappNumber: r.whatsapp_number, showWhatsapp: r.show_whatsapp, shopeeUrl: r.shopee_url, showShopee: r.show_shopee, storeUrl: r.store_url, showStore: r.show_store,
    channels: channels.success ? channels.data : [], callbackEnabled: r.callback_enabled, humanChatEnabled: r.human_chat_enabled, humanAvailable: r.human_available,
    hoursEn: r.hours_en, hoursMs: r.hours_ms, responseTimeEn: r.response_time_en, responseTimeMs: r.response_time_ms, updatedAt: r.updated_at, updatedBy: r.updated_by,
  };
}

export async function getContactSettings(): Promise<ContactSettings> {
  const [r] = await db()<(SettingsRow & { updated_by_name: string | null })[]>`
    SELECT s.*, u.display_name AS updated_by_name FROM support.contact_settings s LEFT JOIN identity.users u ON u.id = s.updated_by WHERE s.id = 1`;
  if (!r) throw new Error("contact settings row missing (migration 0008)");
  return { ...toSettings(r), updatedBy: r.updated_by_name };
}

/** What customer pages receive: only channels that are configured and switched on. Nothing private. */
export interface PublicContactChannels {
  whatsapp: string | null;
  shopeeUrl: string | null;
  storeUrl: string | null;
  channels: { key: string; label: string; kind: OfficialChannel["kind"]; href: string }[];
  callbackEnabled: boolean;
  humanChatEnabled: boolean;
  humanAvailable: boolean;
  hours: string | null;
  responseTime: string | null;
}

export async function publicContactChannels(locale: "en" | "ms"): Promise<PublicContactChannels> {
  const s = await getContactSettings().catch(() => null);
  if (!s) return { whatsapp: null, shopeeUrl: null, storeUrl: null, channels: [], callbackEnabled: false, humanChatEnabled: false, humanAvailable: false, hours: null, responseTime: null };
  const href = (c: OfficialChannel) => (c.kind === "email" ? `mailto:${c.value}` : c.kind === "phone" ? `tel:${c.value.replace(/[\s-]/g, "")}` : c.value);
  return {
    whatsapp: s.showWhatsapp ? s.whatsappNumber : null,
    shopeeUrl: s.showShopee ? s.shopeeUrl : null,
    storeUrl: s.showStore ? s.storeUrl : null,
    channels: s.channels.map((c) => ({ key: c.key, label: locale === "ms" ? c.label_ms : c.label_en, kind: c.kind, href: href(c) })),
    callbackEnabled: s.callbackEnabled,
    humanChatEnabled: s.humanChatEnabled,
    // Availability is a manual staff switch; it is never inferred, so it cannot claim someone is online when nobody is.
    humanAvailable: s.humanChatEnabled && s.humanAvailable,
    hours: (locale === "ms" ? s.hoursMs : s.hoursEn) || null,
    responseTime: (locale === "ms" ? s.responseTimeMs : s.responseTimeEn) || null,
  };
}

export const settingsInputSchema = z.object({
  whatsappNumber: z.string().trim().regex(/^(\+?[0-9][0-9\s-]{6,18})?$/),
  showWhatsapp: z.boolean(),
  shopeeUrl: z.string().trim().max(300).regex(/^(https:\/\/([a-z0-9-]+\.)*shopee\.com\.my\/\S*)?$/i),
  showShopee: z.boolean(),
  storeUrl: z.string().trim().max(300).regex(/^(https:\/\/\S+)?$/),
  showStore: z.boolean(),
  channels: z.array(channelSchema).max(12),
  callbackEnabled: z.boolean(),
  humanChatEnabled: z.boolean(),
  humanAvailable: z.boolean(),
  hoursEn: z.string().trim().max(200), hoursMs: z.string().trim().max(200),
  responseTimeEn: z.string().trim().max(200), responseTimeMs: z.string().trim().max(200),
});
export type SettingsInput = z.infer<typeof settingsInputSchema>;

export async function updateContactSettings(user: StaffUser, input: SettingsInput) {
  const sql = db();
  const whatsapp = input.whatsappNumber.replace(/[^\d]/g, "") || null;
  await sql.begin(async (tx) => {
    await tx`
      UPDATE support.contact_settings SET
        whatsapp_number = ${whatsapp}, show_whatsapp = ${input.showWhatsapp},
        shopee_url = ${input.shopeeUrl || null}, show_shopee = ${input.showShopee},
        store_url = ${input.storeUrl || null}, show_store = ${input.showStore},
        channels = ${tx.json(input.channels as never)},
        callback_enabled = ${input.callbackEnabled}, human_chat_enabled = ${input.humanChatEnabled}, human_available = ${input.humanAvailable},
        hours_en = ${input.hoursEn || null}, hours_ms = ${input.hoursMs || null},
        response_time_en = ${input.responseTimeEn || null}, response_time_ms = ${input.responseTimeMs || null},
        updated_by = ${user.id}
      WHERE id = 1`;
    await audit({ actorId: user.id, action: "support.settings.update", entityType: "contact_settings", entityId: "1",
      summary: { whatsapp: !!whatsapp, shopee: !!input.shopeeUrl, channels: input.channels.length, callback: input.callbackEnabled, humanChat: input.humanChatEnabled, humanAvailable: input.humanAvailable } }, tx);
  });
}

/** Staff toggle used from the queue page: "I am answering in-app conversations now". Audited like any setting. */
export async function setHumanAvailable(user: StaffUser, available: boolean) {
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`UPDATE support.contact_settings SET human_available = ${available}, updated_by = ${user.id} WHERE id = 1`;
    await audit({ actorId: user.id, action: "support.settings.availability", entityType: "contact_settings", entityId: "1", summary: { humanAvailable: available } }, tx);
  });
}

// ---------------------------------------------------------------------------
// Callback requests
// ---------------------------------------------------------------------------

export const CALLBACK_STATUSES = ["new", "assigned", "contacted", "resolved", "cancelled"] as const;
export type CallbackStatus = (typeof CALLBACK_STATUSES)[number];
export const PREFERRED_TIMES = ["anytime", "morning", "afternoon", "evening"] as const;

export interface CallbackInput {
  locale: "en" | "ms"; name: string; phone: string; preferredTime: (typeof PREFERRED_TIMES)[number]; description?: string;
  router?: { model: string; mode: "mesh" | "ap"; scenario: string } | null;
}

/** Store a callback request. Only name and phone are collected; free text has personal data and secrets removed. */
export async function createCallbackRequest(session: SessionRow | null, input: CallbackInput): Promise<{ id: string; reference: string; redacted: boolean }> {
  const key = env().BBCARE_ENCRYPTION_KEY;
  const sql = db();
  let modelId = session?.model_id ?? null;
  let mode: "mesh" | "ap" | null = null;
  let scenario: string | null = null;
  const routerDef = input.router ? routerModelByEcr(input.router.model) : null;
  const scenarioDef = input.router ? scenarioByKey(input.router.scenario) : null;
  if (input.router && routerDef && scenarioDef && scenarioDef.modes.includes(input.router.mode)) {
    const [m] = await sql<{ id: string }[]>`SELECT id FROM catalog.product_models WHERE ecr_code = ${routerDef.ecr}`;
    if (m) { modelId = m.id; mode = input.router.mode; scenario = scenarioDef.key; }
  } else if (input.router && routerDef) {
    const [m] = await sql<{ id: string }[]>`SELECT id FROM catalog.product_models WHERE ecr_code = ${routerDef.ecr}`;
    if (m) modelId = m.id;
  }
  const clean = input.description ? redactSecrets(scrubPersonalData(input.description.trim())) : null;
  const [row] = await sql<{ id: string; reference: string }[]>`
    INSERT INTO support.callback_requests (locale, session_id, model_id, support_mode, scenario_key, name_enc, phone_enc, preferred_time, description)
    VALUES (${input.locale}, ${session?.id ?? null}, ${modelId}, ${mode}, ${scenario}, ${encryptSecret(input.name.trim().slice(0, 120), key)},
            ${encryptSecret(input.phone.replace(/[^\d+]/g, "").slice(0, 20), key)}, ${input.preferredTime}, ${clean?.text.slice(0, 2000) || null})
    RETURNING id, reference`;
  await sql`INSERT INTO support.callback_events (callback_id, kind, data) VALUES (${row!.id}, 'created', ${sql.json({ via: session ? "chat" : "hub" })})`;
  return { id: row!.id, reference: row!.reference, redacted: !!clean?.redacted };
}

export async function listCallbacks(user: StaffUser, opts: { status?: string; mine?: boolean }) {
  const all = user.permissions.has("cases.read_all");
  const status = CALLBACK_STATUSES.includes(opts.status as CallbackStatus) ? opts.status! : null;
  return db()<{ id: string; reference: string; status: string; locale: string; preferred_time: string; created_at: Date; assigned: string | null; model: string | null; scenario_key: string | null; has_contact: boolean }[]>`
    SELECT c.id, c.reference, c.status, c.locale, c.preferred_time, c.created_at, u.display_name AS assigned, m.display_name AS model, c.scenario_key,
           (c.contact_purged_at IS NULL) AS has_contact
    FROM support.callback_requests c LEFT JOIN identity.users u ON u.id = c.assigned_to LEFT JOIN catalog.product_models m ON m.id = c.model_id
    WHERE (${status}::text IS NULL OR c.status = ${status})
      AND (${all} OR c.assigned_to = ${user.id} OR (c.assigned_to IS NULL AND c.status = 'new'))
      AND (NOT ${opts.mine ?? false} OR c.assigned_to = ${user.id})
    ORDER BY CASE c.status WHEN 'new' THEN 0 WHEN 'assigned' THEN 1 WHEN 'contacted' THEN 2 ELSE 3 END, c.created_at DESC
    LIMIT 200`;
}

async function canAccessCallback(user: StaffUser, id: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  if (user.permissions.has("cases.read_all")) return true;
  const [c] = await db()<{ ok: boolean }[]>`SELECT (assigned_to = ${user.id} OR (assigned_to IS NULL AND status = 'new')) AS ok FROM support.callback_requests WHERE id = ${id}`;
  return !!c?.ok;
}

export async function getCallback(user: StaffUser, id: string) {
  if (!(await canAccessCallback(user, id))) return null;
  const sql = db();
  const [c] = await sql<{
    id: string; reference: string; status: string; locale: string; preferred_time: string; description: string | null; created_at: Date; closed_at: Date | null;
    contact_purged_at: Date | null; assigned_to: string | null; assigned: string | null; model: string | null; ecr_code: string | null; support_mode: string | null; scenario_key: string | null;
  }[]>`
    SELECT c.id, c.reference, c.status, c.locale, c.preferred_time, c.description, c.created_at, c.closed_at, c.contact_purged_at, c.assigned_to, u.display_name AS assigned,
           m.display_name AS model, m.ecr_code, c.support_mode, c.scenario_key
    FROM support.callback_requests c LEFT JOIN identity.users u ON u.id = c.assigned_to LEFT JOIN catalog.product_models m ON m.id = c.model_id
    WHERE c.id = ${id}`;
  if (!c) return null;
  const events = await sql<{ at: Date; kind: string; data: Record<string, unknown>; actor: string | null }[]>`
    SELECT e.at, e.kind, e.data, u.display_name AS actor FROM support.callback_events e LEFT JOIN identity.users u ON u.id = e.actor_user_id
    WHERE e.callback_id = ${id} ORDER BY e.at`;
  return { ...c, scenario: c.scenario_key ? scenarioByKey(c.scenario_key) : null, events };
}

/** Decrypt the name and phone number for an authorized agent. Every reveal is audited and recorded on the request. */
export async function revealCallbackContact(user: StaffUser, id: string) {
  if (!(await canAccessCallback(user, id))) return null;
  const sql = db();
  const [c] = await sql<{ name_enc: string | null; phone_enc: string | null }[]>`SELECT name_enc, phone_enc FROM support.callback_requests WHERE id = ${id}`;
  if (!c || (!c.name_enc && !c.phone_enc)) return null;
  const key = env().BBCARE_ENCRYPTION_KEY;
  await sql.begin(async (tx) => {
    await tx`INSERT INTO support.callback_events (callback_id, actor_user_id, kind) VALUES (${id}, ${user.id}, 'contact_revealed')`;
    await audit({ actorId: user.id, action: "callbacks.contact_revealed", entityType: "callback", entityId: id }, tx);
  });
  return { name: c.name_enc ? decryptSecret(c.name_enc, key) : null, phone: c.phone_enc ? decryptSecret(c.phone_enc, key) : null };
}

export async function updateCallback(user: StaffUser, id: string, change: { status?: CallbackStatus; assignToMe?: boolean; note?: string }) {
  if (!(await canAccessCallback(user, id))) throw new Error("forbidden");
  const sql = db();
  await sql.begin(async (tx) => {
    if (change.assignToMe) {
      await tx`UPDATE support.callback_requests SET assigned_to = ${user.id}, status = CASE WHEN status = 'new' THEN 'assigned' ELSE status END WHERE id = ${id}`;
      await tx`INSERT INTO support.callback_events (callback_id, actor_user_id, kind, data) VALUES (${id}, ${user.id}, 'assigned', ${tx.json({ to: user.displayName })})`;
    }
    if (change.status) {
      const closed = change.status === "resolved" || change.status === "cancelled";
      await tx`UPDATE support.callback_requests SET status = ${change.status}, closed_at = ${closed ? new Date() : null} WHERE id = ${id}`;
      await tx`INSERT INTO support.callback_events (callback_id, actor_user_id, kind, data) VALUES (${id}, ${user.id}, 'status_changed', ${tx.json({ to: change.status })})`;
    }
    if (change.note) {
      const clean = redactSecrets(change.note.trim()).text.slice(0, 2000);
      await tx`INSERT INTO support.callback_events (callback_id, actor_user_id, kind, data) VALUES (${id}, ${user.id}, 'note', ${tx.json({ text: clean })})`;
    }
    await audit({ actorId: user.id, action: "callbacks.update", entityType: "callback", entityId: id, summary: { status: change.status, assigned: change.assignToMe, note: !!change.note } }, tx);
  });
}

export async function purgeCallbackContact(user: StaffUser, id: string) {
  if (!(await canAccessCallback(user, id))) throw new Error("forbidden");
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`UPDATE support.callback_requests SET name_enc = NULL, phone_enc = NULL, contact_purged_at = now() WHERE id = ${id}`;
    await tx`INSERT INTO support.callback_events (callback_id, actor_user_id, kind) VALUES (${id}, ${user.id}, 'contact_purged')`;
    await audit({ actorId: user.id, action: "callbacks.contact_purged", entityType: "callback", entityId: id }, tx);
  });
}

export async function callbackQueueCounts() {
  const [r] = await db()<{ open: number; new_count: number }[]>`
    SELECT count(*) FILTER (WHERE status IN ('new', 'assigned', 'contacted'))::int AS open, count(*) FILTER (WHERE status = 'new')::int AS new_count FROM support.callback_requests`;
  return { open: r?.open ?? 0, new: r?.new_count ?? 0 };
}
