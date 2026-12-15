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
