/**
 * FORCE ROW LEVEL SECURITY on every table that already has RLS enabled.
 * Includes tables with zero policies. Those stay deny-all for roles that do
 * not bypass RLS. Safe to re-run after every migrate.
 */

import type pg from "pg";

/** Returns the forced tables as `schema.table`. Empty means migrate first. */
export async function forceRlsOnEnabledTables(
  client: pg.Client,
): Promise<string[]> {
  const { rows } = await client.query<{
    schemaname: string;
    tablename: string;
  }>(`
    SELECT n.nspname AS schemaname, c.relname AS tablename
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r'
      AND c.relrowsecurity = true
      AND n.nspname IN ('public', 'auth')
    ORDER BY n.nspname, c.relname
  `);

  const forced: string[] = [];
  for (const { schemaname, tablename } of rows) {
    await client.query(
      `ALTER TABLE "${schemaname}"."${tablename}" FORCE ROW LEVEL SECURITY`,
    );
    forced.push(`${schemaname}.${tablename}`);
  }
  return forced;
}
