ALTER TABLE tenants ADD COLUMN default_model TEXT;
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
CREATE TRIGGER IF NOT EXISTS clear_inactive_member_model_preferences
AFTER UPDATE OF status ON memberships WHEN NEW.status <> 'active'
BEGIN
  DELETE FROM ai_model_preferences WHERE tenant_id = NEW.tenant_id AND user_id = NEW.user_id;
END;
