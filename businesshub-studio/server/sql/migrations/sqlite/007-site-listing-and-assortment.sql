CREATE TABLE IF NOT EXISTS site_listing_sources (
  tenant_id TEXT PRIMARY KEY NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  sites_json TEXT NOT NULL CHECK (json_valid(sites_json) AND json_type(sites_json) = 'array'),
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS site_product_flags (
  tenant_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  publication_state TEXT NOT NULL DEFAULT 'assigned'
    CHECK (publication_state IN ('assigned','published','excluded')),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0,1)),
  PRIMARY KEY (tenant_id, site_id, product_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE CASCADE
);
