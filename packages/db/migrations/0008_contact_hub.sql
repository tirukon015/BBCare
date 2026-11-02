-- 0008: human support contact hub.
-- Admin-editable contact settings (single row), callback requests with their own queue, and
-- in-app human conversations recorded as cases with the 'in_app' channel.

-- -------------------------------------------------------------------------
-- Contact settings: one row, edited from the admin panel, read by every customer page.
-- -------------------------------------------------------------------------
CREATE TABLE support.contact_settings (
  id                   smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  whatsapp_number      text CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^[1-9][0-9]{7,14}$'),
  show_whatsapp        boolean NOT NULL DEFAULT true,
  shopee_url           text CHECK (shopee_url IS NULL OR shopee_url ~ '^https://([a-z0-9-]+\.)*shopee\.com\.my/'),
  show_shopee          boolean NOT NULL DEFAULT true,
  store_url            text CHECK (store_url IS NULL OR store_url ~ '^https://'),
  show_store           boolean NOT NULL DEFAULT true,
  -- Other official channels: [{"key":"facebook","label_en":"...","label_ms":"...","url":"https://...","kind":"link|email|phone"}]
  channels             jsonb NOT NULL DEFAULT '[]'::jsonb,
  callback_enabled     boolean NOT NULL DEFAULT true,
  human_chat_enabled   boolean NOT NULL DEFAULT true,
  -- Set by staff while someone is actually answering. Never derived; defaults to not available.
  human_available      boolean NOT NULL DEFAULT false,
  hours_en             text CHECK (char_length(hours_en) <= 200),
  hours_ms             text CHECK (char_length(hours_ms) <= 200),
  response_time_en     text CHECK (char_length(response_time_en) <= 200),
  response_time_ms     text CHECK (char_length(response_time_ms) <= 200),
  updated_by           uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER contact_settings_touch BEFORE UPDATE ON support.contact_settings FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Defaults come from the owner's project documents (docs/project/08): official WhatsApp number,
-- storefront and Shopee shop. Everything else stays empty until BBTech configures it.
INSERT INTO support.contact_settings (id, whatsapp_number, shopee_url, store_url)
VALUES (1, '601128882250', 'https://shopee.com.my/bbtech.shop', 'https://www.bbtech.shop/');

-- -------------------------------------------------------------------------
-- Callback requests
-- -------------------------------------------------------------------------
CREATE SEQUENCE support.callback_reference_seq;

CREATE TABLE support.callback_requests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference         text NOT NULL UNIQUE DEFAULT ('CB-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('support.callback_reference_seq')::text, 6, '0')),
  locale            text NOT NULL CHECK (locale IN ('en', 'ms')),
  session_id        uuid REFERENCES support.sessions (id) ON DELETE SET NULL,
  model_id          uuid REFERENCES catalog.product_models (id) ON DELETE SET NULL,
  support_mode      text CHECK (support_mode IN ('mesh', 'ap')),
  scenario_key      text CHECK (scenario_key ~ '^[a-z0-9_]{3,40}$'),
  name_enc          text,
  phone_enc         text,
  preferred_time    text NOT NULL CHECK (preferred_time IN ('anytime', 'morning', 'afternoon', 'evening')),
  description       text CHECK (char_length(description) <= 2000),
  status            text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'assigned', 'contacted', 'resolved', 'cancelled')),
  assigned_to       uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  consent_at        timestamptz NOT NULL DEFAULT now(),
  contact_purged_at timestamptz,
  closed_at         timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX callback_requests_status_idx ON support.callback_requests (status, created_at DESC);
CREATE INDEX callback_requests_assignee_idx ON support.callback_requests (assigned_to);
CREATE TRIGGER callback_requests_touch BEFORE UPDATE ON support.callback_requests FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE support.callback_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  callback_id   uuid NOT NULL REFERENCES support.callback_requests (id) ON DELETE CASCADE,
  at            timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid REFERENCES identity.users (id) ON DELETE SET NULL,
  kind          text NOT NULL CHECK (kind IN ('created', 'assigned', 'status_changed', 'note', 'contact_revealed', 'contact_purged')),
  data          jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX callback_events_callback_idx ON support.callback_events (callback_id, at);

-- -------------------------------------------------------------------------
-- In-app human conversations are cases opened through the hub.
-- -------------------------------------------------------------------------
ALTER TABLE support.cases DROP CONSTRAINT IF EXISTS cases_preferred_channel_check;
ALTER TABLE support.cases ADD CONSTRAINT cases_preferred_channel_check CHECK (preferred_channel IN ('email', 'whatsapp', 'phone', 'in_app'));
