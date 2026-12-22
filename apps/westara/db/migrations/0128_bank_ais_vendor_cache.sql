-- Fresh Web Form cache and an in-flight finAPI update task.
-- Null cache stamp means Holen should pull. A stored task id is resumed, not posted again.

ALTER TABLE "bank_ais_connections"
  ADD COLUMN IF NOT EXISTS "vendor_cache_ready_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "vendor_update_task_id" text;
