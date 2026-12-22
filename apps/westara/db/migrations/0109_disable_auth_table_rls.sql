-- Auth.js tables are not tenant-RLS. FORCE RLS + no policies hid every row
-- from captain_app (NextAuth adapter) while owner BYPASSRLS still saw them.
-- Layout ensure_shell uses withServiceDb (owner); adapter/getAuthDb uses
-- captain_app. Restore the documented access model.

ALTER TABLE "users" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "accounts_auth" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sessions" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "verification_tokens" DISABLE ROW LEVEL SECURITY;
