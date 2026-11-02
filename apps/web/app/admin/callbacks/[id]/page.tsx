import { notFound, redirect } from "next/navigation";
import { assertPermission, requireStaff } from "@/modules/identity/service";
import { CALLBACK_STATUSES, getCallback, purgeCallbackContact, revealCallbackContact, updateCallback, type CallbackStatus } from "@/modules/support/contact";
import { AdminShell, StatusPill, adminButton, adminButtonSecondary, adminInput } from "@/components/admin-ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Callback request" };

const TIME_LABEL: Record<string, string> = { anytime: "Any time", morning: "Morning (9am to 12pm)", afternoon: "Afternoon (12pm to 5pm)", evening: "Evening (5pm to 8pm)" };

async function updateAction(form: FormData) {
  "use server";
  const user = await assertPermission("cases.write");
  const id = String(form.get("id"));
  const status = String(form.get("status") ?? "");
  await updateCallback(user, id, {
    status: status !== form.get("current_status") && CALLBACK_STATUSES.includes(status as CallbackStatus) ? (status as CallbackStatus) : undefined,
    assignToMe: form.get("assign") === "1",
    note: String(form.get("note") ?? "").trim() || undefined,
  });
  redirect(`/admin/callbacks/${id}`);
}

async function purgeAction(form: FormData) {
  "use server";
  const user = await assertPermission("cases.write");
  const id = String(form.get("id"));
  await purgeCallbackContact(user, id);
  redirect(`/admin/callbacks/${id}`);
}

export default async function CallbackPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ reveal?: string }> }) {
  const user = await requireStaff("cases.read_assigned");
  const { id } = await params;
  const sp = await searchParams;
  const canWrite = user.permissions.has("cases.write");
  // Reveal first so the audited "contact revealed" event is part of the history shown below.
  const reveal = sp.reveal === "1" && canWrite ? await revealCallbackContact(user, id) : null;
  const c = await getCallback(user, id);
  if (!c) notFound();
  const fmt = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
  return (
    <AdminShell user={user} title={`Callback ${c.reference}`}>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-4 lg:col-span-2">
          <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 text-sm" data-testid="callback-detail">
            <div className="flex flex-wrap items-center gap-2"><StatusPill status={c.status} /><span className="text-muted">{c.locale.toUpperCase()} · received {fmt(c.created_at)}</span></div>
            <dl className="mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-2">
              <div><dt className="text-muted">Preferred time</dt><dd>{TIME_LABEL[c.preferred_time] ?? c.preferred_time}</dd></div>
              <div><dt className="text-muted">Router</dt><dd>{c.model ? `${c.model} (${c.ecr_code})` : "Not given"}</dd></div>
              <div className="sm:col-span-2"><dt className="text-muted">Problem</dt><dd>{c.scenario ? (c.scenario.en) : "Not given"}{c.support_mode ? ` · ${c.support_mode === "mesh" ? "Mesh Connection" : "Access Point"}` : ""}</dd></div>
              <div className="sm:col-span-2"><dt className="text-muted">Customer description</dt><dd className="whitespace-pre-wrap">{c.description ?? "None"}</dd></div>
            </dl>
          </div>
          <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
            <h3 className="font-semibold">History</h3>
            <ol className="mt-2 space-y-1 text-sm">
              {c.events.map((e, i) => (
                <li key={i}><span className="text-muted">{fmt(e.at)}</span> · {e.kind.replace(/_/g, " ")}{e.actor ? ` by ${e.actor}` : ""}{e.kind === "note" ? `: ${String(e.data.text ?? "")}` : e.data.to ? ` → ${String(e.data.to)}` : ""}</li>
              ))}
            </ol>
          </div>
        </section>
        <aside className="space-y-4">
          <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 text-sm">
            <h3 className="font-semibold">Contact</h3>
            {c.contact_purged_at ? <p className="text-muted">Contact details removed.</p> : reveal ? (
              <dl className="mt-2 space-y-1" data-testid="callback-contact">
                <div><dt className="text-muted">Name</dt><dd>{reveal.name}</dd></div>
                <div><dt className="text-muted">Phone</dt><dd><a className="text-olive underline" href={`tel:${reveal.phone}`}>{reveal.phone}</a></dd></div>
              </dl>
            ) : canWrite ? (
              <a href={`/admin/callbacks/${c.id}?reveal=1`} className={`${adminButtonSecondary} mt-2`} data-testid="callback-reveal">Show contact details (logged)</a>
            ) : <p className="text-muted">Hidden.</p>}
            {canWrite && !c.contact_purged_at ? (
              <form action={purgeAction} className="mt-3"><input type="hidden" name="id" value={c.id} /><button className="text-sm text-danger underline">Remove contact details</button></form>
            ) : null}
            <p className="mt-3 text-xs text-muted">Contact details are encrypted and removed automatically after the request has been closed for the retention period.</p>
          </div>
          {canWrite ? (
            <form action={updateAction} className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4 text-sm" data-testid="callback-update">
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="current_status" value={c.status} />
              <h3 className="font-semibold">Update</h3>
              {c.assigned_to !== user.id ? <label className="flex items-center gap-2"><input type="checkbox" name="assign" value="1" /> Assign to me</label> : <p className="text-muted">Assigned to you.</p>}
              <label className="block">Status
                <select name="status" defaultValue={c.status} className={adminInput}>{CALLBACK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
              </label>
              <label className="block">Internal note
                <textarea name="note" rows={3} maxLength={2000} className={adminInput} />
              </label>
              <button className={adminButton} data-testid="callback-save">Save</button>
            </form>
          ) : null}
        </aside>
      </div>
    </AdminShell>
  );
}
