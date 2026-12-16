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
  next_run_at TEXT NOT NULL CHECK (length(next_run_at) > 0),
  lease_epoch INTEGER NOT NULL DEFAULT 0 CHECK (lease_epoch >= 0),
  lease_expires_at TEXT,
  progress_json TEXT NOT NULL DEFAULT '{}',
  safe_result_json TEXT,
  safe_error_code TEXT,
  trace_id TEXT NOT NULL CHECK (length(trace_id) > 0),
  created_at TEXT NOT NULL CHECK (length(created_at) > 0),
  updated_at TEXT NOT NULL CHECK (length(updated_at) > 0),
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
  is_primary INTEGER NOT NULL CHECK (is_primary IN (0, 1)),
  status TEXT NOT NULL CHECK (status IN ('pending_ownership', 'verified_ownership', 'tls_pending', 'ready', 'failed', 'suspended', 'retired')),
  domain_generation INTEGER NOT NULL CHECK (domain_generation >= 1),
  last_job_id TEXT,
  challenge_digest TEXT,
  challenge_expires_at TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  ownership_verified_at TEXT,
  tls_verified_at TEXT,
  expires_at TEXT,
  last_checked_at TEXT,
  last_error_code TEXT,
  created_by TEXT NOT NULL CHECK (length(created_by) > 0),
  created_at TEXT NOT NULL CHECK (length(created_at) > 0),
  updated_at TEXT NOT NULL CHECK (length(updated_at) > 0),
  PRIMARY KEY (tenant_id, site_id, id),
  UNIQUE (tenant_id, site_id, environment, id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, last_job_id) REFERENCES hosted_jobs(tenant_id, site_id, job_id) ON DELETE RESTRICT,
  CHECK (status != 'retired' OR is_primary = 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_domains_active_hostname
  ON hosted_domains(hostname)
  WHERE status != 'retired';

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_domains_primary_per_env
  ON hosted_domains(tenant_id, site_id, environment)
  WHERE is_primary = 1 AND status != 'retired';

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosted_domains_candidate_per_env
  ON hosted_domains(tenant_id, site_id, environment)
  WHERE kind = 'custom' AND is_primary = 0 AND status != 'retired';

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
  confirmed_withdrawn_products_json TEXT,
  confirmed_withdrawn_products_sha256 TEXT,
  source_workspace_revision INTEGER NOT NULL CHECK (source_workspace_revision >= 1),
  source_site_revision INTEGER NOT NULL CHECK (source_site_revision >= 1),
  renderer_version TEXT NOT NULL CHECK (length(renderer_version) > 0),
  canonical_host TEXT NOT NULL CHECK (length(canonical_host) > 0 AND canonical_host = lower(canonical_host)),
  canonical_domain_environment TEXT NOT NULL CHECK (canonical_domain_environment IN ('preview', 'production')),
  canonical_domain_binding_id TEXT NOT NULL CHECK (length(canonical_domain_binding_id) > 0),
  preview_only_host INTEGER NOT NULL CHECK (preview_only_host IN (0, 1)),
  frozen_input_json TEXT NOT NULL,
  frozen_input_sha256 TEXT NOT NULL CHECK (length(frozen_input_sha256) = 64),
  bundle_key TEXT NOT NULL CHECK (length(bundle_key) = 64),
  content_manifest_json TEXT NOT NULL,
  content_manifest_sha256 TEXT NOT NULL CHECK (length(content_manifest_sha256) = 64),
  artifact_count INTEGER NOT NULL CHECK (artifact_count >= 0),
  artifact_total_bytes INTEGER NOT NULL CHECK (artifact_total_bytes >= 0),
  diff_summary_json TEXT NOT NULL,
  preflight_json TEXT NOT NULL,
  preview_verified_at TEXT,
  created_by TEXT NOT NULL CHECK (length(created_by) > 0),
  submitted_by TEXT,
  submitted_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  approved_domain_environment TEXT CHECK (approved_domain_environment IS NULL OR approved_domain_environment = 'production'),
  approved_domain_binding_id TEXT,
  approved_domain_generation INTEGER CHECK (approved_domain_generation IS NULL OR approved_domain_generation >= 1),
  approved_policy_version TEXT,
  approval_digest TEXT CHECK (approval_digest IS NULL OR length(approval_digest) = 64),
  self_approved INTEGER NOT NULL DEFAULT 0 CHECK (self_approved IN (0, 1)),
  rollback_fast_path INTEGER NOT NULL DEFAULT 0 CHECK (rollback_fast_path IN (0, 1)),
  fast_path_domain_generation INTEGER CHECK (fast_path_domain_generation IS NULL OR fast_path_domain_generation >= 1),
  fast_path_policy_version TEXT,
  rollback_fast_path_digest TEXT CHECK (rollback_fast_path_digest IS NULL OR length(rollback_fast_path_digest) = 64),
  rejected_by TEXT,
  rejected_at TEXT,
  rejection_reason TEXT,
  published_by TEXT,
  published_at TEXT,
  reason TEXT,
  safe_error_code TEXT,
  failed_at TEXT,
  created_at TEXT NOT NULL CHECK (length(created_at) > 0),
  updated_at TEXT NOT NULL CHECK (length(updated_at) > 0),
  PRIMARY KEY (tenant_id, site_id, id),
  UNIQUE (tenant_id, site_id, release_number),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, base_release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, rollback_of_release_id) REFERENCES hosted_releases(tenant_id, site_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, canonical_domain_environment, canonical_domain_binding_id) REFERENCES hosted_domains(tenant_id, site_id, environment, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, site_id, approved_domain_environment, approved_domain_binding_id) REFERENCES hosted_domains(tenant_id, site_id, environment, id) ON DELETE RESTRICT,
  -- NB-3 explicit null-safe preview_only_host <-> environment binding & approval exclusion
  CHECK (
    (preview_only_host = 1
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
      AND self_approved = 0
      AND rollback_fast_path = 0)
    OR
    (preview_only_host = 0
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
    (rollback_fast_path = 0
      AND rollback_fast_path_digest IS NULL
      AND fast_path_domain_generation IS NULL
      AND fast_path_policy_version IS NULL)
    OR
    (rollback_fast_path = 1
      AND kind = 'rollback'
      AND preview_only_host = 0
      AND approved_by IS NULL
      AND approved_at IS NULL
      AND approved_domain_environment IS NULL
      AND approved_domain_binding_id IS NULL
      AND approved_domain_generation IS NULL
      AND approved_policy_version IS NULL
      AND approval_digest IS NULL
      AND self_approved = 0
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
      AND self_approved = 0)
    OR
    (approval_digest IS NOT NULL
      AND rollback_fast_path = 0
      AND preview_only_host = 0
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
    (status IN ('draft', 'awaiting_review') AND approval_digest IS NULL AND rollback_fast_path = 0)
    OR
    (status = 'approved' AND approval_digest IS NOT NULL AND rollback_fast_path = 0)
    OR
    (status IN ('publishing', 'published', 'failed', 'rolled_back') AND (approval_digest IS NOT NULL OR rollback_fast_path = 1))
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
  health_checked_at TEXT,
  health_fresh_until TEXT,
  health_checked_generation INTEGER CHECK (health_checked_generation IS NULL OR health_checked_generation >= 0),
  health_detail_code TEXT,
  activated_at TEXT,
  updated_at TEXT NOT NULL CHECK (length(updated_at) > 0),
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
  public_snapshot_json TEXT NOT NULL,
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
  metadata_stripped INTEGER NOT NULL CHECK (metadata_stripped IN (0, 1)),
  scan_status TEXT NOT NULL CHECK (scan_status IN ('tier1_double_pass', 'clean')),
  created_at TEXT NOT NULL CHECK (length(created_at) > 0),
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
  consent_recorded INTEGER NOT NULL CHECK (consent_recorded = 1),
  raw_bytes_received INTEGER CHECK (raw_bytes_received IS NULL OR (raw_bytes_received >= 0 AND raw_bytes_received <= 5242880)),
  validation_state TEXT NOT NULL CHECK (validation_state IN ('reserved', 'quarantined', 'verified', 'rejected', 'abandoned')),
  sanitized_sha256 TEXT CHECK (sanitized_sha256 IS NULL OR length(sanitized_sha256) = 64),
  last_job_id TEXT,
  safe_error_code TEXT,
  uploaded_by TEXT NOT NULL CHECK (length(uploaded_by) > 0),
  created_at TEXT NOT NULL CHECK (length(created_at) > 0),
  updated_at TEXT NOT NULL CHECK (length(updated_at) > 0),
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
  passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
  http_status INTEGER,
  measured_sha256 TEXT CHECK (measured_sha256 IS NULL OR length(measured_sha256) = 64),
  detail_code TEXT,
  recorded_at TEXT NOT NULL CHECK (length(recorded_at) > 0),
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
  displaced_by_rollback INTEGER NOT NULL DEFAULT 0 CHECK (displaced_by_rollback IN (0, 1)),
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
  occurred_at TEXT NOT NULL CHECK (length(occurred_at) > 0),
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
      AND displaced_by_rollback = 0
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
          AND displaced_by_rollback = 0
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
          AND displaced_by_rollback = 0
          AND approval_digest IS NOT NULL
          AND fast_path_digest IS NULL)
        OR
        (operation = 'rollback'
          AND environment = 'production'
          AND rollback_of_release_id IS NOT NULL
          AND ((previous_release_id IS NOT NULL AND displaced_by_rollback = 1)
            OR (previous_release_id IS NULL AND displaced_by_rollback = 0))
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
  created_at TEXT NOT NULL CHECK (length(created_at) > 0),
  resolved_at TEXT,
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
  updated_at TEXT NOT NULL CHECK (length(updated_at) > 0),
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
  revoked_at TEXT NOT NULL CHECK (length(revoked_at) > 0),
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
  applied_at TEXT NOT NULL CHECK (length(applied_at) > 0),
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
  resource_watermarks_json TEXT NOT NULL,
  updated_at TEXT NOT NULL CHECK (length(updated_at) > 0),
  PRIMARY KEY (consumer_id, tenant_id, site_id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites(tenant_id, id) ON DELETE RESTRICT
);

-- Seed empty preview & production site_environments at generation 0 for every existing site (including archived).
-- Seed zero hosted_domains rows (M3-OQ-2 = 2-R1: merchant configures custom preview & production hosts).
INSERT OR IGNORE INTO site_environments (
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
) AS env;

INSERT OR IGNORE INTO hosted_site_event_streams (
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
FROM sites AS s;
