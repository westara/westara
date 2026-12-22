import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const requireOpsApiAccess = vi.fn();
const replaceMcpClientRedirectUris = vi.fn();
const recordOperatorAudit = vi.fn();

vi.mock("@/lib/ops/saas-ops-guard", () => ({
  requireOpsApiAccess: (...args: unknown[]) => requireOpsApiAccess(...args),
}));
vi.mock("@/lib/captain/mcp/mcp-oauth-store", () => ({
  replaceMcpClientRedirectUris: (...args: unknown[]) =>
    replaceMcpClientRedirectUris(...args),
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: (...args: unknown[]) => recordOperatorAudit(...args),
}));

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { POST } from "@/app/api/ops/mcp-integration/redirects/route";

const CURSOR_URI = "http://localhost:8787/callback";

function postRedirects(): Promise<Response> {
  return POST(
    new Request("http://localhost/api/ops/mcp-integration/redirects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        clientId: "cursor",
        redirectUris: [CURSOR_URI],
      }),
    }),
  );
}

describe("Ops MCP redirect allowlist writes", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("refuses the write in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const response = await postRedirects();
    expect(response.status).toBe(403);
    expect(replaceMcpClientRedirectUris).not.toHaveBeenCalled();
    expect(requireOpsApiAccess).not.toHaveBeenCalled();
  });

  it("still writes outside production", async () => {
    requireOpsApiAccess.mockResolvedValue(
      "11111111-1111-4111-8111-111111111111",
    );
    replaceMcpClientRedirectUris.mockResolvedValue({
      clientId: "cursor",
      redirectUris: [CURSOR_URI],
    });
    recordOperatorAudit.mockResolvedValue(undefined);

    for (const env of ["", "preview", "development"]) {
      vi.stubEnv("VERCEL_ENV", env);
      const response = await postRedirects();
      expect(response.status, env || "unset").toBe(200);
    }
    expect(replaceMcpClientRedirectUris).toHaveBeenCalledTimes(3);
  });
});

describe("0187 MCP redirect allowlist migration", () => {
  const migrationsDir = resolve(
    import.meta.dirname,
    "../../../../../db/migrations",
  );

  it("is journal entry 0187 and updates only the two client allowlists", () => {
    const sql = readFileSync(
      resolve(migrationsDir, "0187_mcp_client_redirects.sql"),
      "utf8",
    );
    const down = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../../db/rollbacks/0187_mcp_client_redirects.down.sql",
      ),
      "utf8",
    );
    const journal = JSON.parse(
      readFileSync(resolve(migrationsDir, "meta/_journal.json"), "utf8"),
    ) as { entries: { idx: number; tag: string }[] };

    expect(sql).toContain("'https://grok.com/connectors-oauth-exchange-code/'");
    expect(sql).toContain("'https://www.cursor.com/agents/mcp/oauth/callback'");
    expect(sql).toContain("'cursor://anysphere.cursor-mcp/oauth/callback'");
    expect(sql).toContain("'http://localhost:8787/callback'");
    expect(sql).toContain(`WHERE "client_id" = 'grok-bot'`);
    expect(sql).toContain(`WHERE "client_id" = 'cursor'`);
    expect(sql).not.toMatch(/\bINSERT\b/i);
    expect(sql.match(/"client_id" = '([^']+)'/g)).toEqual([
      `"client_id" = 'grok-bot'`,
      `"client_id" = 'cursor'`,
    ]);
    expect(sql).toContain("local Cursor MCP callback");
    expect(sql).toContain("exact only");
    expect(sql).toContain("0186_mcp_connector_captain_app");
    expect(sql).toContain("0187_mcp_client_redirects");
    expect(sql).toContain("db/rollbacks/0187_mcp_client_redirects.down.sql");
    expect(sql).toContain(
      "db/rollbacks/0187_mcp_client_redirects.KILL-SWITCH-deny-all.sql",
    );
    expect(down).toContain(
      "'https://grok.com/connectors-oauth-exchange-code/'",
    );
    expect(down).toContain(
      "'https://www.cursor.com/agents/mcp/oauth/callback'",
    );
    expect(down).toContain("'cursor://anysphere.cursor-mcp/oauth/callback'");
    expect(down).toContain("'http://localhost:8787/callback'");
    expect(down).toContain(`WHERE "client_id" = 'grok-bot'`);
    expect(down).toContain(`WHERE "client_id" = 'cursor'`);
    expect(down).not.toContain(`SET "redirect_uris" = '{}'::text[]`);
    expect(down.toLowerCase()).toContain("no-op");

    const killSwitch = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../../db/rollbacks/0187_mcp_client_redirects.KILL-SWITCH-deny-all.sql",
      ),
      "utf8",
    );
    expect(killSwitch).toMatch(/not a rollback/i);
    expect(killSwitch).toContain(`SET "redirect_uris" = '{}'::text[]`);
    expect(killSwitch).toContain(`WHERE "client_id" = 'grok-bot'`);
    expect(killSwitch).toContain(`WHERE "client_id" = 'cursor'`);

    const entry = journal.entries.find(
      (row) => row.tag === "0187_mcp_client_redirects",
    );
    expect(entry?.idx).toBe(187);
    expect(Math.max(...journal.entries.map((row) => row.idx))).toBe(
      journal.entries.length - 1,
    );
  });
});

describe("0188 grok redirect clear migration", () => {
  const migrationsDir = resolve(
    import.meta.dirname,
    "../../../../../db/migrations",
  );

  it("is journal entry 0188 and clears only the grok allowlist", () => {
    const sql = readFileSync(
      resolve(migrationsDir, "0188_mcp_grok_redirects.sql"),
      "utf8",
    );
    const down = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../../db/rollbacks/0188_mcp_grok_redirects.down.sql",
      ),
      "utf8",
    );
    const journal = JSON.parse(
      readFileSync(resolve(migrationsDir, "meta/_journal.json"), "utf8"),
    ) as { entries: { idx: number; tag: string }[] };

    const body = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    expect(body).toBe(
      `UPDATE "mcp_oauth_clients" SET "redirect_uris" = '{}'::text[] WHERE "client_id" = 'grok';`,
    );
    expect(sql).toContain("app.westara.io");
    expect(sql).toContain("127.0.0.1:6274");
    expect(sql).toContain("MCP Inspector");
    expect(sql).toContain("#95");
    expect(sql).toContain("until its callback is published");
    expect(sql).toContain("db/rollbacks/0188_mcp_grok_redirects.down.sql");
    expect(sql).not.toMatch(/https?:\/\//);
    expect(sql).not.toContain("grok-bot");
    expect(sql).not.toContain("'cursor'");

    const downBody = down
      .split("\n")
      .filter((line) => line.trim() !== "" && !line.trim().startsWith("--"))
      .join("\n");
    expect(downBody).toBe("");
    expect(down.toLowerCase()).toContain("not restored");
    expect(down.toLowerCase()).toContain("undocumented");
    expect(down).toContain("the owner's yes");
    expect(down).not.toMatch(/\b(UPDATE|INSERT|DELETE)\b/);

    const entry = journal.entries.find(
      (row) => row.tag === "0188_mcp_grok_redirects",
    );
    expect(entry?.idx).toBe(188);
    expect(Math.max(...journal.entries.map((row) => row.idx))).toBe(
      journal.entries.length - 1,
    );
  });
});
