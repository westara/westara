-- Rename the module flag to English (code identifiers stay English).
ALTER TABLE "user_settings"
  RENAME COLUMN "sachwerte_enabled" TO "illiquid_enabled";
