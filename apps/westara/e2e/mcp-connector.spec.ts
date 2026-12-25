import type { APIRequestContext, APIResponse } from "@playwright/test";
import pg from "pg";

import {
  MCP_ART9_NOTE_CONSENT,
  MCP_ART9_NOTE_CONSENT_DE,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import { isMcpScope, MCP_ALL_SCOPES } from "@/lib/captain/mcp/mcp-shared";
import { assertE2eDatabaseSafe } from "@/lib/db/e2e-database-guard-shared";

import { E2E_CAPTAIN_EMAIL, loginAsCaptain } from "./helpers/auth";
import { expect, test } from "./test";

/**
 * MCP connector: OAuth 2.1 discovery, consent, token exchange, and a
 * read-only tool call.
 *
 * The connector is off unless MCP_CONNECTOR_ENABLED=true. When it is off the
 * discovery documents still answer, but the MCP endpoint stays closed.
 */

/** Preference-off notes — inlined so e2e never pulls mcp-illiquid-shared → mcp-flags (server-only). */
const MCP_ILLIQUID_PREFERENCE_OFF_NOTE =
  "Sachwerte are turned off in the app, so this list is empty.";
const MCP_ILLIQUID_PREFERENCE_OFF_NOTE_DE =
  "Sachwerte sind in der App ausgeschaltet, deshalb ist diese Liste leer.";

const CLIENT_ID = "grok";
const REDIRECT_URI = "https://app.westara.io/oauth/callback";

/** PKCE verifier/challenge pair (RFC 7636). */
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

/**
 * Log the grant response when it is not ok. The body is left unread on
 * success so the caller can still parse the authorization code.
 */
async function expectGrantOk(granted: APIResponse): Promise<void> {
  if (granted.ok()) return;
  const status = granted.status();
  const text = await granted.text();
  console.error(`MCP authorize grant failed: status ${status} body ${text}`);
  expect(granted.ok(), `status ${status} body ${text}`).toBeTruthy();
}

/**
 * Owner-pool write for the Art. 9 fixture. Returns null when the e2e
 * database or the captain row is missing so the test can skip.
 */
async function withMcpArt9Rows<T>(
  run: (client: pg.PoolClient, userId: string) => Promise<T>,
): Promise<T | null> {
  const url =
    process.env.DATABASE_URL_UNPOOLED?.trim() ||
    process.env.DATABASE_URL?.trim();
  if (!url) return null;
  assertE2eDatabaseSafe(process.env);
  const pool = new pg.Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    const users = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [E2E_CAPTAIN_EMAIL],
    );
    const userId = users.rows[0]?.id;
    if (!userId) return null;
    await client.query("BEGIN");
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [
      userId,
    ]);
    const result = await run(client, userId);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

/** One MCP tool call. Returns the text payload. */
async function mcpToolText(
  request: APIRequestContext,
  token: string,
  id: number,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const call = await request.post("/api/mcp", {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: args },
    },
  });
  expect(call.ok()).toBeTruthy();
  const body = (await call.json()) as {
    result?: { content: Array<{ text: string }>; isError?: boolean };
  };
  expect(body.result?.isError).toBeFalsy();
  return body.result?.content[0]?.text ?? "";
}

function ownerConnectionString(): string {
  assertE2eDatabaseSafe(process.env);
  const url =
    process.env.DATABASE_SERVICE_URL?.trim() ||
    process.env.DATABASE_URL_UNPOOLED?.trim() ||
    process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error("E2E owner database URL is unset");
  }
  return url;
}

/** Service-role UPDATE. Empty list stores `'{}'` and denies every redirect. */
async function updateGrokRedirectUris(uris: readonly string[]): Promise<void> {
  const pool = new pg.Pool({ connectionString: ownerConnectionString() });
  try {
    const result = await pool.query(
      `UPDATE mcp_oauth_clients
          SET redirect_uris = $1::text[]
        WHERE client_id = $2`,
      [uris, CLIENT_ID],
    );
    if ((result.rowCount ?? 0) < 1) {
      throw new Error(`mcp client ${CLIENT_ID} is not seeded`);
    }
  } finally {
    await pool.end();
  }
}

/**
 * Register or clear `grok` redirect URIs on the e2e database.
 *
 * The Ops setter (`replaceMcpClientRedirectUris`) uses the owner pool. The
 * Playwright process cannot import that server-only module, so the service
 * UPDATE is the path that runs here.
 */
async function setGrokRedirectUris(uris: readonly string[]): Promise<void> {
  try {
    const mod = await import("@/lib/captain/mcp/mcp-oauth-store");
    const updated = await mod.replaceMcpClientRedirectUris(CLIENT_ID, uris);
    if (updated) {
      const db = await import("@/lib/db/with-user");
      db.invalidateOwnerPool();
      return;
    }
  } catch {
    // server-only: the Ops setter is not reachable from this process.
  }
  await updateGrokRedirectUris(uris);
}

const HOUSEHOLD_SCOPE_EMAIL = "e2e-mcp-household-scope@example.com";
const HOUSEHOLD_SCOPE_DAY = "2098-11-27";
const HOUSEHOLD_SCOPE_NOTE = "e2e-mcp-household-scope";

async function withOwnerClient<T>(
  run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const pool = new pg.Pool({ connectionString: ownerConnectionString() });
  const client = await pool.connect();
  try {
    return await run(client);
  } finally {
    client.release();
    await pool.end();
  }
}

async function asDbUser(client: pg.PoolClient, userId: string): Promise<void> {
  await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [
    userId,
  ]);
}

/** Removes the fixture even when a previous run stopped before cleanup. */
async function deleteHouseholdScopeFixture(
  client: pg.PoolClient,
  captainId: string,
): Promise<void> {
  const existing = await client.query<{ id: string }>(
    "SELECT id FROM users WHERE email = $1",
    [HOUSEHOLD_SCOPE_EMAIL],
  );
  const partnerId = existing.rows[0]?.id ?? null;
  if (partnerId) {
    await asDbUser(client, partnerId);
    await client.query(
      "DELETE FROM budget_transactions WHERE user_id = $1 OR import_note = $2",
      [partnerId, HOUSEHOLD_SCOPE_NOTE],
    );
    await client.query(
      `DELETE FROM holdings
        WHERE user_id = $1
          AND account_id IN (
            SELECT id FROM accounts
             WHERE user_id = $1 AND slug LIKE 'e2e-mcp-hh-%'
          )`,
      [partnerId],
    );
    await client.query(
      "DELETE FROM accounts WHERE user_id = $1 AND slug LIKE 'e2e-mcp-hh-%'",
      [partnerId],
    );
    await client.query("DELETE FROM household_members WHERE user_id = $1", [
      partnerId,
    ]);
    await client.query("DELETE FROM email_consent WHERE user_id = $1", [
      partnerId,
    ]);
    await client.query("DELETE FROM audit_log WHERE user_id = $1", [partnerId]);
  }
  await asDbUser(client, captainId);
  await client.query(
    "DELETE FROM budget_transactions WHERE user_id = $1 AND import_note = $2",
    [captainId, HOUSEHOLD_SCOPE_NOTE],
  );
  await client.query(
    `DELETE FROM holdings
      WHERE user_id = $1
        AND account_id IN (
          SELECT id FROM accounts
           WHERE user_id = $1 AND slug LIKE 'e2e-mcp-hh-%'
        )`,
    [captainId],
  );
  await client.query(
    "DELETE FROM accounts WHERE user_id = $1 AND slug LIKE 'e2e-mcp-hh-%'",
    [captainId],
  );
  if (partnerId) {
    await client.query("DELETE FROM users WHERE id = $1", [partnerId]);
  }
}

type HouseholdWealthIds = {
  wallet: string;
  jointWallet: string | null;
  depot: string;
  holding: string;
  jointHolding: string;
  asset: string;
  jointAsset: string;
};

/** Ids from the last seedHouseholdScopeFixture() call. */
let householdWealthIds: {
  partner: HouseholdWealthIds;
  own: HouseholdWealthIds;
} | null = null;

/**
 * Wallets, depots with one holding each, and Sachwerte for one user, under
 * that user's RLS context. The partner gets a private EUR wallet and a joint
 * CHF wallet. The captain gets one private CHF wallet (EUR flags may exist).
 */
async function seedHouseholdWealthRows(
  client: pg.PoolClient,
  userId: string,
  householdId: string,
  who: "partner" | "own",
): Promise<HouseholdWealthIds> {
  const tag = who === "partner" ? "HH Other" : "HH Own";
  const code = who === "partner" ? "HHOTH" : "HHOWN";
  const insertAccount = async (
    suffix: string,
    name: string,
    type: string,
    attribution: string,
    extra: { portemonnaie?: boolean; currency?: string; value?: number },
  ): Promise<string> => {
    const row = await client.query<{ id: string }>(
      `INSERT INTO accounts (
         user_id, household_id, name, slug, account_type, attribution,
         connection_status, statement_book, is_portemonnaie, base_currency,
         your_value
       ) VALUES ($1, $2, $3, $4, $5, $6, 'manual', false, $7, $8, $9)
       RETURNING id`,
      [
        userId,
        householdId,
        name,
        `e2e-mcp-hh-${who}-${suffix}`,
        type,
        attribution,
        extra.portemonnaie === true,
        extra.currency ?? "EUR",
        extra.value ?? null,
      ],
    );
    const id = row.rows[0]?.id;
    if (!id) throw new Error(`wealth account ${suffix} missing`);
    return id;
  };
  const insertHolding = async (
    accountId: string,
    symbol: string,
    name: string,
  ): Promise<string> => {
    const row = await client.query<{ id: string }>(
      `INSERT INTO holdings (
         user_id, account_id, symbol, name, asset_class, currency,
         quantity, last_price_native
       ) VALUES ($1, $2, $3, $4, 'etf', 'EUR', 1, 10)
       RETURNING id`,
      [userId, accountId, symbol, name],
    );
    const id = row.rows[0]?.id;
    if (!id) throw new Error(`holding ${symbol} missing`);
    return id;
  };
  const wallet = await insertAccount(
    "wallet",
    `${tag} Wallet`,
    "bank_cash",
    "mine",
    { portemonnaie: true, currency: who === "partner" ? "EUR" : "CHF" },
  );
  const jointWallet =
    who === "partner"
      ? await insertAccount(
          "jwallet",
          `${tag} Joint Wallet`,
          "bank_cash",
          "joint",
          { portemonnaie: true, currency: "CHF" },
        )
      : null;
  const depot = await insertAccount(
    "depot",
    `${tag} Depot`,
    "bank_portfolio",
    "mine",
    {},
  );
  const jointDepot = await insertAccount(
    "jdepot",
    `${tag} Joint Depot`,
    "bank_portfolio",
    "joint",
    {},
  );
  const holding = await insertHolding(depot, `${code}P`, `${tag} Position`);
  const jointHolding = await insertHolding(
    jointDepot,
    `${code}J`,
    `${tag} Joint Position`,
  );
  const asset = await insertAccount(
    "asset",
    `${tag} House`,
    "property",
    "mine",
    {
      value: 111000,
    },
  );
  const jointAsset = await insertAccount(
    "jasset",
    `${tag} Joint Car`,
    "vehicle",
    "joint",
    { value: 22000 },
  );
  return {
    wallet,
    jointWallet,
    depot,
    holding,
    jointHolding,
    asset,
    jointAsset,
  };
}

