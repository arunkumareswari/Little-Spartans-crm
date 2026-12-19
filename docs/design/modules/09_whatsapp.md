# Module 9 (Module 7 in the LLD): WhatsApp

Our own code on Meta's WhatsApp Cloud API. Admin opens it from the WhatsApp button on the right of the page headers.

## Phase 1 (this change): connect, send, webhook

- **Connection** (`whatsapp_connection`, one row): phone number id, WABA id, access token and app secret (AES-GCM with
  `FIELD_ENCRYPTION_KEY`, never returned), a random webhook verify token, and what Meta says about the number
  (display number, verified name, quality). `PUT /whatsapp/connection` saves and checks with Meta: CONNECTED or ERROR
  with a plain reason. Disconnect clears the secrets and rotates the verify token. Audit rows never hold secrets.
- **Messages** (`whatsapp_messages`): both directions. Outbound rows are the send queue: QUEUED → SENDING → SENT →
  DELIVERED → READ, or FAILED. `dedupe_key` (unique) stops one business event from sending twice.
- **Sender**: a loop in the API process (`WHATSAPP_SENDER_INTERVAL_SECONDS`, default 5, 0 = off) claims due rows with
  `FOR UPDATE SKIP LOCKED`, so several processes never send one message twice. Throttling, Meta outages and network
  errors retry up to 5 times (30 s, 1, 2, 4 min); a refused message (bad number, template, token) fails at once with
  Meta's reason in plain words. A row left SENDING by a restart fails ("not sent again, to avoid a double message").
  Not connected: messages wait in the queue.
- **Webhook** `GET|POST /api/v1/webhooks/whatsapp`: GET answers Meta's verify handshake with the stored token. POST is
  checked against `X-Hub-Signature-256` (HMAC of the raw body with the app secret) and refused if it does not match.
  Delivery receipts only move a message forward; a parent's message is stored once (Meta may repeat a webhook) and
  linked to the parent by phone. Traffic for another phone number id is ignored.
- **Permissions**: `whatsapp:connect` (connect, test message) and `whatsapp:read` (messages), Admin only for now.

## Phase 2: templates and campaigns

- **Templates** (`whatsapp_templates`): our copy of the account's templates. Created and approved in Meta's WhatsApp
  Manager; "Sync from Meta" (`template:write`) replaces the list (new, changed status, deleted). Values needed = the
  highest `{{n}}` in the body.
- **Campaigns** (`whatsapp_campaigns`, `announcement:send`): one approved template to a filtered group, now or at a time
  (up to 90 days ahead). Filters: location, program, batch, kids (active / pending payment / both), fee (not paid this
  month / overdue 7+ days / pack ends in 30 days: the Payments page's own lists). Messages go to each kid's primary
  parent, one per parent, only with WhatsApp consent. Each `{{n}}` takes parent name, kid name(s), batch, location,
  due amount, due date or a fixed text.
- **Start**: claim (SCHEDULED → STARTED), find the parents as of then, queue one message each, all in one
  transaction; `dedupe_key = campaign:<id>:<parent>`. The sender loop starts due scheduled campaigns.
- **Cancel**: a scheduled one never starts; a sending one fails what is still queued (`CAMPAIGN_CANCELLED`).
- Counts (sent / delivered / read / failed) come from the messages and the webhook receipts. Replied = the parent
  wrote to us within 7 days of our message. Insights list every recipient with times and Meta's failure reason.
- **Late start**: a scheduled campaign more than 1 hour past its time (server was down) is PAUSED with a reason, never
  sent on its own; the Admin resumes (parents re-picked as of then) or cancels it.
- **Send again** (retarget): a new campaign with the same message to the parents of a sent one it FAILED for (not
  cancelled or marketing-stopped), who did NOT_READ, or gave NOT_REPLIED. Filters, consent and pauses apply again.
- **Guards**: no WhatsApp consent; campaigns paused for the parent by the Admin (`parents.whatsapp_campaigns_paused_at`,
  one-to-one messages still go); for MARKETING templates, numbers that earlier got Meta error 131050 (stopped marketing).

## Phase 3: automations

`whatsapp_automations` (one row each, seeded off): PAYMENT_RECEIPT, PACK_ACTIVATED (events), FEE_DUE_REMINDER,
FEE_OVERDUE (daily check after 9 AM IST, the Payments page's renewal and overdue lists). The Admin picks an approved
template and the value for each `{{n}}`, and the days (due: 0–30 before; overdue: 8–60 after).

- Events: payments now append `PAYMENT_RECORDED`; activations already append `ENROLMENT_ACTIVATED/RENEWED`.
  `domain_events` is append-only, so handled events go in `whatsapp_automation_events` (insert ON CONFLICT DO
  NOTHING, in the same transaction as the queued messages: each event handled once, even with two API processes).
- No flood when turned on: only events after `enabled_at`, and only due dates whose reminder or alert day is on or
  after the day it was turned on. A pending pack sends when activated.
- Each message has a dedupe key (`auto:<KEY>:<payment|enrolment|child:due date>:<parent>`), primary parents with
  consent only; campaign pauses do not apply (these are one-to-one). Messages carry `automation` for the counts.

## Later phases

3. Inbox (reply inside the 24-hour window). 4. Several numbers (per location).
