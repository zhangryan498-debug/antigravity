-- BusinessHub Studio PostgreSQL Experimental Schema (N6 + N3 + P0-A + P1-A Shopify + P1-B Scheduler)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  daily_budget_usd_micros BIGINT NOT NULL DEFAULT 2000000,
  ai_circuit_open BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_workspaces (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1,
  state_json JSONB NOT NULL,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  target_kind TEXT NOT NULL,
  target_product_id TEXT,
  target_field TEXT NOT NULL,
  content TEXT NOT NULL,
  rationale TEXT,
  generated_by TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'llm_suggestion',
  prompt_version TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'pending',
  previous_value TEXT,
  previous_status TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_usd_micros BIGINT NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  decided_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);
ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS previous_status TEXT;
CREATE INDEX IF NOT EXISTS idx_suggestions_tenant_created ON suggestions(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_attempts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL,
  error_code TEXT,
  reason TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_usd_micros BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_attempts_tenant_day ON ai_attempts(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS shopify_connections (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  shop_domain TEXT NOT NULL,
  encrypted_token TEXT,
  masked_token TEXT NOT NULL,
  encrypted_webhook_secret TEXT,
  sandbox_mode BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'connected',
  last_synced_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shopify_mappings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  local_product_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  shopify_product_id TEXT NOT NULL,
  shopify_variant_id TEXT NOT NULL,
  shopify_inventory_item_id TEXT NOT NULL,
  last_synced_at TIMESTAMPTZ NOT NULL,
  remote_updated_at TIMESTAMPTZ NOT NULL,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  conflict_json JSONB,
  UNIQUE (tenant_id, local_product_id)
);

CREATE TABLE IF NOT EXISTS shopify_webhook_jobs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  webhook_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 1,
  last_error TEXT,
  next_retry_at TIMESTAMPTZ,
  payload_summary TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, webhook_id)
);

CREATE TABLE IF NOT EXISTS scheduler_configs (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  interval_minutes INTEGER NOT NULL DEFAULT 60,
  low_stock_threshold INTEGER NOT NULL DEFAULT 10,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  notify_webhook_url TEXT,
  last_run_at TIMESTAMPTZ,
  last_run_summary TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  idem_key TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, idem_key)
);

CREATE TABLE IF NOT EXISTS outbox_events (
  event_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  actor_id TEXT,
  trace_id TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  reason TEXT,
  trace_id TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created ON audit_logs(tenant_id, created_at DESC);

CREATE OR REPLACE RULE audit_logs_no_update AS ON UPDATE TO audit_logs DO INSTEAD NOTHING;
CREATE OR REPLACE RULE audit_logs_no_delete AS ON DELETE TO audit_logs DO INSTEAD NOTHING;

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS default_model TEXT;
CREATE TABLE IF NOT EXISTS ai_model_preferences (
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  region TEXT NOT NULL,
  model_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  PRIMARY KEY (tenant_id, user_id, provider, region),
  FOREIGN KEY (tenant_id, user_id) REFERENCES memberships(tenant_id, user_id) ON DELETE CASCADE
);
CREATE OR REPLACE FUNCTION clear_inactive_member_model_preferences() RETURNS trigger AS $$
BEGIN
  IF NEW.status <> 'active' THEN
    DELETE FROM ai_model_preferences WHERE tenant_id = NEW.tenant_id AND user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS clear_inactive_member_model_preferences ON memberships;
CREATE TRIGGER clear_inactive_member_model_preferences AFTER UPDATE OF status ON memberships
FOR EACH ROW EXECUTE FUNCTION clear_inactive_member_model_preferences();

CREATE TABLE IF NOT EXISTS tenant_ai_settings (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  region TEXT NOT NULL,
  encrypted_credential TEXT NOT NULL
);

-- Historical attempts have no captured price; leave them NULL.
ALTER TABLE ai_attempts ADD COLUMN IF NOT EXISTS pricing_json JSONB;

CREATE TABLE IF NOT EXISTS sites (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  lifecycle_status TEXT NOT NULL DEFAULT 'draft',
  listing_state TEXT,
  listing_reason TEXT,
  listing_delist_source TEXT,
  listed_at TIMESTAMPTZ,
  auto_maintain_listing BOOLEAN,
  site_revision INTEGER NOT NULL DEFAULT 1,
  current_release_id TEXT,
  default_locale TEXT,
  draft_json JSONB NOT NULL,
  releases_json JSONB NOT NULL DEFAULT '[]',
  restore_backup_json JSONB,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  archived_at TIMESTAMPTZ,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_sites_tenant_name ON sites(tenant_id, name, id);
CREATE INDEX IF NOT EXISTS idx_sites_tenant_listing ON sites(tenant_id, listing_state, lifecycle_status, name, id);

CREATE TABLE IF NOT EXISTS site_listing_sources (
  tenant_id TEXT PRIMARY KEY NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  revision BIGINT NOT NULL CHECK (revision > 0),
  sites_json JSONB NOT NULL CHECK (jsonb_typeof(sites_json) = 'array'),
  updated_at TIMESTAMPTZ NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS site_product_flags (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  publication_state TEXT NOT NULL DEFAULT 'assigned'
    CHECK (publication_state IN ('assigned','published','excluded')),
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (tenant_id, site_id, product_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS site_role_bindings (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id, user_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES memberships(tenant_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE CASCADE
);

CREATE OR REPLACE FUNCTION clear_inactive_member_site_roles() RETURNS trigger AS $$
BEGIN
  DELETE FROM site_role_bindings WHERE tenant_id = NEW.tenant_id AND user_id = NEW.user_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS clear_inactive_member_site_roles ON memberships;
CREATE TRIGGER clear_inactive_member_site_roles AFTER UPDATE OF status ON memberships
FOR EACH ROW WHEN (NEW.status <> 'active') EXECUTE FUNCTION clear_inactive_member_site_roles();

ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS target_site_id TEXT;
ALTER TABLE idempotency_keys ADD COLUMN IF NOT EXISTS actor_id TEXT;
ALTER TABLE idempotency_keys ADD COLUMN IF NOT EXISTS request_digest TEXT;
ALTER TABLE idempotency_keys ADD COLUMN IF NOT EXISTS site_id TEXT;
ALTER TABLE idempotency_keys ADD COLUMN IF NOT EXISTS source_site_id TEXT;

INSERT INTO sites (tenant_id, id, slug, name, site_revision, draft_json, releases_json,
                   restore_backup_json, created_at, updated_at)
SELECT tenant_id, 'site-default', 'default-site',
       COALESCE(NULLIF(state_json #>> '{site,brand}', ''), '默认站点'),
       revision, state_json->'site', COALESCE(state_json->'releases', '[]'::jsonb),
       NULLIF(state_json->'restoreBackup', 'null'::jsonb), updated_at, updated_at
FROM tenant_workspaces
ON CONFLICT (tenant_id, id) DO NOTHING;