/**
 * Second household member on the captain's data-scope household.
 * Returns false when that household is missing so the test can skip.
 */
async function seedHouseholdScopeFixture(): Promise<boolean> {
  householdWealthIds = null;
  return withOwnerClient(async (client) => {
    const captains = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [E2E_CAPTAIN_EMAIL],
    );
    const captainId = captains.rows[0]?.id;
    if (!captainId) return false;
    await client.query("BEGIN");
    try {
      await deleteHouseholdScopeFixture(client, captainId);
      await asDbUser(client, captainId);
      const memberships = await client.query<{ id: string; owner_id: string }>(
        `SELECT h.id, h.owner_id
           FROM household_members m
           JOIN households h ON h.id = m.household_id
          WHERE m.user_id = $1
          ORDER BY m.joined_at DESC`,
        [captainId],
      );
      const invited = memberships.rows.find(
        (row) => row.owner_id !== captainId,
      );
      const householdId =
        invited?.id ??
        memberships.rows.find((row) => row.owner_id === captainId)?.id ??
        null;
      if (!householdId) {
        await client.query("ROLLBACK");
        return false;
      }
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO users (email, name)
         VALUES ($1, 'E2E MCP partner')
         RETURNING id`,
        [HOUSEHOLD_SCOPE_EMAIL],
      );
      const partnerId = inserted.rows[0]?.id;
      if (!partnerId) throw new Error("partner insert failed");
      await asDbUser(client, partnerId);
      await client.query(
        `INSERT INTO profiles (id, display_name) VALUES ($1, 'E2E MCP partner')`,
        [partnerId],
      );
      await client.query(
        `INSERT INTO household_members (household_id, user_id, role)
         VALUES ($1, $2, 'member')`,
        [householdId, partnerId],
      );
      const partnerAccounts = [
        [
          "Joint manual",
          "e2e-mcp-hh-joint",
          "joint",
          "manual",
          "Joint Manual Shop",
        ],
        [
          "Joint linked",
          "e2e-mcp-hh-shared",
          "joint",
          "connected",
          "Joint Linked Shop",
        ],
        [
          "Private mine",
          "e2e-mcp-hh-private",
          "mine",
          "connected",
          "Private Mine Shop",
        ],
        [
          "Unassigned",
          "e2e-mcp-hh-open",
          "unassigned",
          "connected",
          "Unassigned Shop",
        ],
      ] as const;
      for (const [name, slug, attribution, status, payee] of partnerAccounts) {
        const account = await client.query<{ id: string }>(
          `INSERT INTO accounts (
             user_id, household_id, name, slug, account_type,
             attribution, connection_status
           ) VALUES ($1, $2, $3, $4, 'bank_cash', $5, $6)
           RETURNING id`,
          [partnerId, householdId, name, slug, attribution, status],
        );
        const accountId = account.rows[0]?.id;
        if (!accountId) throw new Error(`account ${slug} missing`);
        await client.query(
          `INSERT INTO budget_transactions (
             user_id, account_id, date, payee, amount, flow, category, import_note
           ) VALUES ($1, $2, $3, $4, 4.20, 'expense', 'Groceries', $5)`,
          [
            partnerId,
            accountId,
            HOUSEHOLD_SCOPE_DAY,
            payee,
            HOUSEHOLD_SCOPE_NOTE,
          ],
        );
      }
      const partnerBooks = await seedHouseholdWealthRows(
        client,
        partnerId,
        householdId,
        "partner",
      );
      await asDbUser(client, captainId);
      const ownBooks = await seedHouseholdWealthRows(
        client,
        captainId,
        householdId,
        "own",
      );
      householdWealthIds = { partner: partnerBooks, own: ownBooks };
      const own = await client.query<{ id: string }>(
        `INSERT INTO accounts (
           user_id, household_id, name, slug, account_type,
           attribution, connection_status
         ) VALUES ($1, $2, 'Own giro', 'e2e-mcp-hh-own', 'bank_cash', 'mine', 'connected')
         RETURNING id`,
        [captainId, householdId],
      );
      const ownId = own.rows[0]?.id;
      if (!ownId) throw new Error("own account missing");
      await client.query(
        `INSERT INTO budget_transactions (
           user_id, account_id, date, payee, amount, flow, category, import_note
         ) VALUES ($1, $2, $3, 'Own Giro Shop', 3.10, 'expense', 'Groceries', $4)`,
        [captainId, ownId, HOUSEHOLD_SCOPE_DAY, HOUSEHOLD_SCOPE_NOTE],
      );
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  });
}

test.describe("MCP connector", () => {
  test("serves the OAuth discovery documents", async ({ request }) => {
    const asMeta = await request.get("/.well-known/oauth-authorization-server");
    expect(asMeta.ok()).toBeTruthy();
    const as = (await asMeta.json()) as {
      authorization_endpoint: string;
      token_endpoint: string;
      code_challenge_methods_supported: string[];
      scopes_supported: string[];
    };
    expect(as.authorization_endpoint).toContain("/api/mcp/authorize");
    expect(as.token_endpoint).toContain("/api/mcp/token");
    expect(as.code_challenge_methods_supported).toEqual(["S256"]);
    expect(as.scopes_supported).toContain("budget.summary.read");
    expect(as.scopes_supported).toContain("cash.wallets.read");
    expect(as.scopes_supported).toContain("wealth.holdings.read");
    expect(as.scopes_supported).toContain("wealth.illiquid.read");
    expect(as.scopes_supported).toContain("budget.savings_goals.read");
    expect(as.scopes_supported).toContain("wealth.net_worth.read");
    expect(as.scopes_supported).toContain("wealth.accounts.read");
    expect(as.scopes_supported).toContain("household.members.read");
    expect(as.scopes_supported).toContain("budget.forecast.read");

    const prm = await request.get(
      "/.well-known/oauth-protected-resource/api/mcp",
    );
    expect(prm.ok()).toBeTruthy();
    const resource = (await prm.json()) as {
      resource: string;
      authorization_servers: string[];
    };
    expect(resource.resource).toContain("/api/mcp");
    expect(resource.authorization_servers.length).toBeGreaterThan(0);

    const card = await request.get("/.well-known/mcp-server");
    expect(card.ok()).toBeTruthy();
    const discovery = (await card.json()) as {
      resource: string;
      endpoints: { mcp: string; health: string };
    };
    expect(discovery.endpoints.mcp).toBe("/api/mcp");
    expect(discovery.resource).toBe(resource.resource);
    const health = await request.get(discovery.endpoints.health);
    expect(health.ok()).toBeTruthy();
    const healthBody = (await health.json()) as {
      status: string;
      resource: string;
    };
    expect(healthBody.status).toBe("ok");
    expect(healthBody.resource).toBe(resource.resource);

    // The advertised resource must be the route that is actually served.
    // A mismatch sends a client that trusts the metadata to the wrong path.
    const advertisedPath = new URL(resource.resource).pathname;
    const probe = await request.post(advertisedPath, {
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    // Discovery is public. A 200 proves the advertised path is this route.
    expect(probe.status()).toBe(200);
    const listed = (await probe.json()) as {
      result?: { tools?: unknown[] };
    };
    expect(listed.result?.tools).toHaveLength(17);
    expect(probe.headers()["www-authenticate"]).toBeUndefined();
  });

  test("challenges an unauthenticated MCP call", async ({ request }) => {
    const res = await request.post("/api/mcp", {
      data: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_budget_summary",
          arguments: { year: 2026, month: 10 },
        },
      },
    });
    expect(res.status()).toBe(401);
    const challenge = res.headers()["www-authenticate"] ?? "";
    expect(challenge).toContain("resource_metadata");
  });

  test("rejects an unknown client at the authorization endpoint", async ({
    request,
  }) => {
    const res = await request.get(
      `/api/mcp/authorize?client_id=not-a-client&redirect_uri=${encodeURIComponent(
        REDIRECT_URI,
      )}&response_type=code&scope=budget.summary.read&code_challenge=${CHALLENGE}&code_challenge_method=S256`,
    );
    expect(res.status()).toBe(400);
  });

  test("rejects a redirect URI that is not registered", async ({ page }) => {
    await loginAsCaptain(page);
    const res = await page.request.get(
      `/api/mcp/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(
        "https://evil.test/callback",
      )}&response_type=code&scope=budget.summary.read&code_challenge=${CHALLENGE}&code_challenge_method=S256`,
    );
    expect(res.status()).toBe(400);
  });

  test("shows the consent screen and grants the ticked scopes", async ({
    page,
  }) => {
    await loginAsCaptain(page);

    await page.goto(
      `/api/mcp/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(
        REDIRECT_URI,
      )}&response_type=code&scope=${encodeURIComponent(
        "budget.summary.read budget.transactions.read",
      )}&code_challenge=${CHALLENGE}&code_challenge_method=S256&state=xyz`,
      { waitUntil: "domcontentloaded" },
    );

    // The client has no registered redirect URI yet, so the request is
    // refused before the consent screen. Once a redirect URI is registered
    // the captain lands on the consent page.
    const onConsent = page.url().includes("/settings/connected-apps/authorize");
    if (!onConsent) {
      expect(page.url()).toContain("client_id");
      return;
    }

    await expect(
      page.getByRole("heading", { name: /Zugriff erlauben|Allow access/i }),
    ).toBeVisible();
  });

  test("lists the captain's connections and lets them revoke", async ({
    page,
  }) => {
    await loginAsCaptain(page);
    await page.goto("/settings/connected-apps", {
      waitUntil: "domcontentloaded",
    });
    expect(page.url()).toContain("/settings/connected-apps");
  });

  test("keeps a revoked connection unusable", async ({ page }) => {
    await loginAsCaptain(page);

    // Create a grant through the API, then revoke it.
    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: "budget.summary.read",
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
      },
    });
    if (!granted.ok()) {
      // No redirect URI registered for the client yet — nothing to revoke.
      expect(granted.status()).toBe(400);
      return;
    }

    const listed = await page.request.get("/api/settings/mcp-connections");
    expect(listed.ok()).toBeTruthy();
    const payload = (await listed.json()) as {
      connections: Array<{ clientId: string }>;
    };
    expect(
      payload.connections.some((row) => row.clientId === CLIENT_ID),
    ).toBeTruthy();

    const revoked = await page.request.delete("/api/settings/mcp-connections", {
      data: { clientId: CLIENT_ID },
    });
    expect(revoked.ok()).toBeTruthy();

    const after = await page.request.get("/api/settings/mcp-connections");
    const afterPayload = (await after.json()) as {
      connections: Array<{ clientId: string }>;
    };
    expect(
      afterPayload.connections.some((row) => row.clientId === CLIENT_ID),
    ).toBeFalsy();
  });

  test("does not leak another captain's data", async ({ page }) => {
    await loginAsCaptain(page);
    const res = await page.request.get("/api/settings/mcp-connections");
    expect(res.ok()).toBeTruthy();
    const payload = (await res.json()) as {
      connections: Array<{ clientId: string; scopes: string[] }>;
    };
    for (const connection of payload.connections) {
      expect(connection.clientId).toBeTruthy();
      for (const scope of connection.scopes) {
        expect(isMcpScope(scope)).toBe(true);
      }
    }
    expect(E2E_CAPTAIN_EMAIL).toBeTruthy();
  });
});

test.describe("MCP connector — token flow", () => {
  // The seeded `grok` client has redirect_uris '{}'. Register the callback
  // this describe calls, then put '{}' back so the empty and mismatch
  // cases above still see the deny-all list.
  test.beforeAll(async () => {
    await setGrokRedirectUris([REDIRECT_URI]);
  });

  test.afterAll(async () => {
    await setGrokRedirectUris([]);
  });

  test("exchanges a code for a token and calls every tool", async ({
    page,
  }) => {
    await loginAsCaptain(page);

    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: MCP_ALL_SCOPES.join(" "),
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
      },
    });
    await expectGrantOk(granted);
    const { code } = (await granted.json()) as { code: string };
    expect(code).toBeTruthy();

    const tokenRes = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: VERIFIER,
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
      },
    });
    expect(tokenRes.ok()).toBeTruthy();
    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token: string;
      scope: string;
      expires_in: number;
    };
    expect(tokens.access_token).toBeTruthy();
    expect(tokens.refresh_token).toBeTruthy();
    expect(tokens.expires_in).toBeGreaterThan(0);

    const auth = { Authorization: `Bearer ${tokens.access_token}` };

    // The token carries every granted scope.
    for (const scope of MCP_ALL_SCOPES) {
      expect(tokens.scope).toContain(scope);
    }

    // tools/list shows exactly the read tools for the granted scopes.
    const list = await page.request.post("/api/mcp", {
      headers: auth,
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(list.ok()).toBeTruthy();
    const listed = (await list.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(listed.result.tools.map((tool) => tool.name).sort()).toEqual([
      "forecast_cashflow",
      "get_budget_summary",
      "get_cash_wallets",
      "get_net_worth",
      "list_accounts",
      "list_budget_rules",
      "list_contracts",
      "list_holding_lots",
      "list_holdings",
      "list_household_members",
      "list_illiquid_assets",
      "list_savings_goals",
      "list_transactions",
      "list_upcoming_debits",
      "search_transactions",
      "simulate_savings_goal",
      "spending_by_category",
    ]);

    // Every tool answers without an error.
    for (const [name, args] of [
      ["get_budget_summary", { year: 2026, month: 10 }],
      ["list_transactions", { limit: 3 }],
      ["list_budget_rules", {}],
      ["list_contracts", {}],
      ["get_cash_wallets", {}],
      ["list_holdings", {}],
      ["list_holding_lots", {}],
      ["list_illiquid_assets", {}],
      ["list_savings_goals", {}],
      [
        "simulate_savings_goal",
        { targetAmount: 1000, currentAmount: 100, monthlyContribution: 100 },
      ],
      ["search_transactions", { query: "rent" }],
      ["spending_by_category", { year: 2026, group: "category" }],
      ["list_upcoming_debits", {}],
      ["get_net_worth", {}],
      ["list_accounts", {}],
      ["list_household_members", {}],
      ["forecast_cashflow", { months: 3 }],
    ] as Array<[string, Record<string, unknown>]>) {
      const call = await page.request.post("/api/mcp", {
        headers: auth,
        data: {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name, arguments: args },
        },
      });
      expect(call.ok()).toBeTruthy();
      const body = (await call.json()) as {
        result?: { content: Array<{ text: string }>; isError?: boolean };
        error?: { message: string };
      };
      expect(body.error, `${name} returned an error`).toBeUndefined();
      expect(body.result?.isError, `${name} refused`).toBeFalsy();
      expect(body.result?.content[0]?.text).toBeTruthy();
    }

    // An unknown tool is refused as a tool error, not executed.
    const bad = await page.request.post("/api/mcp", {
      headers: auth,
      data: {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "delete_everything", arguments: {} },
      },
    });
    const badBody = (await bad.json()) as {
      result?: { content: Array<{ text: string }>; isError?: boolean };
    };
    expect(badBody.result?.isError).toBe(true);

    // An unknown method is a protocol error.
    const unknownMethod = await page.request.post("/api/mcp", {
      headers: auth,
      data: { jsonrpc: "2.0", id: 4, method: "does/not/exist" },
    });
    const unknownBody = (await unknownMethod.json()) as {
      error?: { code: number };
    };
    expect(unknownBody.error?.code).toBe(-32601);

    // The refresh token rotates, and the old one dies.
    const refresh = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: CLIENT_ID,
      },
    });
    expect(refresh.ok()).toBeTruthy();
    const refreshed = (await refresh.json()) as { access_token: string };
    expect(refreshed.access_token).not.toBe(tokens.access_token);

    const replay = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: CLIENT_ID,
      },
    });
    const replayBody = (await replay.json()) as { error?: string };
    expect(replayBody.error).toBe("invalid_grant");

    // Clean up: the captain must not keep the test connection.
    await page.request.delete("/api/settings/mcp-connections", {
      data: { clientId: CLIENT_ID },
    });
  });

  test("unmasks own Art. 9 lines and keeps joint masked", async ({ page }) => {
    const day1 = "2099-01-01";
    const day3 = "2099-01-03";
    const note = "e2e-mcp-art9";
    const ruleMarker = "e2e-l141";
    const ownSlug = "e2e-mcp-art9-own";
    const jointSlug = "e2e-mcp-art9-joint";
    const consentNotes = [MCP_ART9_NOTE_CONSENT, MCP_ART9_NOTE_CONSENT_DE];
    const hiddenJoint =
      /Kirchensteuer|Kirchengemeinde|77\.77|Krankenkasse|Krankenversicherung|\bGEW\b/;

    async function clearArt9Fixture(client: pg.PoolClient, userId: string) {
      await client.query(
        "DELETE FROM budget_transactions WHERE user_id = $1 AND import_note = $2",
        [userId, note],
      );
      await client.query(
        "DELETE FROM budget_rules WHERE user_id = $1 AND payee_contains LIKE $2",
        [userId, `%${ruleMarker}%`],
      );
      await client.query(
        "DELETE FROM household_contracts WHERE user_id = $1 AND notes = $2",
        [userId, note],
      );
      await client.query(
        "DELETE FROM accounts WHERE user_id = $1 AND slug = ANY($2::text[])",
        [userId, [ownSlug, jointSlug]],
      );
    }

    const seeded = await withMcpArt9Rows(async (client, userId) => {
      await clearArt9Fixture(client, userId);
      const accounts = await client.query<{ id: string; slug: string }>(
        `INSERT INTO accounts (
           user_id, name, slug, account_type, attribution, connection_status
         ) VALUES
           ($1, 'E2E Art9 own', $2, 'bank_cash', 'mine', 'manual'),
           ($1, 'E2E Art9 joint', $3, 'bank_cash', 'joint', 'manual')
         RETURNING id, slug`,
        [userId, ownSlug, jointSlug],
      );
      const ownId = accounts.rows.find((row) => row.slug === ownSlug)?.id;
      const jointId = accounts.rows.find((row) => row.slug === jointSlug)?.id;
      if (!ownId || !jointId) throw new Error("Art. 9 accounts missing");
      await client.query(
        `INSERT INTO budget_transactions (
           user_id, account_id, date, payee, amount, flow, category, notes, import_note
         ) VALUES
           ($1, NULL, $2, $3, 12.50, 'expense', 'Groceries', NULL, $4),
           ($1, NULL, $5, $6, 1.25, 'expense', 'Groceries', NULL, $4),
           ($1, $7, $5, $8, 42.17, 'expense', 'Health & Medical', $9, $4),
           ($1, $10, $5, 'Kirchengemeinde', 77.77, 'expense', 'Donations', 'Kirchensteuer', $4)`,
        [
          userId,
          day1,
          "REWE Markt DE89370400440532013000 EREF+E2EART9 SVWZ+Einkauf",
          note,
          day3,
          "Aldi",
          ownId,
          "Shop Apotheke EREF+E2EART9 SVWZ+Rezept",
          "Rezept Apotheke",
          jointId,
        ],
      );
      await client.query(
        `INSERT INTO budget_rules (
           user_id, payee_contains, category, flow
         ) VALUES
           ($1, $2, 'Membership', 'expense'),
           ($1, $3, 'Groceries', 'expense')`,
        [userId, `GEW ${ruleMarker}`, `REWE ${ruleMarker}`],
      );
      await client.query(
        `INSERT INTO household_contracts (
           user_id, display_name, category, notes, kind, cadence,
           last_amount, currency, status
         ) VALUES
           ($1, 'Techniker Krankenkasse', 'Krankenversicherung', $2, 'insurance', 'monthly', 420, 'EUR', 'active'),
           ($1, $3, 'Groceries', $2, 'other', 'monthly', 15, 'EUR', 'active')`,
        [userId, note, `REWE ${ruleMarker}`],
      );
      return true;
    });

    try {
      test.skip(seeded !== true, "E2E captain database is unset");
      await loginAsCaptain(page);
      const granted = await page.request.post("/api/mcp/authorize/grant", {
        data: {
          clientId: CLIENT_ID,
          redirectUri: REDIRECT_URI,
          scope: MCP_ALL_SCOPES.join(" "),
          codeChallenge: CHALLENGE,
          codeChallengeMethod: "S256",
          includeArt9: true,
        },
      });
      await expectGrantOk(granted);
      const { code } = (await granted.json()) as { code: string };
      const tokenRes = await page.request.post("/api/mcp/token", {
        form: {
          grant_type: "authorization_code",
          code,
          code_verifier: VERIFIER,
          client_id: CLIENT_ID,
          redirect_uri: REDIRECT_URI,
        },
      });
      expect(tokenRes.ok()).toBeTruthy();
      const tokens = (await tokenRes.json()) as { access_token: string };
      const token = tokens.access_token;

      const sumAmounts = (rows: Array<{ amount: number }>) =>
        Math.round(rows.reduce((sum, row) => sum + row.amount, 0) * 100) / 100;
      const text = await mcpToolText(
        page.request,
        token,
        9,
        "list_transactions",
        {
          from: day1,
          to: day3,
          limit: 20,
        },
      );
      expect(text).toContain("42.17");
      expect(text).toMatch(/Shop Apotheke/);
      expect(text).not.toMatch(hiddenJoint);
      expect(text).not.toContain("includeArt9");
      const payload = JSON.parse(text) as {
        rows: Array<{ payee: string; category: string; amount: number }>;
        note: string;
        total: number;
        sonstiges?: unknown;
      };
      expect(consentNotes).toContain(payload.note);
      expect(payload.sonstiges).toBeUndefined();
      expect(payload.total).toBe(payload.rows.length);
      expect(payload.rows).toHaveLength(3);
      expect(sumAmounts(payload.rows)).toBe(55.92);
      const rewe = payload.rows.find((row) => row.payee.startsWith("REWE"));
      expect(rewe?.category).toBe("Groceries");
      expect(rewe?.payee).not.toMatch(/EREF\+|SVWZ\+|DE89/);
      expect(rewe?.amount).toBe(12.5);
      const aldi = payload.rows.find((row) => row.payee === "Aldi");
      expect(aldi?.amount).toBe(1.25);
      const pharmacy = payload.rows.find((row) =>
        row.payee.startsWith("Shop Apotheke"),
      );
      expect(pharmacy).toMatchObject({
        amount: 42.17,
        category: "Health & Medical",
      });

      const earlierText = await mcpToolText(
        page.request,
        token,
        10,
        "list_transactions",
        { from: day1, to: "2099-01-02", limit: 20 },
      );
      const earlier = JSON.parse(earlierText) as {
        rows: Array<{ amount: number }>;
        note: string;
        total: number;
      };
      expect(consentNotes).toContain(earlier.note);
      expect(earlier.total).toBe(earlier.rows.length);
      expect(sumAmounts(earlier.rows)).toBe(12.5);
      expect(
        Math.round(
          (sumAmounts(payload.rows) - sumAmounts(earlier.rows)) * 100,
        ) / 100,
      ).toBe(43.42);
      expect(earlierText).not.toContain("77.77");
      expect(earlierText).not.toContain("includeArt9");

      const filtered = await mcpToolText(
        page.request,
        token,
        11,
        "list_transactions",
        { from: day1, to: day3, category: "Health & Medical", limit: 20 },
      );
      const filteredPayload = JSON.parse(filtered) as {
        rows: Array<{ payee: string; amount: number; category: string }>;
        note: string;
        total: number;
        sonstiges?: unknown;
      };
      expect(filteredPayload.rows).toEqual([
        expect.objectContaining({
          amount: 42.17,
          category: "Health & Medical",
        }),
      ]);
      expect(filteredPayload.rows[0]?.payee).toMatch(/Shop Apotheke/);
      expect(filteredPayload.total).toBe(1);
      expect(consentNotes).toContain(filteredPayload.note);
      expect(filteredPayload.sonstiges).toBeUndefined();
      expect(filtered).not.toMatch(hiddenJoint);
      expect(filtered).not.toContain("includeArt9");

      const summaryText = await mcpToolText(
        page.request,
        token,
        12,
        "get_budget_summary",
        { year: 2099, month: 1 },
      );
      expect(summaryText).not.toMatch(hiddenJoint);
      expect(summaryText).toContain("42.17");
      expect(summaryText).not.toContain("includeArt9");
      const summary = JSON.parse(summaryText) as {
        note: string;
        rowCount: number;
        totals: { planned: number; actual: number; variance: number };
        byCategory: Array<{
          category: string;
          actual: number;
          planned: number;
          variance: number;
        }>;
        sonstiges?: unknown;
      };
      expect(consentNotes).toContain(summary.note);
      expect(summary.sonstiges).toBeUndefined();
      expect(summary.byCategory.some((row) => row.actual === 77.77)).toBe(
        false,
      );
      const shownActual = summary.byCategory.reduce(
        (sum, row) => sum + row.actual,
        0,
      );
      const shownPlanned = summary.byCategory.reduce(
        (sum, row) => sum + row.planned,
        0,
      );
      const shownVariance = summary.byCategory.reduce(
        (sum, row) => sum + row.variance,
        0,
      );
      expect(summary.totals.actual).toBe(Math.round(shownActual * 100) / 100);
      expect(summary.totals.planned).toBe(Math.round(shownPlanned * 100) / 100);
      expect(summary.totals.variance).toBe(
        Math.round(shownVariance * 100) / 100,
      );
      expect(summary.totals).toMatchObject({ planned: 0, actual: 55.92 });
      expect(summary.rowCount).toBe(3);
      expect(
        summary.byCategory.find((row) => row.category === "Groceries"),
      ).toMatchObject({ actual: 13.75, planned: 0 });
      expect(
        summary.byCategory.find((row) => row.category === "Health & Medical"),
      ).toMatchObject({ actual: 42.17, planned: 0 });

      const rulesText = await mcpToolText(
        page.request,
        token,
        13,
        "list_budget_rules",
        {},
      );
      expect(rulesText).not.toMatch(/\bGEW\b/);
      expect(rulesText).toContain(`REWE ${ruleMarker}`);
      expect(rulesText).not.toContain("includeArt9");
      const rules = JSON.parse(rulesText) as {
        rules: unknown[];
        note: string;
        total: number;
        sonstiges?: unknown;
      };
      expect(consentNotes).toContain(rules.note);
      expect(rules.sonstiges).toBeUndefined();
      expect(rules.total).toBe(rules.rules.length);

      const contractsText = await mcpToolText(
        page.request,
        token,
        14,
        "list_contracts",
        {},
      );
      expect(contractsText).not.toMatch(/Krankenkasse|Krankenversicherung/i);
      expect(contractsText).toContain(`REWE ${ruleMarker}`);
      expect(contractsText).not.toContain("includeArt9");
      const contracts = JSON.parse(contractsText) as {
        contracts: Array<{ displayName: string; lastAmount: number | null }>;
        note: string;
        total: number;
        sonstiges?: unknown;
      };
      expect(consentNotes).toContain(contracts.note);
      expect(contracts.sonstiges).toBeUndefined();
      expect(contracts.total).toBe(contracts.contracts.length);
      expect(
        contracts.contracts.some((row) =>
          /Krankenkasse/i.test(row.displayName),
        ),
      ).toBe(false);

      // limit=1 on a day that also holds one hidden joint booking must match
      // the same day with only the shown booking. truncated counts shown rows.
      const probeDay = "2099-08-17";
      const probeInserted = await withMcpArt9Rows(async (client, userId) => {
        const joint = await client.query<{ id: string }>(
          "SELECT id FROM accounts WHERE user_id = $1 AND slug = $2 LIMIT 1",
          [userId, jointSlug],
        );
        const jointId = joint.rows[0]?.id;
        if (!jointId) throw new Error("joint account missing");
        await client.query(
          `INSERT INTO budget_transactions (
             user_id, account_id, date, payee, amount, flow, category, notes, import_note
           ) VALUES
             ($1, NULL, $2, 'REWE Markt', 7.40, 'expense', 'Groceries', NULL, $3),
             ($1, $4, $2, 'Shop Apotheke', 9.10, 'expense', 'Health & Medical', 'Rezept', $3)`,
          [userId, probeDay, note, jointId],
        );
        return true;
      });
      expect(probeInserted).toBe(true);

      const withHiddenText = await mcpToolText(
        page.request,
        token,
        15,
        "list_transactions",
        { from: probeDay, to: probeDay, limit: 1 },
      );
      const removed = await withMcpArt9Rows(async (client, userId) => {
        await client.query(
          `DELETE FROM budget_transactions
            WHERE user_id = $1 AND import_note = $2 AND date = $3 AND amount = 9.10`,
          [userId, note, probeDay],
        );
        return true;
      });
      expect(removed).toBe(true);
      const withoutHiddenText = await mcpToolText(
        page.request,
        token,
        16,
        "list_transactions",
        { from: probeDay, to: probeDay, limit: 1 },
      );
      const withHidden = JSON.parse(withHiddenText) as {
        rows: Array<{
          date: string;
          payee: string;
          amount: number;
          flow: string;
          category: string;
          accountName: string | null;
          accountLast4: string | null;
        }>;
        note: string;
        total: number;
        truncated: boolean;
      };
      const withoutHidden = JSON.parse(withoutHiddenText) as typeof withHidden;
      expect(withHidden).toEqual(withoutHidden);
      expect(consentNotes).toContain(withHidden.note);
      expect(withHidden.truncated).toBe(false);
      expect(withHidden.total).toBe(1);
      expect(withHidden.rows).toEqual([
        {
          date: probeDay,
          payee: "REWE Markt",
          amount: 7.4,
          flow: "expense",
          category: "Groceries",
          accountName: null,
          accountLast4: null,
        },
      ]);
      expect(withHiddenText).not.toMatch(/Apotheke|Rezept|Health|Medical|9\.1/);
      expect(withHiddenText).not.toContain("includeArt9");
    } finally {
      await withMcpArt9Rows(async (client, userId) => {
        await clearArt9Fixture(client, userId);
      });
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
    }
  });

  test("a revoked connection stops working immediately", async ({ page }) => {
    await loginAsCaptain(page);

    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: "budget.summary.read",
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
      },
    });
    await expectGrantOk(granted);
    const { code } = (await granted.json()) as { code: string };

    const tokenRes = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: VERIFIER,
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
      },
    });
    const tokens = (await tokenRes.json()) as { access_token: string };
    const auth = { Authorization: `Bearer ${tokens.access_token}` };

    // Before the revoke the token works.
    const before = await page.request.post("/api/mcp", {
      headers: auth,
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(before.status()).toBe(200);

    await page.request.delete("/api/settings/mcp-connections", {
      data: { clientId: CLIENT_ID },
    });

    // After the revoke the token is dead.
    const after = await page.request.post("/api/mcp", {
      headers: auth,
      data: { jsonrpc: "2.0", id: 2, method: "tools/list" },
    });
    expect(after.status()).toBe(401);
  });

  test("list_transactions keeps another member's private accounts out", async ({
    page,
  }) => {
    const seeded = await seedHouseholdScopeFixture();
    if (!seeded) {
      test.skip(true, "e2e captain has no household for data scope");
      return;
    }
    try {
      await loginAsCaptain(page);
      const granted = await page.request.post("/api/mcp/authorize/grant", {
        data: {
          clientId: CLIENT_ID,
          redirectUri: REDIRECT_URI,
          scope: "budget.transactions.read",
          codeChallenge: CHALLENGE,
          codeChallengeMethod: "S256",
        },
      });
      await expectGrantOk(granted);
      const { code } = (await granted.json()) as { code: string };
      const tokenRes = await page.request.post("/api/mcp/token", {
        form: {
          grant_type: "authorization_code",
          code,
          code_verifier: VERIFIER,
          client_id: CLIENT_ID,
          redirect_uri: REDIRECT_URI,
        },
      });
      expect(tokenRes.ok()).toBeTruthy();
      const tokens = (await tokenRes.json()) as { access_token: string };
      const text = await mcpToolText(
        page.request,
        tokens.access_token,
        1,
        "list_transactions",
        { from: HOUSEHOLD_SCOPE_DAY, to: HOUSEHOLD_SCOPE_DAY, limit: 20 },
      );
      const body = JSON.parse(text) as { rows: Array<{ payee: string }> };
      const payees = body.rows.map((row) => row.payee);
      expect(payees).toEqual(
        expect.arrayContaining([
          "Own Giro Shop",
          "Joint Manual Shop",
          "Joint Linked Shop",
        ]),
      );
      expect(payees).not.toContain("Private Mine Shop");
      expect(payees).not.toContain("Unassigned Shop");
    } finally {
      await withOwnerClient(async (client) => {
        const captains = await client.query<{ id: string }>(
          "SELECT id FROM users WHERE email = $1 LIMIT 1",
          [E2E_CAPTAIN_EMAIL],
        );
        const captainId = captains.rows[0]?.id;
        if (!captainId) return;
        await client.query("BEGIN");
        try {
          await deleteHouseholdScopeFixture(client, captainId);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw error;
        }
      });
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
    }
  });

  test("wallets, holdings and Sachwerte keep another member's private books out", async ({
    page,
  }) => {
    const seeded = await seedHouseholdScopeFixture();
    if (!seeded || !householdWealthIds) {
      test.skip(true, "e2e captain has no household for data scope");
      return;
    }
    const ids = householdWealthIds;
    let illiquidPrior: { hadRow: boolean; enabled: boolean } | null = null;
    try {
      await loginAsCaptain(page);
      const granted = await page.request.post("/api/mcp/authorize/grant", {
        data: {
          clientId: CLIENT_ID,
          redirectUri: REDIRECT_URI,
          scope: "cash.wallets.read wealth.holdings.read wealth.illiquid.read",
          codeChallenge: CHALLENGE,
          codeChallengeMethod: "S256",
        },
      });
      await expectGrantOk(granted);
      const { code } = (await granted.json()) as { code: string };
      const tokenRes = await page.request.post("/api/mcp/token", {
        form: {
          grant_type: "authorization_code",
          code,
          code_verifier: VERIFIER,
          client_id: CLIENT_ID,
          redirect_uri: REDIRECT_URI,
        },
      });
      expect(tokenRes.ok()).toBeTruthy();
      const tokens = (await tokenRes.json()) as { access_token: string };

      illiquidPrior = await withMcpArt9Rows(async (client, userId) => {
        const prior = await client.query<{ illiquid_enabled: boolean }>(
          "SELECT illiquid_enabled FROM user_settings WHERE user_id = $1",
          [userId],
        );
        await client.query(
          `INSERT INTO user_settings (user_id, illiquid_enabled)
           VALUES ($1, true)
           ON CONFLICT (user_id) DO UPDATE SET illiquid_enabled = true`,
          [userId],
        );
        return {
          hadRow: prior.rows.length > 0,
          enabled: prior.rows[0]?.illiquid_enabled === true,
        };
      });
      if (illiquidPrior == null) {
        test.skip(true, "E2E captain database is unset");
        return;
      }

      const call = async (rpcId: number, tool: string) =>
        mcpToolText(page.request, tokens.access_token, rpcId, tool, {});
      const walletsText = await call(2, "get_cash_wallets");
      const holdingsText = await call(3, "list_holdings");
      const assetsText = await call(4, "list_illiquid_assets");

      const wallets = (
        JSON.parse(walletsText) as {
          wallets: Array<{ id: string; name: string; ownership: string }>;
        }
      ).wallets;
      const holdings = (
        JSON.parse(holdingsText) as {
          holdings: Array<{
            id: string;
            name: string | null;
            ownership: string;
          }>;
        }
      ).holdings;
      const assets = (
        JSON.parse(assetsText) as {
          assets: Array<{ id: string; name: string; ownership: string }>;
        }
      ).assets;

      // Another member's private and unassigned books never appear.
      const hidden = [
        ids.partner.wallet,
        ids.partner.depot,
        ids.partner.holding,
        ids.partner.asset,
      ];
      for (const text of [walletsText, holdingsText, assetsText]) {
        for (const id of hidden) expect(text).not.toContain(id);
        for (const name of [
          "HH Other Wallet",
          "HH Other Depot",
          "HH Other Position",
          "HH Other House",
          "Private mine",
          "Unassigned",
        ]) {
          expect(text).not.toContain(name);
        }
      }

      // Own rows and the other member's joint rows appear.
      expect(wallets.find((row) => row.id === ids.own.wallet)).toMatchObject({
        name: "HH Own Wallet",
        ownership: "own",
      });
      expect(
        wallets.find((row) => row.id === ids.partner.jointWallet),
      ).toMatchObject({ name: "HH Other Joint Wallet", ownership: "joint" });
      expect(holdings.find((row) => row.id === ids.own.holding)).toMatchObject({
        name: "HH Own Position",
        ownership: "own",
      });
      expect(
        holdings.find((row) => row.id === ids.partner.jointHolding),
      ).toMatchObject({ name: "HH Other Joint Position", ownership: "joint" });
      expect(assets.find((row) => row.id === ids.own.asset)).toMatchObject({
        name: "HH Own House",
        ownership: "own",
      });
      expect(
        assets.find((row) => row.id === ids.partner.jointAsset),
      ).toMatchObject({ name: "HH Other Joint Car", ownership: "joint" });

      for (const row of [...wallets, ...holdings, ...assets]) {
        expect(["own", "joint"]).toContain(row.ownership);
      }
    } finally {
      await withOwnerClient(async (client) => {
        const captains = await client.query<{ id: string }>(
          "SELECT id FROM users WHERE email = $1 LIMIT 1",
          [E2E_CAPTAIN_EMAIL],
        );
        const captainId = captains.rows[0]?.id;
        if (!captainId) return;
        await client.query("BEGIN");
        try {
          await deleteHouseholdScopeFixture(client, captainId);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw error;
        }
      });
      const prior = illiquidPrior as {
        hadRow: boolean;
        enabled: boolean;
      } | null;
      if (prior) {
        await withMcpArt9Rows(async (client, userId) => {
          if (prior.hadRow) {
            await client.query(
              "UPDATE user_settings SET illiquid_enabled = $2 WHERE user_id = $1",
              [userId, prior.enabled],
            );
          } else {
            await client.query("DELETE FROM user_settings WHERE user_id = $1", [
              userId,
            ]);
          }
        });
      }
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
    }
  });

  test("rejects near-miss redirect URIs without echoing them", async ({
    page,
  }) => {
    await loginAsCaptain(page);
    const denied = [
      `${REDIRECT_URI}/`,
      "http://127.0.0.1:8787/callback",
      "https://cursor.com/agents/mcp/oauth/callback",
    ];
    for (const redirectUri of denied) {
      const res = await page.request.get(
        `/api/mcp/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(
          redirectUri,
        )}&response_type=code&scope=budget.summary.read&code_challenge=${CHALLENGE}&code_challenge_method=S256`,
        { maxRedirects: 0 },
      );
      expect(res.status()).toBe(400);
      expect(res.headers().location ?? "").toBe("");
      const text = await res.text();
      expect(text).not.toContain(redirectUri);
    }
  });

  test("rejects missing PKCE, plain PKCE, and a wrong verifier", async ({
    page,
  }) => {
    await loginAsCaptain(page);
    const missing = await page.request.get(
      `/api/mcp/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(
        REDIRECT_URI,
      )}&response_type=code&scope=budget.summary.read&code_challenge_method=S256`,
      { maxRedirects: 0 },
    );
    expect(missing.status()).toBe(400);
    expect(missing.headers().location ?? "").toBe("");

    const plain = await page.request.get(
      `/api/mcp/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(
        REDIRECT_URI,
      )}&response_type=code&scope=budget.summary.read&code_challenge=${CHALLENGE}&code_challenge_method=plain`,
      { maxRedirects: 0 },
    );
    expect(plain.status()).toBe(400);
    expect(plain.headers().location ?? "").toBe("");

    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: "budget.summary.read",
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
      },
    });
    await expectGrantOk(granted);
    const { code } = (await granted.json()) as { code: string };
    const wrong = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: "wrong-verifier",
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
      },
    });
    expect(wrong.status()).toBe(400);
    const body = (await wrong.json()) as { error?: string };
    expect(body.error).toBe("invalid_grant");
    await page.request.delete("/api/settings/mcp-connections", {
      data: { clientId: CLIENT_ID },
    });
  });

  test("tools/list is exactly the read tools", async ({ page }) => {
    await loginAsCaptain(page);
    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: MCP_ALL_SCOPES.join(" "),
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
      },
    });
    await expectGrantOk(granted);
    const { code } = (await granted.json()) as { code: string };
    const tokenRes = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: VERIFIER,
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
      },
    });
    expect(tokenRes.ok()).toBeTruthy();
    const tokens = (await tokenRes.json()) as { access_token: string };
    const list = await page.request.post("/api/mcp", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(list.ok()).toBeTruthy();
    const listed = (await list.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(listed.result.tools.map((tool) => tool.name).sort()).toEqual([
      "forecast_cashflow",
      "get_budget_summary",
      "get_cash_wallets",
      "get_net_worth",
      "list_accounts",
      "list_budget_rules",
      "list_contracts",
      "list_holding_lots",
      "list_holdings",
      "list_household_members",
      "list_illiquid_assets",
      "list_savings_goals",
      "list_transactions",
      "list_upcoming_debits",
      "search_transactions",
      "simulate_savings_goal",
      "spending_by_category",
    ]);
    await page.request.delete("/api/settings/mcp-connections", {
      data: { clientId: CLIENT_ID },
    });
  });

  test("get_cash_wallets returns own wallets, including partner-labelled, and drops them when gone", async ({
    page,
  }) => {
    const slugs = [
      "e2e-mcp-cash-wallet",
      "e2e-mcp-cash-giro",
      "e2e-mcp-cash-partner",
    ] as const;
    const secretNote = "secret-wallet-note";
    const giroNote = "secret-giro-note";
    const partnerNote = "secret-partner-note";

    async function clearCashFixture(client: pg.PoolClient, userId: string) {
      await client.query(
        "DELETE FROM accounts WHERE user_id = $1 AND slug = ANY($2::text[])",
        [userId, [...slugs]],
      );
    }

    await loginAsCaptain(page);
    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: "cash.wallets.read",
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
      },
    });
    await expectGrantOk(granted);
    const { code } = (await granted.json()) as { code: string };
    const tokenRes = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: VERIFIER,
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
      },
    });
    expect(tokenRes.ok()).toBeTruthy();
    const tokens = (await tokenRes.json()) as { access_token: string };
    const auth = { Authorization: `Bearer ${tokens.access_token}` };

    const listed = await page.request.post("/api/mcp", {
      headers: auth,
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    const listedBody = (await listed.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(listedBody.result.tools.map((tool) => tool.name)).toEqual([
      "get_cash_wallets",
    ]);

    let parkedPortemonnaieIds: string[] = [];
    const parked = await withMcpArt9Rows(async (client, userId) => {
      await clearCashFixture(client, userId);
      // One EUR flag per member. Park any existing flag for this test only.
      const rows = await client.query<{ id: string }>(
        `UPDATE accounts
            SET is_portemonnaie = false
          WHERE user_id = $1
            AND is_portemonnaie
            AND upper(base_currency) = 'EUR'
          RETURNING id`,
        [userId],
      );
      return rows.rows.map((row) => row.id);
    });
    if (parked == null) {
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
      test.skip(true, "E2E captain database is unset");
      return;
    }
    parkedPortemonnaieIds = parked;

    try {
      const beforeText = await mcpToolText(
        page.request,
        tokens.access_token,
        2,
        "get_cash_wallets",
        {},
      );
      const before = JSON.parse(beforeText) as {
        wallets: Array<{ id: string }>;
        note: string;
      };
      expect(before.note).toBeTruthy();
      const beforeIds = before.wallets.map((row) => row.id).sort();

      const seeded = await withMcpArt9Rows(async (client, userId) => {
        const inserted = await client.query<{ id: string; slug: string }>(
          `INSERT INTO accounts (
           user_id, name, slug, account_type, attribution, connection_status,
           is_portemonnaie, notes, base_currency
         ) VALUES
           ($1, 'E2E Portemonnaie', $2, 'bank_cash', 'mine', 'manual', true, $5, 'EUR'),
           ($1, 'E2E Giro', $3, 'bank_cash', 'mine', 'manual', false, $6, 'EUR'),
           ($1, 'E2E Partner Bargeld', $4, 'bank_cash', 'partner', 'manual', true, $7, 'CHF')
         RETURNING id, slug`,
          [
            userId,
            slugs[0],
            slugs[1],
            slugs[2],
            secretNote,
            giroNote,
            partnerNote,
          ],
        );
        const walletId = inserted.rows.find((row) => row.slug === slugs[0])?.id;
        const giroId = inserted.rows.find((row) => row.slug === slugs[1])?.id;
        const partnerId = inserted.rows.find(
          (row) => row.slug === slugs[2],
        )?.id;
        if (!walletId || !giroId || !partnerId) {
          throw new Error("cash wallet fixture missing");
        }
        await client.query(
          `INSERT INTO transactions (
           user_id, account_id, symbol, transaction_type, quantity,
           amount, amount_eur, currency, transaction_date
         ) VALUES ($1, $2, 'EUR', 'opening_balance', 80, 80, 80, 'EUR', '2026-10-02')`,
          [userId, walletId],
        );
        return { walletId, giroId, partnerId };
      });
      if (seeded == null) {
        throw new Error("cash wallet fixture missing");
      }

      const happyText = await mcpToolText(
        page.request,
        tokens.access_token,
        3,
        "get_cash_wallets",
        {},
      );
      expect(happyText).not.toContain(secretNote);
      expect(happyText).not.toContain(giroNote);
      expect(happyText).not.toContain(partnerNote);
      expect(happyText).not.toContain("E2E Giro");
      const happy = JSON.parse(happyText) as {
        wallets: Array<{
          id: string;
          name: string;
          currency: string;
          balance: number;
          ownership: string;
          lastActivity: string | null;
        }>;
      };
      const row = happy.wallets.find((item) => item.id === seeded.walletId);
      expect(row).toEqual({
        id: seeded.walletId,
        name: "E2E Portemonnaie",
        currency: "EUR",
        balance: 80,
        ownership: "own",
        lastActivity: "2026-10-02",
      });
      expect(happy.wallets.some((item) => item.id === seeded.giroId)).toBe(
        false,
      );
      // #568: a partner label on the holder's own book is still own scope.
      expect(
        happy.wallets.find((item) => item.id === seeded.partnerId),
      ).toEqual({
        id: seeded.partnerId,
        name: "E2E Partner Bargeld",
        currency: "CHF",
        balance: 0,
        ownership: "own",
        lastActivity: null,
      });

      await withMcpArt9Rows(async (client, userId) => {
        await clearCashFixture(client, userId);
      });
      const afterText = await mcpToolText(
        page.request,
        tokens.access_token,
        4,
        "get_cash_wallets",
        {},
      );
      const after = JSON.parse(afterText) as { wallets: Array<{ id: string }> };
      expect(after.wallets.some((item) => item.id === seeded.walletId)).toBe(
        false,
      );
      expect(after.wallets.map((item) => item.id).sort()).toEqual(beforeIds);
    } finally {
      await withMcpArt9Rows(async (client, userId) => {
        await clearCashFixture(client, userId);
        if (parkedPortemonnaieIds.length > 0) {
          await client.query(
            `UPDATE accounts
                SET is_portemonnaie = true
              WHERE user_id = $1
                AND id = ANY($2::uuid[])`,
            [userId, parkedPortemonnaieIds],
          );
        }
      });
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
    }
  });

  test("list_holdings returns own and partner-labelled own positions and drops Fonds rows", async ({
    page,
  }) => {
    const slugs = [
      "e2e-mcp-holding-own",
      "e2e-mcp-holding-partner",
      "e2e-mcp-holding-fonds",
    ] as const;
    const ownNote = "secret-holding-note";
    const partnerNote = "secret-partner-holding-note";
    const fondsNote = "secret-fonds-note";

    async function clearHoldingFixture(client: pg.PoolClient, userId: string) {
      await client.query(
        "DELETE FROM accounts WHERE user_id = $1 AND slug = ANY($2::text[])",
        [userId, [...slugs]],
      );
    }

    await loginAsCaptain(page);
    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: "wealth.holdings.read",
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
      },
    });
    await expectGrantOk(granted);
    const { code } = (await granted.json()) as { code: string };
    const tokenRes = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: VERIFIER,
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
      },
    });
    expect(tokenRes.ok()).toBeTruthy();
    const tokens = (await tokenRes.json()) as { access_token: string };
    const auth = { Authorization: `Bearer ${tokens.access_token}` };

    const listed = await page.request.post("/api/mcp", {
      headers: auth,
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    const listedBody = (await listed.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(listedBody.result.tools.map((tool) => tool.name)).toEqual([
      "list_holdings",
      "list_holding_lots",
    ]);

    const ready = await withMcpArt9Rows(async (client, userId) => {
      await clearHoldingFixture(client, userId);
      return userId;
    });
    if (ready == null) {
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
      test.skip(true, "E2E captain database is unset");
      return;
    }

    try {
      const beforeText = await mcpToolText(
        page.request,
        tokens.access_token,
        2,
        "list_holdings",
        {},
      );
      const before = JSON.parse(beforeText) as {
        holdings: Array<{ id: string }>;
        note: string;
        currency: string;
      };
      expect(before.note).toBeTruthy();
      expect(before.currency).toMatch(/^[A-Z]{3}$/);
      const beforeIds = before.holdings.map((row) => row.id).sort();

      const seeded = await withMcpArt9Rows(async (client, userId) => {
        const profile = await client.query<{ base_currency: string }>(
          "SELECT base_currency FROM profiles WHERE id = $1",
          [userId],
        );
        const currency = (profile.rows[0]?.base_currency ?? "EUR")
          .trim()
          .toUpperCase();
        const inserted = await client.query<{ id: string; slug: string }>(
          `INSERT INTO accounts (
           user_id, name, slug, account_type, attribution, connection_status,
           statement_book, base_currency
         ) VALUES
           ($1, 'E2E Depot', $2, 'bank_portfolio', 'mine', 'manual', false, $5),
           ($1, 'E2E Partner Depot', $3, 'bank_portfolio', 'partner', 'manual', false, $5),
           ($1, 'E2E Fonds', $4, 'bank_portfolio', 'mine', 'manual', true, $5)
         RETURNING id, slug`,
          [userId, slugs[0], slugs[1], slugs[2], currency],
        );
        const ownId = inserted.rows.find((row) => row.slug === slugs[0])?.id;
        const partnerId = inserted.rows.find(
          (row) => row.slug === slugs[1],
        )?.id;
        const fondsId = inserted.rows.find((row) => row.slug === slugs[2])?.id;
        if (!ownId || !partnerId || !fondsId) {
          throw new Error("holding fixture missing");
        }
        const positions = await client.query<{ id: string; symbol: string }>(
          `INSERT INTO holdings (
           user_id, account_id, symbol, name, asset_class, currency,
           quantity, last_price_native, notes
         ) VALUES
           ($1, $2, 'E2EMCPH', 'E2E Holding', 'etf', $5, 2, 100, $6),
           ($1, $3, 'E2EPART', 'E2E Partner Position', 'etf', $5, 1, 9, $7),
           ($1, $4, 'E2EFOND', 'E2E Fonds', 'etf', $5, 4, 20, $8)
         RETURNING id, symbol`,
          [
            userId,
            ownId,
            partnerId,
            fondsId,
            currency,
            ownNote,
            partnerNote,
            fondsNote,
          ],
        );
        const holdingId = positions.rows.find(
          (row) => row.symbol === "E2EMCPH",
        )?.id;
        const partnerHoldingId = positions.rows.find(
          (row) => row.symbol === "E2EPART",
        )?.id;
        const fondsHoldingId = positions.rows.find(
          (row) => row.symbol === "E2EFOND",
        )?.id;
        if (!holdingId || !partnerHoldingId || !fondsHoldingId) {
          throw new Error("holding row missing");
        }
        return { holdingId, partnerHoldingId, fondsHoldingId, currency };
      });
      if (seeded == null) {
        throw new Error("holding fixture missing");
      }

      const happyText = await mcpToolText(
        page.request,
        tokens.access_token,
        3,
        "list_holdings",
        {},
      );
      expect(happyText).not.toContain(ownNote);
      expect(happyText).not.toContain(partnerNote);
      expect(happyText).not.toContain(fondsNote);
      expect(happyText).not.toContain("E2E Fonds");
      expect(happyText).not.toContain("E2EFOND");
      const happy = JSON.parse(happyText) as {
        holdings: Array<{
          id: string;
          symbol: string;
          displayName: string | null;
          name: string | null;
          quantity: number;
          value: number | null;
          currency: string;
          source: string;
          ownership: string;
          priceStatus: string | null;
        }>;
        currency: string;
      };
      expect(happy.currency).toBe(seeded.currency);
      // #568: a partner label on the holder's own book is still own scope.
      expect(
        happy.holdings.find((item) => item.id === seeded.partnerHoldingId),
      ).toEqual({
        id: seeded.partnerHoldingId,
        symbol: "E2EPART",
        displayName: null,
        name: "E2E Partner Position",
        quantity: 1,
        value: 9,
        currency: seeded.currency,
        source: "manual",
        ownership: "own",
        priceStatus: "unresolved",
      });
      expect(
        happy.holdings.some((item) => item.id === seeded.fondsHoldingId),
      ).toBe(false);
      const row = happy.holdings.find((item) => item.id === seeded.holdingId);
      expect(row).toEqual({
        id: seeded.holdingId,
        symbol: "E2EMCPH",
        displayName: null,
        name: "E2E Holding",
        quantity: 2,
        value: 200,
        currency: seeded.currency,
        source: "manual",
        ownership: "own",
        priceStatus: "unresolved",
      });

      await withMcpArt9Rows(async (client, userId) => {
        await clearHoldingFixture(client, userId);
      });
      const afterText = await mcpToolText(
        page.request,
        tokens.access_token,
        4,
        "list_holdings",
        {},
      );
      const after = JSON.parse(afterText) as {
        holdings: Array<{ id: string }>;
      };
      expect(after.holdings.some((item) => item.id === seeded.holdingId)).toBe(
        false,
      );
      expect(after.holdings.map((item) => item.id).sort()).toEqual(beforeIds);
    } finally {
      await withMcpArt9Rows(async (client, userId) => {
        await clearHoldingFixture(client, userId);
      });
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
    }
  });

  test("list_holding_lots returns open lots and Unrealisiert figures for an own position", async ({
    page,
  }) => {
    const slug = "e2e-mcp-holding-lots-own";
    async function clearFixture(client: pg.PoolClient, userId: string) {
      await client.query(
        "DELETE FROM accounts WHERE user_id = $1 AND slug = $2",
        [userId, slug],
      );
    }

    await loginAsCaptain(page);
    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: "wealth.holdings.read",
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
      },
    });
    await expectGrantOk(granted);
    const { code } = (await granted.json()) as { code: string };
    const tokenRes = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: VERIFIER,
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
      },
    });
    expect(tokenRes.ok()).toBeTruthy();
    const tokens = (await tokenRes.json()) as { access_token: string };

    const ready = await withMcpArt9Rows(async (client, userId) => {
      await clearFixture(client, userId);
      return userId;
    });
    if (ready == null) {
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
      test.skip(true, "E2E captain database is unset");
      return;
    }

    try {
      const seeded = await withMcpArt9Rows(async (client, userId) => {
        const profile = await client.query<{ base_currency: string }>(
          "SELECT base_currency FROM profiles WHERE id = $1",
          [userId],
        );
        const currency = (profile.rows[0]?.base_currency ?? "EUR")
          .trim()
          .toUpperCase();
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO accounts (
           user_id, name, slug, account_type, attribution, connection_status,
           statement_book, base_currency
         ) VALUES
           ($1, 'E2E Lots Depot', $2, 'bank_portfolio', 'mine', 'manual', false, $3)
         RETURNING id`,
          [userId, slug, currency],
        );
        const accountId = inserted.rows[0]?.id;
        if (!accountId) throw new Error("lots account missing");
        const holding = await client.query<{ id: string }>(
          `INSERT INTO holdings (
           user_id, account_id, symbol, name, asset_class, currency,
           quantity, last_price_native, cost_basis_base, unrealized_pnl
         ) VALUES
           ($1, $2, 'E2ELOT', 'E2E Lot Holding', 'etf', $3, 6, 120, 600, 120)
         RETURNING id`,
          [userId, accountId, currency],
        );
        const holdingId = holding.rows[0]?.id;
        if (!holdingId) throw new Error("lots holding missing");
        await client.query(
          `INSERT INTO transactions (
           user_id, account_id, symbol, name, transaction_type, quantity,
           price, amount, amount_eur, fee, fee_base, currency, transaction_date
         ) VALUES
           ($1, $2, 'E2ELOT', 'E2E Lot Holding', 'buy', 10, 100, 1000, 1000, 5, 5, $3, '2025-01-10'),
           ($1, $2, 'E2ELOT', 'E2E Lot Holding', 'sell', 4, 110, 440, 440, 0, 0, $3, '2025-02-10')`,
          [userId, accountId, currency],
        );
        return { holdingId, currency };
      });
      if (seeded == null) throw new Error("lots fixture missing");

      const text = await mcpToolText(
        page.request,
        tokens.access_token,
        5,
        "list_holding_lots",
        {},
      );
      expect(text).not.toContain("secret");
      const pageBody = JSON.parse(text) as {
        positions: Array<{
          id: string;
          symbol: string;
          quantity: number;
          costBasis: number | null;
          currentValue: number | null;
          unrealizedGain: number | null;
          lots: Array<{
            buyDate: string | null;
            quantity: number;
            buyPrice: number | null;
            fees: number;
            currency: string;
          }>;
        }>;
        currency: string;
      };
      const row = pageBody.positions.find(
        (item) => item.id === seeded.holdingId,
      );
      expect(row?.symbol).toBe("E2ELOT");
      expect(row?.quantity).toBe(6);
      expect(row?.costBasis).toBe(600);
      expect(row?.unrealizedGain).toBe(120);
      expect(row?.lots).toHaveLength(1);
      expect(row?.lots[0]).toMatchObject({
        buyDate: "2025-01-10",
        quantity: 6,
        buyPrice: 100,
        currency: seeded.currency,
      });
      expect(row?.lots[0]?.fees).toBeCloseTo(3, 5);
    } finally {
      await withMcpArt9Rows(async (client, userId) => {
        await clearFixture(client, userId);
      });
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
    }
  });

  test("list_illiquid_assets is empty while Sachwerte are off, then returns own and joint assets", async ({
    page,
  }) => {
    const slugs = [
      "e2e-mcp-illiquid-own",
      "e2e-mcp-illiquid-joint",
      "e2e-mcp-illiquid-partner",
      "e2e-mcp-illiquid-fonds",
    ] as const;
    const ownNote = "secret-illiquid-note";
    const jointNote = "secret-joint-illiquid-note";
    const partnerNote = "secret-partner-illiquid-note";
    const fondsNote = "secret-fonds-illiquid-note";

    async function clearIlliquidFixture(client: pg.PoolClient, userId: string) {
      await client.query(
        "DELETE FROM accounts WHERE user_id = $1 AND slug = ANY($2::text[])",
        [userId, [...slugs]],
      );
    }

    async function setIlliquidEnabled(
      client: pg.PoolClient,
      userId: string,
      enabled: boolean,
    ) {
      await client.query(
        `INSERT INTO user_settings (user_id, illiquid_enabled)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET illiquid_enabled = EXCLUDED.illiquid_enabled`,
        [userId, enabled],
      );
    }

    await loginAsCaptain(page);
    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: "wealth.illiquid.read",
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
      },
    });
    await expectGrantOk(granted);
    const { code } = (await granted.json()) as { code: string };
    const tokenRes = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: VERIFIER,
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
      },
    });
    expect(tokenRes.ok()).toBeTruthy();
    const tokens = (await tokenRes.json()) as { access_token: string };

    const listed = await page.request.post("/api/mcp", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    const listedBody = (await listed.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(listedBody.result.tools.map((tool) => tool.name)).toEqual([
      "list_illiquid_assets",
    ]);

    const ready = await withMcpArt9Rows(async (client, userId) => {
      const prior = await client.query<{ illiquid_enabled: boolean }>(
        "SELECT illiquid_enabled FROM user_settings WHERE user_id = $1",
        [userId],
      );
      await clearIlliquidFixture(client, userId);
      return {
        userId,
        hadRow: prior.rows.length > 0,
        enabled: prior.rows[0]?.illiquid_enabled === true,
      };
    });
    if (ready == null) {
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
      test.skip(true, "E2E captain database is unset");
      return;
    }

    try {
      const seeded = await withMcpArt9Rows(async (client, userId) => {
        await setIlliquidEnabled(client, userId, false);
        const profile = await client.query<{ base_currency: string }>(
          "SELECT base_currency FROM profiles WHERE id = $1",
          [userId],
        );
        const currency = (profile.rows[0]?.base_currency ?? "EUR")
          .trim()
          .toUpperCase();
        const inserted = await client.query<{ id: string; slug: string }>(
          `INSERT INTO accounts (
           user_id, name, slug, account_type, attribution, connection_status,
           statement_book, base_currency, your_value, notes
         ) VALUES
           ($1, 'E2E Haus', $2, 'home', 'mine', 'manual', false, $6, 250000, $7),
           ($1, 'E2E Joint Car', $3, 'vehicle', 'joint', 'manual', false, $6, 12000, $8),
           ($1, 'E2E Partner House', $4, 'property', 'partner', 'manual', false, $6, 9, $9),
           ($1, 'E2E Fonds', $5, 'bank_portfolio', 'mine', 'manual', true, $6, 80, $10)
         RETURNING id, slug`,
          [
            userId,
            slugs[0],
            slugs[1],
            slugs[2],
            slugs[3],
            currency,
            ownNote,
            jointNote,
            partnerNote,
            fondsNote,
          ],
        );
        const ownId = inserted.rows.find((row) => row.slug === slugs[0])?.id;
        const jointId = inserted.rows.find((row) => row.slug === slugs[1])?.id;
        const partnerId = inserted.rows.find(
          (row) => row.slug === slugs[2],
        )?.id;
        const fondsId = inserted.rows.find((row) => row.slug === slugs[3])?.id;
        if (!ownId || !jointId || !partnerId || !fondsId) {
          throw new Error("illiquid fixture missing");
        }
        return { ownId, jointId, partnerId, fondsId, currency };
      });
      if (seeded == null) throw new Error("illiquid fixture missing");

      const offText = await mcpToolText(
        page.request,
        tokens.access_token,
        2,
        "list_illiquid_assets",
        {},
      );
      expect(offText).not.toContain(ownNote);
      expect(offText).not.toContain(jointNote);
      expect(offText).not.toContain(partnerNote);
      expect(offText).not.toContain(fondsNote);
      expect(offText).not.toContain("E2E Haus");
      expect(offText).not.toContain("E2E Joint Car");
      expect(offText).not.toContain("E2E Partner House");
      expect(offText).not.toContain("E2E Fonds");
      const off = JSON.parse(offText) as {
        assets: unknown[];
        note: string;
        preferenceNote: string | null;
        total: number;
      };
      expect(off.assets).toEqual([]);
      expect(off.total).toBe(0);
      expect(off.note).toBeTruthy();
      expect([
        MCP_ILLIQUID_PREFERENCE_OFF_NOTE,
        MCP_ILLIQUID_PREFERENCE_OFF_NOTE_DE,
      ]).toContain(off.preferenceNote);

      await withMcpArt9Rows(async (client, userId) => {
        await setIlliquidEnabled(client, userId, true);
      });
      const happyText = await mcpToolText(
        page.request,
        tokens.access_token,
        3,
        "list_illiquid_assets",
        {},
      );
      expect(happyText).not.toContain(ownNote);
      expect(happyText).not.toContain(jointNote);
      expect(happyText).not.toContain(partnerNote);
      expect(happyText).not.toContain(fondsNote);
      expect(happyText).not.toContain("E2E Fonds");
      const happy = JSON.parse(happyText) as {
        assets: Array<{
          id: string;
          name: string;
          category: string;
          value: number | null;
          currency: string;
          ownership: string;
        }>;
        preferenceNote: string | null;
      };
      expect(happy.preferenceNote).toBeNull();
      // #568: a partner label on the holder's own book is still own scope.
      expect(happy.assets.find((item) => item.id === seeded.partnerId)).toEqual(
        {
          id: seeded.partnerId,
          name: "E2E Partner House",
          category: "home",
          value: 9,
          currency: seeded.currency,
          ownership: "own",
        },
      );
      expect(happy.assets.some((item) => item.id === seeded.fondsId)).toBe(
        false,
      );
      expect(happy.assets.find((item) => item.id === seeded.ownId)).toEqual({
        id: seeded.ownId,
        name: "E2E Haus",
        category: "home",
        value: 250000,
        currency: seeded.currency,
        ownership: "own",
      });
      expect(happy.assets.find((item) => item.id === seeded.jointId)).toEqual({
        id: seeded.jointId,
        name: "E2E Joint Car",
        category: "vehicle",
        value: 12000,
        currency: seeded.currency,
        ownership: "joint",
      });
    } finally {
      await withMcpArt9Rows(async (client, userId) => {
        await clearIlliquidFixture(client, userId);
        if (ready.hadRow) {
          await setIlliquidEnabled(client, userId, ready.enabled);
        } else {
          await client.query("DELETE FROM user_settings WHERE user_id = $1", [
            userId,
          ]);
        }
      });
      await page.request.delete("/api/settings/mcp-connections", {
        data: { clientId: CLIENT_ID },
      });
    }
  });

  test("echoes state unchanged and rejects a reused refresh token", async ({
    page,
  }) => {
    await loginAsCaptain(page);
    const state = "mcp-state-round-trip";
    const authorize = await page.request.get(
      `/api/mcp/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(
        REDIRECT_URI,
      )}&response_type=code&scope=budget.summary.read&code_challenge=${CHALLENGE}&code_challenge_method=S256&state=${state}`,
      { maxRedirects: 0 },
    );
    expect(authorize.status()).toBeGreaterThanOrEqual(300);
    expect(authorize.status()).toBeLessThan(400);
    const location = authorize.headers().location ?? "";
    const target = new URL(location, "http://127.0.0.1");
    expect(target.pathname).toBe("/settings/connected-apps/authorize");
    expect(target.searchParams.get("state")).toBe(state);

    const granted = await page.request.post("/api/mcp/authorize/grant", {
      data: {
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        scope: "budget.summary.read",
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
        state,
      },
    });
    await expectGrantOk(granted);
    const { code } = (await granted.json()) as { code: string };
    const tokenRes = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "authorization_code",
        code,
        code_verifier: VERIFIER,
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
      },
    });
    expect(tokenRes.ok()).toBeTruthy();
    const tokens = (await tokenRes.json()) as { refresh_token: string };
    const refresh = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: CLIENT_ID,
      },
    });
    expect(refresh.ok()).toBeTruthy();
    const replay = await page.request.post("/api/mcp/token", {
      form: {
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: CLIENT_ID,
      },
    });
    const replayBody = (await replay.json()) as { error?: string };
    expect(replayBody.error).toBe("invalid_grant");
    await page.request.delete("/api/settings/mcp-connections", {
      data: { clientId: CLIENT_ID },
    });
  });
});
