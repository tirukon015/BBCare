import { z } from "zod";
import { authorizeSession } from "@/modules/support/service";
import { readSupportCookie } from "@/modules/support/cookies";
import { createCallbackRequest, getContactSettings, PREFERRED_TIMES } from "@/modules/support/contact";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpFrom, isSameOrigin, jsonError, readJson } from "@/lib/request";

export const dynamic = "force-dynamic";

const schema = z.strictObject({
  sessionId: z.string().regex(/^[A-Za-z0-9_-]{6,40}$/).nullish(),
  locale: z.enum(["en", "ms"]),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().regex(/^\+?[\d\s-]{8,20}$/),
  preferredTime: z.enum(PREFERRED_TIMES),
  description: z.string().trim().max(2000).optional(),
  consent: z.literal(true),
  router: z.strictObject({ model: z.string().regex(/^[A-Z0-9]{2,6}$/), mode: z.enum(["mesh", "ap"]), scenario: z.string().regex(/^[a-z0-9_]{3,40}$/) }).nullish(),
});

/** Callback request from the contact hub. Same-origin, rate limited, consent required, contact encrypted at rest. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return jsonError(403, "forbidden");
  if (!(await rateLimit("escalation", clientIpFrom(req.headers)))) return jsonError(429, "rate_limited");
  const parsed = schema.safeParse(await readJson(req, 8_000).catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid", fields: parsed.error.issues.map((i) => i.path.join(".")) }, { status: 400 });
  const settings = await getContactSettings().catch(() => null);
  if (!settings?.callbackEnabled) return jsonError(409, "callbacks_disabled");
  const session = parsed.data.sessionId ? await authorizeSession(parsed.data.sessionId, await readSupportCookie()) : null;
  const r = await createCallbackRequest(session, parsed.data);
  return Response.json({ reference: r.reference, redacted: r.redacted }, { status: 201 });
}
