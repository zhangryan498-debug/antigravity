-- Legacy databases created before approval undo did not have this column.
ALTER TABLE suggestions ADD COLUMN previous_status TEXT;
