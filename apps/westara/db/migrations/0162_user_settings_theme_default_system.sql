-- New accounts follow the device. The column used to default to `dark`, so the
-- first signed-in paint was night mode when the browser had no theme cookie.
-- Do not UPDATE existing rows. An explicit night-mode choice is also stored
-- as `dark`, and those rows must stay.
ALTER TABLE "user_settings" ALTER COLUMN "theme" SET DEFAULT 'system';
