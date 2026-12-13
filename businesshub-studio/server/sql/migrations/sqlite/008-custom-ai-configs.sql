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

CREATE TRIGGER IF NOT EXISTS custom_ai_membership_removed
BEFORE DELETE ON memberships
BEGIN
  INSERT INTO custom_ai_audit (audit_ref,tenant_id,config_ref,revision,endpoint_origin,retirement_cause,secondary_cause,expires_at)
  SELECT config_ref,tenant_id,config_ref,revision,endpoint_origin,'membership_removed',
         CASE WHEN edit_pending=1 THEN 'non_halting_edit' WHEN encrypted_credential IS NULL THEN 'keyless' END, strftime('%Y-%m-%dT%H:%M:%fZ','now','+90 days')
  FROM custom_ai_configs WHERE tenant_id=OLD.tenant_id AND user_id=OLD.user_id;
  DELETE FROM custom_ai_configs WHERE tenant_id=OLD.tenant_id AND user_id=OLD.user_id;
END;

CREATE TRIGGER IF NOT EXISTS custom_ai_membership_inactive
BEFORE UPDATE OF status ON memberships WHEN OLD.status='active' AND NEW.status<>'active'
BEGIN
  INSERT INTO custom_ai_audit (audit_ref,tenant_id,config_ref,revision,endpoint_origin,retirement_cause,secondary_cause,expires_at)
  SELECT config_ref,tenant_id,config_ref,revision,endpoint_origin,'membership_removed',
         CASE WHEN edit_pending=1 THEN 'non_halting_edit' WHEN encrypted_credential IS NULL THEN 'keyless' END, strftime('%Y-%m-%dT%H:%M:%fZ','now','+90 days')
  FROM custom_ai_configs WHERE tenant_id=OLD.tenant_id AND user_id=OLD.user_id;
  DELETE FROM custom_ai_configs WHERE tenant_id=OLD.tenant_id AND user_id=OLD.user_id;
END;
