import Link from "next/link";
import { redirect } from "next/navigation";
import { assertPermission, requireStaff } from "@/modules/identity/service";
import { CALLBACK_STATUSES, callbackQueueCounts, getContactSettings, listCallbacks, setHumanAvailable } from "@/modules/support/contact";
import { listCases } from "@/modules/support/admin";
import { AdminShell, Stat, StatusPill, Table, Td, adminButton, adminButtonSecondary } from "@/components/admin-ui";
import { Notice } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Human support queue" };

const TIME_LABEL: Record<string, string> = { anytime: "Any time", morning: "Morning", afternoon: "Afternoon", evening: "Evening" };

async function availabilityAction(form: FormData) {
  "use server";
  const user = await assertPermission("cases.write");
  await setHumanAvailable(user, form.get("available") === "1");
  redirect("/admin/callbacks");
}

/** Callback requests and in-app conversations in one queue, with the manual "available now" switch. */
export default async function CallbacksPage({ searchParams }: { searchParams: Promise<{ status?: string; mine?: string }> }) {
  const user = await requireStaff("cases.read_assigned");
  const sp = await searchParams;
  const [callbacks, chats, counts, settings] = await Promise.all([
    listCallbacks(user, { status: sp.status, mine: sp.mine === "1" }),
    listCases(user, { status: undefined, mine: false, channel: "in_app" }),
    callbackQueueCounts(),
    getContactSettings(),
  ]);
  const fmt = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
  const canWrite = user.permissions.has("cases.write");
  return (
    <AdminShell user={user} title="Human support queue">
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Open callback requests" value={counts.open} hint={`${counts.new} new`} />
        <Stat label="Open in-app conversations" value={chats.filter((c) => !["resolved", "closed"].includes(c.status)).length} />
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 text-sm" data-testid="availability-panel">
          <p className="text-xs uppercase tracking-wide text-muted">Representative available now</p>
          <p className="mt-1 font-semibold" data-testid="availability-state">{settings.humanAvailable ? "Shown as available" : "Shown as not available"}</p>
          {canWrite ? (
            <form action={availabilityAction} className="mt-2">
              <input type="hidden" name="available" value={settings.humanAvailable ? "0" : "1"} />
              <button className={settings.humanAvailable ? adminButtonSecondary : adminButton} data-testid="availability-toggle">{settings.humanAvailable ? "I am no longer available" : "I am available now"}</button>
            </form>
          ) : null}
          <p className="mt-2 text-xs text-muted">Customers see &quot;available&quot; only while this is on. Switch it off when nobody is answering.</p>
        </div>
      </div>
      {!settings.callbackEnabled && !settings.humanChatEnabled ? <div className="mb-4"><Notice tone="warn" role="note">Callbacks and in-app chat are switched off in Contact settings; customers currently see neither option.</Notice></div> : null}

      <h2 className="mb-2 font-semibold">Callback requests</h2>
      <nav className="mb-3 flex flex-wrap gap-2 text-sm" aria-label="Filter callbacks">
        <Link href="/admin/callbacks" className="rounded-full border border-line bg-white px-3 py-2">All</Link>
        <Link href="/admin/callbacks?mine=1" className="rounded-full border border-line bg-white px-3 py-2">Assigned to me</Link>
        {CALLBACK_STATUSES.map((s) => <Link key={s} href={`/admin/callbacks?status=${s}`} className="rounded-full border border-line bg-white px-3 py-2">{s}</Link>)}
      </nav>
      <Table head={["Reference", "Router", "Problem", "Preferred time", "Lang", "Status", "Assigned", "Received"]} empty={callbacks.length === 0}>
        {callbacks.map((c) => (
          <tr key={c.id} data-testid="callback-row">
            <Td><Link className="font-mono text-olive underline" href={`/admin/callbacks/${c.id}`}>{c.reference}</Link></Td>
            <Td>{c.model ?? "-"}</Td>
            <Td>{c.scenario_key?.replace(/_/g, " ") ?? "-"}</Td>
            <Td>{TIME_LABEL[c.preferred_time] ?? c.preferred_time}</Td>
            <Td>{c.locale.toUpperCase()}</Td>
            <Td><StatusPill status={c.status} /></Td>
            <Td>{c.assigned ?? "-"}</Td>
            <Td>{fmt(c.created_at)}</Td>
          </tr>
        ))}
      </Table>

      <h2 className="mb-2 mt-8 font-semibold">In-app conversations</h2>
      <p className="mb-3 text-xs text-muted">Each conversation is a case with the in-app channel. Open it to read the thread, reply to the customer, assign it and mark it resolved.</p>
      <Table head={["Reference", "Subject", "Router", "Status", "Assigned", "Started"]} empty={chats.length === 0}>
        {chats.map((c) => (
          <tr key={c.id} data-testid="inapp-row">
            <Td><Link className="font-mono text-olive underline" href={`/admin/cases/${c.id}`}>{c.reference}</Link></Td>
            <Td>{c.subject}</Td>
            <Td>{c.model ?? "-"}</Td>
            <Td><StatusPill status={c.status} /></Td>
            <Td>{c.assigned ?? "-"}</Td>
            <Td>{fmt(c.created_at)}</Td>
          </tr>
        ))}
      </Table>
    </AdminShell>
  );
}
