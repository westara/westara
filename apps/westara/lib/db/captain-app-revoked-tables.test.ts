import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = path.join(process.cwd(), "../..");
const migrationsDir = path.join(repoRoot, "apps/westara/db/migrations");

const MCP_OAUTH_TABLES = [
  "mcp_oauth_clients",
  "mcp_oauth_grants",
  "mcp_oauth_tokens",
] as const;

/**
 * Tables whose latest migration statement revokes captain_app.
 * A later GRANT puts the table back. 0185 grants the mcp tables;
 * 0186 revokes the three oauth tables and leaves SELECT on mcp_audit_log.
 */
function tablesRevokedInMigrations(): Set<string> {
  const tables = new Set<string>();
  const revokePattern =
    /REVOKE\s+[\w\s,]+?\s+ON\s+(?:TABLE\s+)?"?(?:public\.)?"?(\w+)"?\s+FROM\s+captain_app/gi;
  const grantPattern =
    /GRANT\s+[\w\s,]+?\s+ON\s+(?:TABLE\s+)?"?(?:public\.)?"?(\w+)"?\s+TO\s+captain_app/gi;
  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = readFileSync(path.join(migrationsDir, file), "utf8");
    const events: Array<{
      index: number;
      kind: "grant" | "revoke";
      table: string;
    }> = [];
    for (const match of sql.matchAll(revokePattern)) {
      if (/\bFUNCTION\b/i.test(match[0])) continue;
      events.push({
        index: match.index ?? 0,
        kind: "revoke",
        table: match[1] ?? "",
      });
    }
    for (const match of sql.matchAll(grantPattern)) {
      if (/\bFUNCTION\b/i.test(match[0])) continue;
      events.push({
        index: match.index ?? 0,
        kind: "grant",
        table: match[1] ?? "",
      });
    }
    events.sort((a, b) => a.index - b.index);
    for (const event of events) {
      if (!event.table) continue;
      if (event.kind === "revoke") tables.add(event.table);
      else tables.delete(event.table);
    }
  }
  return tables;
}

async function loadRevokedTables(): Promise<{
  revoked: readonly string[];
  selectOnly: readonly string[];
}> {
  const mod = (await import(
    path.join(repoRoot, "scripts/captain-app-revoked-tables.mts")
  )) as {
    CAPTAIN_APP_REVOKED_TABLES: readonly string[];
    CAPTAIN_APP_SELECT_ONLY_TABLES: readonly string[];
  };
  return {
    revoked: mod.CAPTAIN_APP_REVOKED_TABLES,
    selectOnly: mod.CAPTAIN_APP_SELECT_ONLY_TABLES,
  };
}

describe("captain_app revoked tables", () => {
  it("covers every table migrations revoke from captain_app", async () => {
    const migrated = tablesRevokedInMigrations();
    expect(migrated.has("billing_btcpay_events")).toBe(true);
    const { revoked } = await loadRevokedTables();
    const provisioned = new Set(revoked);
    const missing = [...migrated].filter((table) => !provisioned.has(table));
    expect(missing).toEqual([]);
  });

  it("is applied by the provisioning script", () => {
    const script = readFileSync(
      path.join(repoRoot, "scripts/provision-captain-app-role.mts"),
      "utf8",
    );
    expect(script).toMatch(
      /for \(const table of CAPTAIN_APP_REVOKED_TABLES\)[\s\S]*?REVOKE ALL ON TABLE/,
    );
  });

  it("revokes the oauth tables in 0186 and keeps audit SELECT", async () => {
    const migrated = tablesRevokedInMigrations();
    const { revoked, selectOnly } = await loadRevokedTables();
    const provisioned = new Set(revoked);
    const grants = readFileSync(
      path.join(migrationsDir, "0185_mcp_connector_grants.sql"),
      "utf8",
    );
    expect(grants).toContain(
      "IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app')",
    );
    expect(grants).toContain(
      "GRANT USAGE, SELECT ON SEQUENCE %s TO captain_app",
    );
    const tighten = readFileSync(
      path.join(migrationsDir, "0186_mcp_connector_captain_app.sql"),
      "utf8",
    );
    expect(tighten).toContain(
      `GRANT SELECT ON TABLE "mcp_audit_log" TO captain_app`,
    );
    expect(tighten).toContain("REVOKE ALL ON SEQUENCE %s FROM captain_app");
    expect(tighten).toContain(
      `USING ("user_id" = current_setting('app.current_user_id', true)::uuid)`,
    );
    for (const table of MCP_OAUTH_TABLES) {
      expect(grants).toContain(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "${table}" TO captain_app`,
      );
      expect(tighten).toContain(
        `REVOKE ALL ON TABLE "${table}" FROM captain_app`,
      );
      expect(migrated.has(table)).toBe(true);
      expect(provisioned.has(table)).toBe(true);
    }
    expect(migrated.has("mcp_audit_log")).toBe(false);
    expect(provisioned.has("mcp_audit_log")).toBe(false);
    expect(selectOnly).toContain("mcp_audit_log");

    const down = readFileSync(
      path.join(
        repoRoot,
        "apps/westara/db/rollbacks/0186_mcp_connector_captain_app.down.sql",
      ),
      "utf8",
    );
    expect(down).toContain(`DROP POLICY IF EXISTS "mcp_audit_log_select"`);
    for (const table of [...MCP_OAUTH_TABLES, "mcp_audit_log"]) {
      expect(down).toContain(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "${table}" TO captain_app`,
      );
    }
    expect(down).toContain("GRANT USAGE, SELECT ON SEQUENCE %s TO captain_app");

    // Neon provision script, and the shared plain-Postgres grants used by
    // CI (ensure-ci-captain-app-role) and self-hosters (db:provision-app-role).
    for (const scriptName of [
      "scripts/provision-captain-app-role.mts",
      "scripts/captain-app-role-grants.mts",
    ]) {
      const script = readFileSync(path.join(repoRoot, scriptName), "utf8");
      expect(script).toMatch(
        /for \(const table of CAPTAIN_APP_SELECT_ONLY_TABLES\)[\s\S]*?REVOKE INSERT, UPDATE, DELETE ON TABLE/,
      );
      expect(script).toContain("REVOKE ALL ON SEQUENCE %s FROM captain_app");
    }
    for (const wrapper of [
      "scripts/ensure-ci-captain-app-role.mts",
      "scripts/provision-self-host-app-role.mts",
    ]) {
      const script = readFileSync(path.join(repoRoot, wrapper), "utf8");
      expect(script, wrapper).toContain("applyCaptainAppRole(client,");
    }
  });
});
