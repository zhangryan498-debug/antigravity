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

CREATE TABLE IF NOT EXISTS custom_ai_workspace (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  ceiling_usd_micros BIGINT CHECK (ceiling_usd_micros > 0),
  timezone TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_ai_configs (
  config_ref TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  protocol TEXT NOT NULL,
  base_url TEXT NOT NULL,
  endpoint_origin TEXT NOT NULL,
  encrypted_credential TEXT,
  default_model_id TEXT,
  supports_reasoning_effort INTEGER NOT NULL DEFAULT 0 CHECK (supports_reasoning_effort IN (0,1)),
  reasoning_effort TEXT CHECK (reasoning_effort IS NULL OR (supports_reasoning_effort=1 AND reasoning_effort IN ('low','medium','high'))),
  preset_models_json TEXT NOT NULL DEFAULT '[]',
  edit_pending INTEGER NOT NULL DEFAULT 0 CHECK (edit_pending IN (0,1)),
  UNIQUE (tenant_id, user_id, config_ref, revision),
  FOREIGN KEY (tenant_id, user_id) REFERENCES memberships(tenant_id, user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS custom_ai_pins (
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  config_ref TEXT NOT NULL,
  revision INTEGER NOT NULL,
  model_id TEXT NOT NULL,
  reasoning_effort TEXT CHECK (reasoning_effort IN ('low','medium','high')),
  PRIMARY KEY (tenant_id, user_id, config_ref, revision),
  FOREIGN KEY (tenant_id, user_id, config_ref, revision)
    REFERENCES custom_ai_configs(tenant_id, user_id, config_ref, revision) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS custom_ai_consents (
  config_ref TEXT NOT NULL REFERENCES custom_ai_configs(config_ref) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  category TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (config_ref, recipient, category)
);

CREATE TABLE IF NOT EXISTS custom_ai_prices (
  config_ref TEXT NOT NULL REFERENCES custom_ai_configs(config_ref) ON DELETE CASCADE,
  model_id TEXT NOT NULL,
  input_usd_per_million DOUBLE PRECISION CHECK (input_usd_per_million >= 0),
  output_usd_per_million DOUBLE PRECISION CHECK (output_usd_per_million >= 0),
  PRIMARY KEY (config_ref, model_id)
);

CREATE TABLE IF NOT EXISTS custom_ai_daily_spend (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  local_day TEXT NOT NULL,
  spend_units TEXT NOT NULL,
  PRIMARY KEY (tenant_id, local_day, user_id)
);

CREATE TABLE IF NOT EXISTS custom_ai_threshold_alerts (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  local_day TEXT NOT NULL,
  threshold INTEGER NOT NULL CHECK (threshold IN (80,100)),
  total_usd_micros DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (tenant_id, local_day, threshold)
);

CREATE TABLE IF NOT EXISTS custom_ai_alert_acks (
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  local_day TEXT NOT NULL CHECK (length(local_day) = 10),
  threshold INTEGER NOT NULL CHECK (threshold IN (80, 100)),
  acknowledged_at TEXT NOT NULL CHECK (length(acknowledged_at) > 0),
  PRIMARY KEY (tenant_id, user_id, local_day, threshold),
  FOREIGN KEY (tenant_id, local_day, threshold)
    REFERENCES custom_ai_threshold_alerts(tenant_id, local_day, threshold) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS custom_ai_alert_acks_event_idx
  ON custom_ai_alert_acks (tenant_id, local_day, threshold);
CREATE INDEX IF NOT EXISTS custom_ai_alert_acks_user_idx
  ON custom_ai_alert_acks (user_id);

CREATE TABLE IF NOT EXISTS custom_ai_audit (
  audit_ref TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  config_ref TEXT NOT NULL,
  revision INTEGER NOT NULL,
  endpoint_origin TEXT NOT NULL,
  requested_id TEXT,
  returned_id TEXT,
  identity_status TEXT CHECK (identity_status = 'unverified model identity'),
  retirement_cause TEXT,
  secondary_cause TEXT,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS custom_ai_audit_expiry ON custom_ai_audit(expires_at);

-- An expired audit row must never cascade into the immutable history.
CREATE TABLE IF NOT EXISTS custom_ai_attempt_refs (
  attempt_id TEXT PRIMARY KEY REFERENCES ai_attempts(id) ON DELETE CASCADE,
  audit_ref TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS custom_ai_batch_entries (
  batch_ref TEXT NOT NULL,
  item_index INTEGER NOT NULL CHECK (item_index >= 0),
  audit_ref TEXT NOT NULL UNIQUE,
  PRIMARY KEY (batch_ref, item_index)
);

CREATE OR REPLACE FUNCTION retire_custom_ai_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO custom_ai_audit (audit_ref,tenant_id,config_ref,revision,endpoint_origin,retirement_cause,secondary_cause,expires_at)
  SELECT config_ref,tenant_id,config_ref,revision,endpoint_origin,'membership_removed',
         CASE WHEN edit_pending=1 THEN 'non_halting_edit' WHEN encrypted_credential IS NULL THEN 'keyless' END, to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + interval '90 days','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM custom_ai_configs WHERE tenant_id=OLD.tenant_id AND user_id=OLD.user_id;
  DELETE FROM custom_ai_configs WHERE tenant_id=OLD.tenant_id AND user_id=OLD.user_id;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS custom_ai_membership_removed ON memberships;
CREATE TRIGGER custom_ai_membership_removed BEFORE DELETE ON memberships
  FOR EACH ROW EXECUTE FUNCTION retire_custom_ai_membership();
DROP TRIGGER IF EXISTS custom_ai_membership_inactive ON memberships;
CREATE TRIGGER custom_ai_membership_inactive BEFORE UPDATE OF status ON memberships
  FOR EACH ROW WHEN (OLD.status='active' AND NEW.status<>'active') EXECUTE FUNCTION retire_custom_ai_membership();

-- Migration 010: P2 M3 (F04 Hosted Publishing) - Locked 2-R1 + 6A + 4A+RB-1 + 8a-Independent+8b-Permissive-Withdrawal
-- Exact additive inventory: 15 tables (12 Class S + 1 Class T + 2 Class C).
-- Zero Studio-provided domains seeded. Zero persisted raw storage key columns (REG-3).

CREATE TABLE IF NOT EXISTS hosted_jobs (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('asset_validate', 'domain_verify', 'preview_stage', 'production_publish', 'production_rollback')),
  target_id TEXT NOT NULL CHECK (length(target_id) > 0),
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'dead_letter')),
  stage TEXT NOT NULL CHECK (length(stage) > 0),
  expected_release_version INTEGER CHECK (expected_release_version IS NULL OR expected_release_version >= 1),
  expected_generation INTEGER CHECK (expected_generation IS NULL OR expected_generation >= 0),
  expected_previous_release_id TEXT,
  expected_domain_generation INTEGER CHECK (expected_domain_generation IS NULL OR expected_domain_generation >= 1),
  initiating_actor_id TEXT NOT NULL CHECK (length(initiating_actor_id) > 0),
  attempt INTEGER NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  max_attempts INTEGER NOT NULL CHECK (max_attempts >= 1),
  next_run_at TIMESTAMPTZ NOT NULL,
  lease_epoch INTEGER NOT NULL DEFAULT 0 CHECK (lease_epoch >= 0),
  lease_expires_at TIMESTAMPTZ,
  progress_json JSONB NOT NULL DEFAULT '{}',
  safe_result_json JSONB,
  safe_error_code TEXT,
  trace_id TEXT NOT NULL CHECK (length(trace_id) > 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id, job_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  CHECK (
    (operation = 'domain_verify'
      AND expected_domain_generation IS NOT NULL AND expected_domain_generation >= 1
      AND expected_release_version IS NULL
      AND expected_generation IS NULL
      AND expected_previous_release_id IS NULL)
    OR
    (operation = 'asset_validate'
      AND expected_domain_generation IS NULL
      AND expected_release_version IS NULL
      AND expected_generation IS NULL
      AND expected_previous_release_id IS NULL)
    OR
    (operation IN ('preview_stage', 'production_publish', 'production_rollback')
      AND expected_domain_generation IS NULL
      AND expected_release_version IS NOT NULL AND expected_release_version >= 1
      AND expected_generation IS NOT NULL AND expected_generation >= 0)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_jobs_active_target
  ON hosted_jobs(tenant_id, site_id, operation, target_id)
  WHERE status IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS idx_hosted_jobs_due
  ON hosted_jobs(status, next_run_at);

CREATE TABLE IF NOT EXISTS hosted_domains (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  id TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('preview', 'production')),
  kind TEXT NOT NULL CHECK (kind = 'custom'),
  hostname TEXT NOT NULL CHECK (length(hostname) > 0 AND hostname = lower(hostname)),
  is_primary BOOLEAN NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending_ownership', 'verified_ownership', 'tls_pending', 'ready', 'failed', 'suspended', 'retired')),
  domain_generation INTEGER NOT NULL CHECK (domain_generation >= 1),
  last_job_id TEXT,
  challenge_digest TEXT,
  challenge_expires_at TIMESTAMPTZ,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  ownership_verified_at TIMESTAMPTZ,
  tls_verified_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  last_checked_at TIMESTAMPTZ,
  last_error_code TEXT,
  created_by TEXT NOT NULL CHECK (length(created_by) > 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id, id),
  UNIQUE (tenant_id, site_id, environment, id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, last_job_id) REFERENCES hosted_jobs(tenant_id, site_id, job_id) ON DELETE RESTRICT,
  CHECK (status != 'retired' OR is_primary = FALSE)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_domains_active_hostname
  ON hosted_domains(hostname)
  WHERE status != 'retired';

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_domains_primary_per_env
  ON hosted_domains(tenant_id, site_id, environment)
  WHERE is_primary = TRUE AND status != 'retired';

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_domains_candidate_per_env
  ON hosted_domains(tenant_id, site_id, environment)
  WHERE kind = 'custom' AND is_primary = FALSE AND status != 'retired';

CREATE TABLE IF NOT EXISTS hosted_releases (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  id TEXT NOT NULL,
  release_number INTEGER NOT NULL CHECK (release_number > 0),
  kind TEXT NOT NULL CHECK (kind IN ('standard', 'rollback')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'awaiting_review', 'approved', 'publishing', 'published', 'failed', 'rolled_back')),
  version INTEGER NOT NULL CHECK (version >= 1),
  base_release_id TEXT,
  base_generation INTEGER NOT NULL CHECK (base_generation >= 0),
  rollback_of_release_id TEXT,
  confirmed_withdrawn_products_json JSONB,
  confirmed_withdrawn_products_sha256 TEXT,
  source_workspace_revision INTEGER NOT NULL CHECK (source_workspace_revision >= 1),
  source_site_revision INTEGER NOT NULL CHECK (source_site_revision >= 1),
  renderer_version TEXT NOT NULL CHECK (length(renderer_version) > 0),
  canonical_host TEXT NOT NULL CHECK (length(canonical_host) > 0 AND canonical_host = lower(canonical_host)),
  canonical_domain_environment TEXT NOT NULL CHECK (canonical_domain_environment IN ('preview', 'production')),
  canonical_domain_binding_id TEXT NOT NULL CHECK (length(canonical_domain_binding_id) > 0),
  preview_only_host BOOLEAN NOT NULL,
  frozen_input_json JSONB NOT NULL,
  frozen_input_sha256 TEXT NOT NULL CHECK (length(frozen_input_sha256) = 64),
  bundle_key TEXT NOT NULL CHECK (length(bundle_key) = 64),
  content_manifest_json JSONB NOT NULL,
  content_manifest_sha256 TEXT NOT NULL CHECK (length(content_manifest_sha256) = 64),
  artifact_count INTEGER NOT NULL CHECK (artifact_count >= 0),
  artifact_total_bytes INTEGER NOT NULL CHECK (artifact_total_bytes >= 0),
  diff_summary_json JSONB NOT NULL,
  preflight_json JSONB NOT NULL,
  preview_verified_at TIMESTAMPTZ,
  created_by TEXT NOT NULL CHECK (length(created_by) > 0),
  submitted_by TEXT,
  submitted_at TIMESTAMPTZ,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  approved_domain_environment TEXT CHECK (approved_domain_environment IS NULL OR approved_domain_environment = 'production'),
  approved_domain_binding_id TEXT,
  approved_domain_generation INTEGER CHECK (approved_domain_generation IS NULL OR approved_domain_generation >= 1),
  approved_policy_version TEXT,
  approval_digest TEXT CHECK (approval_digest IS NULL OR length(approval_digest) = 64),
  self_approved BOOLEAN NOT NULL DEFAULT FALSE,
  rollback_fast_path BOOLEAN NOT NULL DEFAULT FALSE,
  fast_path_domain_generation INTEGER CHECK (fast_path_domain_generation IS NULL OR fast_path_domain_generation >= 1),
  fast_path_policy_version TEXT,
  rollback_fast_path_digest TEXT CHECK (rollback_fast_path_digest IS NULL OR length(rollback_fast_path_digest) = 64),
  rejected_by TEXT,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT,
  published_by TEXT,
  published_at TIMESTAMPTZ,
  reason TEXT,
  safe_error_code TEXT,
  failed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id, id),
  UNIQUE (tenant_id, site_id, release_number),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, base_release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, rollback_of_release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, canonical_domain_environment, canonical_domain_binding_id) REFERENCES hosted_domains(tenant_id, site_id, environment, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, approved_domain_environment, approved_domain_binding_id) REFERENCES hosted_domains(tenant_id, site_id, environment, id) ON DELETE RESTRICT,
  -- NB-3 explicit null-safe preview_only_host <-> environment binding & approval exclusion
  CHECK (
    (preview_only_host = TRUE
      AND canonical_domain_environment = 'preview'
      AND canonical_domain_binding_id IS NOT NULL
      AND kind = 'standard'
      AND status = 'draft'
      AND approval_digest IS NULL
      AND approved_by IS NULL
      AND approved_at IS NULL
      AND approved_domain_environment IS NULL
      AND approved_domain_binding_id IS NULL
      AND approved_domain_generation IS NULL
      AND approved_policy_version IS NULL
      AND self_approved = FALSE
      AND rollback_fast_path = FALSE)
    OR
    (preview_only_host = FALSE
      AND canonical_domain_environment = 'production'
      AND canonical_domain_binding_id IS NOT NULL)
  ),
  -- Rollback vs standard invariants (#7(b), REG-4)
  CHECK (
    (kind = 'rollback'
      AND rollback_of_release_id IS NOT NULL
      AND confirmed_withdrawn_products_json IS NOT NULL
      AND confirmed_withdrawn_products_sha256 IS NOT NULL AND length(confirmed_withdrawn_products_sha256) = 64)
    OR
    (kind = 'standard'
      AND rollback_of_release_id IS NULL
      AND confirmed_withdrawn_products_json IS NULL
      AND confirmed_withdrawn_products_sha256 IS NULL)
  ),
  -- Fast-path rollback invariants (REG-4, REG-6)
  CHECK (
    (rollback_fast_path = FALSE
      AND rollback_fast_path_digest IS NULL
      AND fast_path_domain_generation IS NULL
      AND fast_path_policy_version IS NULL)
    OR
    (rollback_fast_path = TRUE
      AND kind = 'rollback'
      AND preview_only_host = FALSE
      AND approved_by IS NULL
      AND approved_at IS NULL
      AND approved_domain_environment IS NULL
      AND approved_domain_binding_id IS NULL
      AND approved_domain_generation IS NULL
      AND approved_policy_version IS NULL
      AND approval_digest IS NULL
      AND self_approved = FALSE
      AND rollback_fast_path_digest IS NOT NULL
      AND fast_path_domain_generation IS NOT NULL AND fast_path_domain_generation >= 1
      AND fast_path_policy_version IS NOT NULL)
  ),
  -- Reviewed approval invariants (REG-4, NB-3)
  CHECK (
    (approval_digest IS NULL
      AND approved_by IS NULL
      AND approved_at IS NULL
      AND approved_domain_environment IS NULL
      AND approved_domain_binding_id IS NULL
      AND approved_domain_generation IS NULL
      AND approved_policy_version IS NULL
      AND self_approved = FALSE)
    OR
    (approval_digest IS NOT NULL
      AND rollback_fast_path = FALSE
      AND preview_only_host = FALSE
      AND canonical_domain_environment = 'production'
      AND approved_by IS NOT NULL
      AND approved_at IS NOT NULL
      AND approved_domain_environment IS NOT NULL AND approved_domain_environment = 'production'
      AND approved_domain_binding_id IS NOT NULL
      AND approved_domain_binding_id = canonical_domain_binding_id
      AND approved_domain_generation IS NOT NULL AND approved_domain_generation >= 1
      AND approved_policy_version IS NOT NULL)
  ),
  -- Status <-> proof invariants (REG-4)
  CHECK (
    (status IN ('draft', 'awaiting_review') AND approval_digest IS NULL AND rollback_fast_path = FALSE)
    OR
    (status = 'approved' AND approval_digest IS NOT NULL AND rollback_fast_path = FALSE)
    OR
    (status IN ('publishing', 'published', 'failed', 'rolled_back') AND (approval_digest IS NOT NULL OR rollback_fast_path = TRUE))
  )
);

CREATE INDEX IF NOT EXISTS idx_hosted_releases_bundle_key
  ON hosted_releases(tenant_id, site_id, bundle_key);

CREATE TABLE IF NOT EXISTS site_environments (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('preview', 'production')),
  current_release_id TEXT,
  generation INTEGER NOT NULL DEFAULT 0 CHECK (generation >= 0),
  status TEXT NOT NULL CHECK (status IN ('empty', 'live', 'degraded', 'unpublished')),
  active_domain_binding_id TEXT,
  active_domain_generation INTEGER CHECK (active_domain_generation IS NULL OR active_domain_generation >= 1),
  active_bundle_key TEXT CHECK (active_bundle_key IS NULL OR length(active_bundle_key) = 64),
  active_content_manifest_sha256 TEXT CHECK (active_content_manifest_sha256 IS NULL OR length(active_content_manifest_sha256) = 64),
  health_status TEXT NOT NULL CHECK (health_status IN ('healthy', 'degraded', 'unknown', 'unobserved')),
  health_source TEXT NOT NULL CHECK (health_source IN ('pre_commit_probe', 'post_commit_monitor', 'domain_monitor', 'none')),
  health_checked_at TIMESTAMPTZ,
  health_fresh_until TIMESTAMPTZ,
  health_checked_generation INTEGER CHECK (health_checked_generation IS NULL OR health_checked_generation >= 0),
  health_detail_code TEXT,
  activated_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id, environment),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, current_release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, environment, active_domain_binding_id) REFERENCES hosted_domains(tenant_id, site_id, environment, id) ON DELETE RESTRICT,
  CHECK (
    (status IN ('empty', 'unpublished')
      AND current_release_id IS NULL
      AND active_domain_binding_id IS NULL
      AND active_domain_generation IS NULL
      AND active_bundle_key IS NULL
      AND active_content_manifest_sha256 IS NULL
      AND health_status = 'unobserved'
      AND health_source = 'none'
      AND health_checked_at IS NULL
      AND health_fresh_until IS NULL
      AND health_checked_generation IS NULL
      AND activated_at IS NULL)
    OR
    (status IN ('live', 'degraded')
      AND current_release_id IS NOT NULL
      AND active_domain_binding_id IS NOT NULL
      AND active_domain_generation IS NOT NULL AND active_domain_generation >= 1
      AND active_bundle_key IS NOT NULL
      AND active_content_manifest_sha256 IS NOT NULL
      AND health_status != 'unobserved'
      AND health_source != 'none'
      AND activated_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS hosted_release_items (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  release_id TEXT NOT NULL,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('site_config', 'theme', 'page', 'product', 'asset', 'sitemap', 'robots')),
  stable_item_id TEXT NOT NULL CHECK (length(stable_item_id) > 0),
  ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
  source_version TEXT NOT NULL,
  output_path TEXT,
  content_sha256 TEXT CHECK (content_sha256 IS NULL OR length(content_sha256) = 64),
  mime_type TEXT,
  bytes INTEGER NOT NULL DEFAULT 0 CHECK (bytes >= 0),
  change_type TEXT NOT NULL CHECK (change_type IN ('added', 'modified', 'unchanged', 'removed')),
  public_snapshot_json JSONB NOT NULL,
  PRIMARY KEY (tenant_id, site_id, release_id, item_kind, stable_item_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  CHECK (
    (change_type = 'removed' AND output_path IS NULL AND content_sha256 IS NULL)
    OR
    (change_type IN ('added', 'modified', 'unchanged') AND output_path IS NOT NULL AND length(output_path) > 0 AND content_sha256 IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_release_items_output_path
  ON hosted_release_items(tenant_id, site_id, release_id, output_path)
  WHERE output_path IS NOT NULL;

CREATE TABLE IF NOT EXISTS hosted_asset_objects (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  sanitized_sha256 TEXT NOT NULL CHECK (length(sanitized_sha256) = 64),
  measured_mime TEXT NOT NULL CHECK (measured_mime IN ('image/jpeg', 'image/png', 'image/webp')),
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  bytes INTEGER NOT NULL CHECK (bytes > 0 AND bytes <= 5242880),
  validation_tier TEXT NOT NULL CHECK (validation_tier IN ('tier1_structural', 'tier2_sanitized_scanned')),
  metadata_stripped BOOLEAN NOT NULL,
  scan_status TEXT NOT NULL CHECK (scan_status IN ('tier1_double_pass', 'clean')),
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id, sanitized_sha256),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS hosted_media_uploads (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  upload_id TEXT NOT NULL,
  product_id TEXT NOT NULL CHECK (length(product_id) > 0),
  media_ref_id TEXT NOT NULL CHECK (length(media_ref_id) > 0),
  source_revision INTEGER NOT NULL CHECK (source_revision >= 1),
  input_sha256 TEXT NOT NULL CHECK (length(input_sha256) = 64),
  consent_recorded BOOLEAN NOT NULL CHECK (consent_recorded),
  raw_bytes_received INTEGER CHECK (raw_bytes_received IS NULL OR (raw_bytes_received >= 0 AND raw_bytes_received <= 5242880)),
  validation_state TEXT NOT NULL CHECK (validation_state IN ('reserved', 'quarantined', 'verified', 'rejected', 'abandoned')),
  sanitized_sha256 TEXT CHECK (sanitized_sha256 IS NULL OR length(sanitized_sha256) = 64),
  last_job_id TEXT,
  safe_error_code TEXT,
  uploaded_by TEXT NOT NULL CHECK (length(uploaded_by) > 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id, upload_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, sanitized_sha256) REFERENCES hosted_asset_objects(tenant_id, site_id, sanitized_sha256) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, last_job_id) REFERENCES hosted_jobs(tenant_id, site_id, job_id) ON DELETE RESTRICT,
  CHECK (
    (validation_state IN ('reserved', 'quarantined', 'rejected', 'abandoned') AND sanitized_sha256 IS NULL)
    OR
    (validation_state = 'verified' AND sanitized_sha256 IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_hosted_media_uploads_binding
  ON hosted_media_uploads(tenant_id, site_id, product_id, media_ref_id, validation_state);

CREATE TABLE IF NOT EXISTS hosted_release_assets (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  release_id TEXT NOT NULL,
  product_id TEXT NOT NULL CHECK (length(product_id) > 0),
  media_ref_id TEXT NOT NULL CHECK (length(media_ref_id) > 0),
  upload_id TEXT NOT NULL,
  sanitized_sha256 TEXT NOT NULL CHECK (length(sanitized_sha256) = 64),
  PRIMARY KEY (tenant_id, site_id, release_id, product_id, media_ref_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, upload_id) REFERENCES hosted_media_uploads(tenant_id, site_id, upload_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, sanitized_sha256) REFERENCES hosted_asset_objects(tenant_id, site_id, sanitized_sha256) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS hosted_release_checks (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  release_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  attempt INTEGER NOT NULL CHECK (attempt >= 1),
  check_name TEXT NOT NULL CHECK (length(check_name) > 0),
  check_stage TEXT NOT NULL CHECK (check_stage IN ('preflight', 'stage', 'health_probe', 'commit', 'cache_retire')),
  passed BOOLEAN NOT NULL,
  http_status INTEGER,
  measured_sha256 TEXT CHECK (measured_sha256 IS NULL OR length(measured_sha256) = 64),
  detail_code TEXT,
  recorded_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id, release_id, job_id, attempt, check_name),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, job_id) REFERENCES hosted_jobs(tenant_id, site_id, job_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS hosted_activations (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('preview', 'production')),
  generation INTEGER NOT NULL CHECK (generation >= 1),
  base_generation INTEGER NOT NULL CHECK (base_generation = generation - 1),
  operation TEXT NOT NULL CHECK (operation IN ('preview', 'publish', 'rollback', 'unpublish')),
  job_id TEXT,
  previous_release_id TEXT,
  new_release_id TEXT,
  rollback_of_release_id TEXT,
  displaced_by_rollback BOOLEAN NOT NULL DEFAULT FALSE,
  domain_binding_id TEXT,
  domain_generation INTEGER CHECK (domain_generation IS NULL OR domain_generation >= 1),
  policy_version TEXT NOT NULL CHECK (length(policy_version) > 0),
  frozen_input_sha256 TEXT CHECK (frozen_input_sha256 IS NULL OR length(frozen_input_sha256) = 64),
  bundle_key TEXT CHECK (bundle_key IS NULL OR length(bundle_key) = 64),
  content_manifest_sha256 TEXT CHECK (content_manifest_sha256 IS NULL OR length(content_manifest_sha256) = 64),
  actor_id TEXT NOT NULL CHECK (length(actor_id) > 0),
  approved_by TEXT,
  approved_domain_environment TEXT CHECK (approved_domain_environment IS NULL OR approved_domain_environment = 'production'),
  approved_domain_binding_id TEXT,
  approved_domain_generation INTEGER CHECK (approved_domain_generation IS NULL OR approved_domain_generation >= 1),
  approved_policy_version TEXT,
  approval_digest TEXT CHECK (approval_digest IS NULL OR length(approval_digest) = 64),
  fast_path_digest TEXT CHECK (fast_path_digest IS NULL OR length(fast_path_digest) = 64),
  reason TEXT,
  health_digest TEXT,
  occurred_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id, environment, generation),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, job_id) REFERENCES hosted_jobs(tenant_id, site_id, job_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, previous_release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, new_release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, rollback_of_release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, environment, domain_binding_id) REFERENCES hosted_domains(tenant_id, site_id, environment, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, approved_domain_environment, approved_domain_binding_id) REFERENCES hosted_domains(tenant_id, site_id, environment, id) ON DELETE RESTRICT,
  CHECK (NOT (approval_digest IS NOT NULL AND fast_path_digest IS NOT NULL)),
  CHECK (
    approval_digest IS NULL
    OR (environment = 'production'
      AND operation IN ('publish', 'rollback')
      AND approved_by IS NOT NULL
      AND domain_binding_id IS NOT NULL
      AND approved_domain_environment IS NOT NULL AND approved_domain_environment = 'production'
      AND approved_domain_binding_id IS NOT NULL
      AND approved_domain_binding_id = domain_binding_id
      AND domain_generation IS NOT NULL
      AND approved_domain_generation IS NOT NULL AND approved_domain_generation >= 1
      AND approved_domain_generation = domain_generation
      AND policy_version IS NOT NULL
      AND approved_policy_version IS NOT NULL
      AND approved_policy_version = policy_version)
  ),
  CHECK (
    fast_path_digest IS NULL
    OR (environment = 'production'
      AND operation = 'rollback'
      AND approved_by IS NULL
      AND approved_domain_environment IS NULL
      AND approved_domain_binding_id IS NULL
      AND approved_domain_generation IS NULL
      AND approved_policy_version IS NULL
      AND approval_digest IS NULL
      AND rollback_of_release_id IS NOT NULL
      AND domain_binding_id IS NOT NULL
      AND domain_generation IS NOT NULL AND domain_generation >= 1
      AND policy_version IS NOT NULL)
  ),
  CHECK (
    (operation = 'unpublish'
      AND job_id IS NULL
      AND new_release_id IS NULL
      AND rollback_of_release_id IS NULL
      AND displaced_by_rollback = FALSE
      AND domain_binding_id IS NULL
      AND domain_generation IS NULL
      AND frozen_input_sha256 IS NULL
      AND bundle_key IS NULL
      AND content_manifest_sha256 IS NULL
      AND approved_by IS NULL
      AND approved_domain_environment IS NULL
      AND approved_domain_binding_id IS NULL
      AND approved_domain_generation IS NULL
      AND approved_policy_version IS NULL
      AND approval_digest IS NULL
      AND fast_path_digest IS NULL)
    OR
    (operation IN ('preview', 'publish', 'rollback')
      AND job_id IS NOT NULL
      AND new_release_id IS NOT NULL
      AND domain_binding_id IS NOT NULL
      AND domain_generation IS NOT NULL AND domain_generation >= 1
      AND frozen_input_sha256 IS NOT NULL
      AND bundle_key IS NOT NULL
      AND content_manifest_sha256 IS NOT NULL
      AND (
        (operation = 'preview'
          AND environment = 'preview'
          AND rollback_of_release_id IS NULL
          AND displaced_by_rollback = FALSE
          AND approval_digest IS NULL
          AND fast_path_digest IS NULL
          AND approved_by IS NULL
          AND approved_domain_environment IS NULL
          AND approved_domain_binding_id IS NULL
          AND approved_domain_generation IS NULL
          AND approved_policy_version IS NULL)
        OR
        (operation = 'publish'
          AND environment = 'production'
          AND rollback_of_release_id IS NULL
          AND displaced_by_rollback = FALSE
          AND approval_digest IS NOT NULL
          AND fast_path_digest IS NULL)
        OR
        (operation = 'rollback'
          AND environment = 'production'
          AND rollback_of_release_id IS NOT NULL
          AND ((previous_release_id IS NOT NULL AND displaced_by_rollback = TRUE)
            OR (previous_release_id IS NULL AND displaced_by_rollback = FALSE))
          AND (approval_digest IS NOT NULL OR fast_path_digest IS NOT NULL))
      ))
  )
);

CREATE INDEX IF NOT EXISTS idx_hosted_activations_job
  ON hosted_activations(tenant_id, site_id, job_id);

CREATE TABLE IF NOT EXISTS hosted_failure_tasks (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  release_id TEXT NOT NULL,
  dedupe_key TEXT NOT NULL CHECK (length(dedupe_key) > 0),
  status TEXT NOT NULL CHECK (status IN ('open', 'resolved')),
  failed_at_production_generation INTEGER NOT NULL CHECK (failed_at_production_generation >= 0),
  safe_error_code TEXT NOT NULL CHECK (length(safe_error_code) > 0),
  resolved_by_release_id TEXT,
  resolved_at_production_generation INTEGER CHECK (resolved_at_production_generation IS NULL OR resolved_at_production_generation >= 0),
  created_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  PRIMARY KEY (tenant_id, site_id, release_id),
  UNIQUE (tenant_id, dedupe_key),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, resolved_by_release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  CHECK (
    (status = 'open'
      AND resolved_by_release_id IS NULL
      AND resolved_at_production_generation IS NULL
      AND resolved_at IS NULL)
    OR
    (status = 'resolved'
      AND resolved_by_release_id IS NOT NULL
      AND resolved_at_production_generation IS NOT NULL
      AND resolved_at_production_generation >= failed_at_production_generation
      AND resolved_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS hosted_site_event_streams (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  last_site_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_site_seq >= 0),
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, site_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS hosted_content_revocations (
  tenant_id TEXT NOT NULL,
  revocation_id TEXT NOT NULL,
  site_id TEXT,
  target_kind TEXT NOT NULL CHECK (target_kind IN ('product', 'asset', 'release')),
  target_id TEXT NOT NULL CHECK (length(target_id) > 0),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  revoked_by TEXT NOT NULL CHECK (length(revoked_by) > 0),
  revoked_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, revocation_id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_hosted_content_revocations_lookup
  ON hosted_content_revocations(tenant_id, target_kind, target_id, site_id);

CREATE TABLE IF NOT EXISTS hosted_event_consumer_receipts (
  consumer_id TEXT NOT NULL CHECK (length(consumer_id) > 0),
  event_id TEXT NOT NULL CHECK (length(event_id) > 0),
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  stream_seq INTEGER NOT NULL CHECK (stream_seq >= 1),
  applied_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (consumer_id, event_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_hosted_event_consumer_receipts_stream
  ON hosted_event_consumer_receipts(consumer_id, tenant_id, site_id, stream_seq);

CREATE TABLE IF NOT EXISTS hosted_event_consumer_cursors (
  consumer_id TEXT NOT NULL CHECK (length(consumer_id) > 0),
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  last_applied_site_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_applied_site_seq >= 0),
  resource_watermarks_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (consumer_id, tenant_id, site_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT
);

-- Seed empty preview & production site_environments at generation 0 for every existing site (including archived).
-- Seed zero hosted_domains rows (M3-OQ-2 = 2-R1: merchant configures custom preview & production hosts).
INSERT INTO site_environments (
  tenant_id,
  site_id,
  environment,
  current_release_id,
  generation,
  status,
  active_domain_binding_id,
  active_domain_generation,
  active_bundle_key,
  active_content_manifest_sha256,
  health_status,
  health_source,
  health_checked_at,
  health_fresh_until,
  health_checked_generation,
  health_detail_code,
  activated_at,
  updated_at
)
SELECT
  s.tenant_id,
  s.id,
  env.environment,
  NULL,
  0,
  'empty',
  NULL,
  NULL,
  NULL,
  NULL,
  'unobserved',
  'none',
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  s.updated_at
FROM sites AS s
CROSS JOIN (
  SELECT 'preview' AS environment
  UNION ALL
  SELECT 'production' AS environment
) AS env
ON CONFLICT (tenant_id, site_id, environment) DO NOTHING;

INSERT INTO hosted_site_event_streams (
  tenant_id,
  site_id,
  last_site_seq,
  updated_at
)
SELECT
  s.tenant_id,
  s.id,
  0,
  s.updated_at
FROM sites AS s
ON CONFLICT (tenant_id, site_id) DO NOTHING;
