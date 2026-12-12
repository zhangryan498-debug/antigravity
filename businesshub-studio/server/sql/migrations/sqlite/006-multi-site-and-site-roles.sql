CREATE TABLE IF NOT EXISTS sites (
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  lifecycle_status TEXT NOT NULL DEFAULT 'draft',
  listing_state TEXT,
  listing_reason TEXT,
  listing_delist_source TEXT,
  listed_at TEXT,
  auto_maintain_listing INTEGER,
  site_revision INTEGER NOT NULL DEFAULT 1,
  current_release_id TEXT,
  default_locale TEXT,
  draft_json TEXT NOT NULL,
  releases_json TEXT NOT NULL DEFAULT '[]',
  restore_backup_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_sites_tenant_name ON sites(tenant_id, name, id);
CREATE INDEX IF NOT EXISTS idx_sites_tenant_listing ON sites(tenant_id, listing_state, lifecycle_status, name, id);

CREATE TABLE IF NOT EXISTS site_role_bindings (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, site_id, user_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES memberships(tenant_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE CASCADE
);

CREATE TRIGGER IF NOT EXISTS clear_inactive_member_site_roles
AFTER UPDATE OF status ON memberships WHEN NEW.status <> 'active'
BEGIN
  DELETE FROM site_role_bindings WHERE tenant_id = NEW.tenant_id AND user_id = NEW.user_id;
END;

ALTER TABLE suggestions ADD COLUMN target_site_id TEXT;
ALTER TABLE idempotency_keys ADD COLUMN actor_id TEXT;
ALTER TABLE idempotency_keys ADD COLUMN request_digest TEXT;
ALTER TABLE idempotency_keys ADD COLUMN site_id TEXT;
ALTER TABLE idempotency_keys ADD COLUMN source_site_id TEXT;

INSERT INTO sites (tenant_id, id, slug, name, site_revision, draft_json, releases_json,
                   restore_backup_json, created_at, updated_at)
SELECT tenant_id, 'site-default', 'default-site',
       COALESCE(NULLIF(json_extract(state_json, '$.site.brand'), ''), '默认站点'),
       revision, json_extract(state_json, '$.site'), COALESCE(json_extract(state_json, '$.releases'), '[]'),
       json_extract(state_json, '$.restoreBackup'), updated_at, updated_at
FROM tenant_workspaces
WHERE true
ON CONFLICT (tenant_id, id) DO NOTHING;
