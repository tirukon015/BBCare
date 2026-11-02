# Human support contact hub

"Talk to a person" opens a contact hub instead of a single form. It is separate from the BBCare AI assistant: the hub never shows AI output and says so.

## Channels

| Channel | How it works | Needs BBTech configuration |
|---|---|---|
| WhatsApp (primary) | Opens `https://wa.me/<number>?text=...` in a new tab. The pre-filled message carries the router model and ECR identifier, the chosen problem, the current guide step and the customer's last question. Never contact details. | Number is seeded as 601128882250 and editable in Admin, Contact settings. |
| Chat in BBCare | A support case with the `in_app` channel. The customer gives a name (contact optional), consents, and gets a reference plus follow-up code, saved in their browser so the thread can be resumed. Staff reply from the case page; the reply appears in the thread (polled every 20 seconds). | Availability is a manual switch (Human support queue, "I am available now"). Off by default, so nobody is shown as online unless staff say so. |
| Request a callback | Name, phone, preferred time slot, optional description, consent. Stored encrypted in `support.callback_requests`; staff reveal (audited), assign, note, mark contacted or resolved from Admin, Human support queue. The confirmation says a representative will contact the customer soon; a response time is shown only when configured. | Operating hours and expected response time in Contact settings. |
| Shopee | Direct link, shown only when a `https://shopee.com.my/...` destination is set. | Seeded from docs/project/08 (`https://shopee.com.my/bbtech.shop`); editable. |
| BBTech.shop store | Direct link. | Seeded (`https://www.bbtech.shop/`); editable. |
| Other official channels | Up to six admin-defined links, email addresses or phone numbers with English and Malay labels. Links must be https. | Empty until configured. |

## Where it appears

- `/{locale}/contact` with optional `model`, `scenario`, `step`, `q` and `via` query parameters.
- "Talk to a person" inside the chat (full support page and floating assistant); the router journey context is passed automatically.
- The homepage "Prefer to talk to a person" section links to the hub.

## Admin

- Contact settings (`/admin/support-settings`, permission `support.settings.write`, admin role): WhatsApp number and visibility, Shopee and store URLs and visibility, other channels, callback and in-app chat on or off, "representative available now", support hours and expected response time in both languages. Every save is audited.
- Human support queue (`/admin/callbacks`, permission `cases.read_assigned`): open callbacks with assignment and status, open in-app conversations, the availability switch.
- Cases list has a channel column and an "In-app conversations" filter.

## Privacy

- Only the name and phone number are collected for a callback; the reason is stated on the form.
- Contact details are encrypted with `BBCARE_ENCRYPTION_KEY`, shown only after an audited reveal, and removed by the retention job 90 days after the request is closed (`RETENTION_DEFAULTS.contactDays`).
- Free text is scrubbed of personal data and anything that looks like a password or code before storage.
- The privacy notice has a "Talking to a person" section in both languages.

## Tests

`apps/web/e2e/contact-hub.spec.ts` covers the hub, WhatsApp pre-fill (English and Malay), callback submission through to admin handling and the audit log, the in-app conversation with a staff reply and history after reload, admin settings controlling visibility and availability, and permission and same-origin checks. `support.spec.ts` covers the hub opened from the chat.
