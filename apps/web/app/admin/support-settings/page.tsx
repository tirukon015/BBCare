import { redirect } from "next/navigation";
import { assertPermission, requireStaff } from "@/modules/identity/service";
import { CHANNEL_KINDS, getContactSettings, settingsInputSchema, updateContactSettings } from "@/modules/support/contact";
import { AdminShell, adminButton, adminInput } from "@/components/admin-ui";
import { Notice } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contact settings" };

const CHANNEL_ROWS = 6;

async function saveAction(form: FormData) {
  "use server";
  const user = await assertPermission("support.settings.write");
  const bool = (k: string) => form.get(k) === "on";
  const str = (k: string) => String(form.get(k) ?? "");
  const channels = [];
  for (let i = 0; i < CHANNEL_ROWS; i++) {
    const label_en = str(`ch_label_en_${i}`).trim();
    const value = str(`ch_value_${i}`).trim();
    if (!label_en && !value) continue;
    channels.push({
      key: (str(`ch_key_${i}`).trim() || label_en).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || `channel-${i}`,
      label_en, label_ms: str(`ch_label_ms_${i}`).trim() || label_en, kind: str(`ch_kind_${i}`), value,
    });
  }
  const parsed = settingsInputSchema.safeParse({
    whatsappNumber: str("whatsappNumber"), showWhatsapp: bool("showWhatsapp"),
    shopeeUrl: str("shopeeUrl"), showShopee: bool("showShopee"),
    storeUrl: str("storeUrl"), showStore: bool("showStore"),
    channels,
    callbackEnabled: bool("callbackEnabled"), humanChatEnabled: bool("humanChatEnabled"), humanAvailable: bool("humanAvailable"),
    hoursEn: str("hoursEn"), hoursMs: str("hoursMs"), responseTimeEn: str("responseTimeEn"), responseTimeMs: str("responseTimeMs"),
  });
  if (!parsed.success) redirect(`/admin/support-settings?e=${encodeURIComponent(parsed.error.issues.map((i) => i.path.join(".")).slice(0, 4).join(","))}`);
  await updateContactSettings(user, parsed.data);
  redirect("/admin/support-settings?ok=1");
}

export default async function SupportSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const user = await requireStaff("support.settings.write");
  const s = await getContactSettings();
  const sp = await searchParams;
  const rows = Array.from({ length: CHANNEL_ROWS }, (_, i) => s.channels[i] ?? null);
  return (
    <AdminShell user={user} title="Contact settings">
      <div className="mb-4 space-y-2 text-sm">
        <Notice role="note">What customers see under &quot;Talk to a person&quot;. Only configured and visible channels are shown. Do not enter a destination you have not verified: an empty field hides that option. &quot;Representative available now&quot; is a manual switch and is the only thing that shows a person as online.</Notice>
        {sp.ok ? <Notice tone="olive" role="status">Saved.</Notice> : null}
        {sp.e ? <Notice tone="danger" role="alert">Please check: {sp.e}</Notice> : null}
      </div>
      <form action={saveAction} className="grid max-w-4xl gap-6 text-sm" data-testid="contact-settings-form">
        <section className="grid gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">WhatsApp</h2>
          <label className="block">Official WhatsApp number (country code, digits only)
            <input name="whatsappNumber" defaultValue={s.whatsappNumber ?? ""} placeholder="601128882250" className={adminInput} />
          </label>
          <label className="flex items-center gap-2 self-end"><input type="checkbox" name="showWhatsapp" defaultChecked={s.showWhatsapp} /> Show WhatsApp to customers</label>
        </section>

        <section className="grid gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Shopee and store</h2>
          <label className="block">Shopee destination (https://shopee.com.my/...)
            <input name="shopeeUrl" defaultValue={s.shopeeUrl ?? ""} className={adminInput} />
          </label>
          <label className="flex items-center gap-2 self-end"><input type="checkbox" name="showShopee" defaultChecked={s.showShopee} /> Show Shopee support</label>
          <label className="block">BBTech.shop store URL (https://...)
            <input name="storeUrl" defaultValue={s.storeUrl ?? ""} className={adminInput} />
          </label>
          <label className="flex items-center gap-2 self-end"><input type="checkbox" name="showStore" defaultChecked={s.showStore} /> Show store link</label>
        </section>

        <section className="grid gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
          <h2 className="font-semibold">In-app human chat and callbacks</h2>
          <label className="flex items-center gap-2"><input type="checkbox" name="humanChatEnabled" defaultChecked={s.humanChatEnabled} /> Offer in-app conversations with a representative</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="humanAvailable" defaultChecked={s.humanAvailable} data-testid="setting-human-available" /> Representative available now (switch off when nobody is answering)</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="callbackEnabled" defaultChecked={s.callbackEnabled} /> Offer callback requests</label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">Support hours (English)<input name="hoursEn" defaultValue={s.hoursEn ?? ""} maxLength={200} placeholder="Monday to Saturday, 10am to 7pm" className={adminInput} /></label>
            <label className="block">Waktu sokongan (Malay)<input name="hoursMs" defaultValue={s.hoursMs ?? ""} maxLength={200} className={adminInput} /></label>
            <label className="block">Expected response time (English)<input name="responseTimeEn" defaultValue={s.responseTimeEn ?? ""} maxLength={200} placeholder="Leave empty unless BBTech commits to one" className={adminInput} /></label>
            <label className="block">Jangkaan masa respons (Malay)<input name="responseTimeMs" defaultValue={s.responseTimeMs ?? ""} maxLength={200} className={adminInput} /></label>
          </div>
          <p className="text-xs text-muted">Customers are told &quot;a representative will contact you soon&quot;. A specific response time is shown only when it is filled in here.</p>
        </section>

        <section className="rounded-[var(--radius-card)] border border-line bg-white p-4">
          <h2 className="font-semibold">Other official channels</h2>
          <p className="mb-3 text-xs text-muted">Links must be https. Leave a row empty to remove it. Nothing is shown unless it is entered here.</p>
          <div className="space-y-2">
            {rows.map((c, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_8rem_2fr]" data-testid="channel-row">
                <input name={`ch_key_${i}`} defaultValue={c?.key ?? ""} placeholder="key (facebook)" className={adminInput} aria-label={`Channel ${i + 1} key`} />
                <input name={`ch_label_en_${i}`} defaultValue={c?.label_en ?? ""} placeholder="Label (English)" className={adminInput} aria-label={`Channel ${i + 1} label English`} />
                <input name={`ch_label_ms_${i}`} defaultValue={c?.label_ms ?? ""} placeholder="Label (Malay)" className={adminInput} aria-label={`Channel ${i + 1} label Malay`} />
                <select name={`ch_kind_${i}`} defaultValue={c?.kind ?? "link"} className={adminInput} aria-label={`Channel ${i + 1} kind`}>{CHANNEL_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</select>
                <input name={`ch_value_${i}`} defaultValue={c?.value ?? ""} placeholder="https://... or address or number" className={adminInput} aria-label={`Channel ${i + 1} value`} />
              </div>
            ))}
          </div>
        </section>
        <div className="flex items-center gap-3">
          <button className={adminButton} data-testid="contact-settings-save">Save settings</button>
          <span className="text-xs text-muted">Last updated {s.updatedAt.toISOString().slice(0, 16).replace("T", " ")}{s.updatedBy ? ` by ${s.updatedBy}` : ""}</span>
        </div>
      </form>
    </AdminShell>
  );
}
