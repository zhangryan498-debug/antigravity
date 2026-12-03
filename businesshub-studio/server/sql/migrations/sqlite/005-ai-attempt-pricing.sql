-- Historical attempts have no captured price; leave them NULL.
ALTER TABLE ai_attempts ADD COLUMN pricing_json TEXT;
