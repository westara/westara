import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import {
  __resetBanksapiTokenCacheForTests,
  createBanksapiAdapter,
} from "@/lib/captain/account-aggregation/banksapi-client";
import { BANKSAPI_DEMO_PROVIDER_ID } from "@/lib/captain/account-aggregation/banksapi-map-shared";
import { logger } from "@/lib/logger";

const ACCESS_ID = "629e4510-5331-47d4-9bad-8902039ff762";
const PRODUCT_ID = "DE00123456789012345678";
const ACCOUNT_REF = `${ACCESS_ID}::${PRODUCT_ID}`;
const WEBFORM_SESSION = "ef2fdd3b-a087-447b-843c-670325d003f4";
const CALLBACK =
  "https://app.westara.io/api/bank-ais/callback?ref=captain.11111111-1111-4111-8111-111111111111.accounts";

const DEMO_ACCESS = {
  id: ACCESS_ID,
  providerId: BANKSAPI_DEMO_PROVIDER_ID,
  status: "VOLLSTAENDIG",
  aktualisierungszeitpunkt: "2026-01-20 13:26:13",
  relations: [
    {
      rel: "self",
      href: `https://banksapi.io/customer/v2/bankzugaenge/${ACCESS_ID}`,
    },
    {
      rel: "get_issues",
      href: `https://banksapi.io/customer/v2/bankzugaenge/${ACCESS_ID}/issues`,
    },
  ],
  bankprodukte: [
    {
      id: PRODUCT_ID,
      status: "VOLLSTAENDIG",
      bezeichnung: "Girokonto",
      kategorie: "GIROKONTO",
      saldo: 2145.78,
      waehrung: "EUR",
      iban: PRODUCT_ID,
      inhaber: "Fritz Testmüller",
      relations: [
        {
          rel: "get_kontoumsaetze",
          href: `https://banksapi.io/customer/v2/bankzugaenge/${ACCESS_ID}/${PRODUCT_ID}/kontoumsaetze`,
        },
      ],
    },
  ],
};

type MockRes = {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string | null };
  text: () => Promise<string>;
};

function res(
  status: number,
  body: unknown = null,
  headers: Record<string, string> = {},
): MockRes {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => {
        const key = name.toLowerCase();
        for (const [k, v] of Object.entries(headers)) {
          if (k.toLowerCase() === key) return v;
        }
        return null;
      },
    },
    text: async () => (body == null ? "" : JSON.stringify(body)),
  };
}

function pathOf(url: string): string {
  return new URL(url).pathname + new URL(url).search;
}

function requireMethod<T>(fn: T | undefined): T {
  if (!fn) throw new Error("adapter method missing");
  return fn;
}

describe("BanksapiClient", () => {
  const fetchMock = vi.fn();
  const envBackup = { ...process.env };

  beforeEach(() => {
    __resetBanksapiTokenCacheForTests();
    fetchMock.mockReset();
    vi.mocked(logger.warn).mockClear();
    vi.stubGlobal("fetch", fetchMock);
    process.env.BANKSAPI_CLIENT_ID = "test-client";
    process.env.BANKSAPI_CLIENT_SECRET = "test-secret";
    process.env.BANKSAPI_TENANT = "demotenant";
    process.env.BANKSAPI_BASE_URL = "https://banksapi.io";
    delete process.env.BANKSAPI_API_KEY;
    delete process.env.INTEGRATION_SECRETS_KEY;
  });

  afterEach(() => {
    __resetBanksapiTokenCacheForTests();
    vi.unstubAllGlobals();
    for (const key of Object.keys(process.env)) {
      if (!(key in envBackup)) delete process.env[key];
    }
    Object.assign(process.env, envBackup);
  });

  function mockAuthThen(handler: (url: string, init?: RequestInit) => MockRes) {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const path = pathOf(String(url));
      if (path === "/auth/oauth2/token") {
        const body = String(init?.body ?? "");
        if (body.includes("grant_type=client_credentials")) {
          return res(200, { access_token: "tok-client", expires_in: 7200 });
        }
        return res(200, { access_token: "tok-user", expires_in: 7200 });
      }
      if (path.startsWith("/auth/mgmt/v1/tenants/")) {
        return res(409, { error: "exists" });
      }
      return handler(path, init);
    });
  }

  it("sends OAuth Basic as tenant/clientId", async () => {
    const seen: string[] = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const path = pathOf(String(url));
      if (path === "/auth/oauth2/token") {
        const headers = new Headers(init?.headers);
        seen.push(headers.get("Authorization") ?? "");
        return res(200, { access_token: "tok-client", expires_in: 7200 });
      }
      if (path === "/providers/v2/coredata" || path === "/providers/v2") {
        return res(200, []);
      }
      return res(404);
    });
    await createBanksapiAdapter().listInstitutions("DE", "Demo");
    const expected = `Basic ${Buffer.from("demotenant/test-client:test-secret").toString("base64")}`;
    expect(seen[0]).toBe(expected);
  });

  it("creates REG/Protect session from 451 Location and keeps access UUID", async () => {
    const posts: Array<{ path: string; body: string; ip: string | null }> = [];
    const cleared: string[] = [];
    mockAuthThen((path, init) => {
      if (
        path === "/customer/regshield/sessions" &&
        init?.method === "DELETE"
      ) {
        cleared.push(path);
        return res(200, { rows: 0 });
      }
      if (
        path === "/customer/v2/bankzugaenge?maxTransactions=all" &&
        init?.method === "POST"
      ) {
        const headers = new Headers(init.headers);
        posts.push({
          path,
          body: String(init.body ?? ""),
          ip: headers.get("Customer-IP-Address"),
        });
        return res(451, null, {
          location: `https://banksapi.io/customer/v2/webform?session=${WEBFORM_SESSION}&useCase=CREATE_ACCOUNT`,
        });
      }
      return res(500, { error: "unexpected" });
    });

    const session = await createBanksapiAdapter().createConnectionSession({
      householdId: "hh-1",
      userId: "user-1",
      institutionId: BANKSAPI_DEMO_PROVIDER_ID,
      redirectUri: CALLBACK,
      customerIp: "203.0.113.10",
    });

    expect(cleared).toEqual(["/customer/regshield/sessions"]);
    expect(posts).toHaveLength(1);
    // Full history at connect: else BANKSapi keeps only the last 90 days.
    expect(posts[0]?.path).toBe(
      "/customer/v2/bankzugaenge?maxTransactions=all",
    );
    expect(posts[0]?.path).not.toContain("paymentAccountsOnly");
    expect(posts[0]?.path).not.toContain("callbackUrl");
    const payload = JSON.parse(posts[0]?.body ?? "{}") as Record<
      string,
      unknown
    >;
    const accessId = Object.keys(payload)[0] ?? "";
    expect(accessId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(payload[accessId]).toEqual({});
    expect(posts[0]?.ip).toBe("203.0.113.10");
    expect(session.sessionId).toBe(accessId);
    expect(session.authorizeUrl).toContain(`session=${WEBFORM_SESSION}`);
    expect(session.authorizeUrl).toContain("callbackUrl=");
    expect(new URL(session.authorizeUrl).searchParams.get("callbackUrl")).toBe(
      CALLBACK,
    );
    expect(session.authorizeUrl).not.toContain("test-secret");
    expect(logger.warn).not.toHaveBeenCalledWith(
      "banksapi.http_rejected",
      expect.anything(),
    );
  });

  it("redacts an IBAN when BANKSapi refuses a product path", async () => {
    mockAuthThen((path) => {
      if (path.includes(PRODUCT_ID)) return res(500);
      return res(404);
    });
    await expect(
      requireMethod(createBanksapiAdapter().fetchAccountDetails)(ACCOUNT_REF, {
        userId: "user-1",
      }),
    ).rejects.toThrow("BANKSAPI_HTTP_500");
    const rejected = vi
      .mocked(logger.warn)
      .mock.calls.filter((call) => call[0] === "banksapi.http_rejected");
    expect(rejected.length).toBeGreaterThan(0);
    for (const call of rejected) {
      const meta = call[1] as { path?: string };
      expect(meta.path).not.toContain(PRODUCT_ID);
      expect(meta.path).toContain("[account]");
    }
  });

  it("logs the path and status when BANKSapi refuses the client token", async () => {
    fetchMock.mockResolvedValue(res(401));
    await expect(
      createBanksapiAdapter().createConnectionSession({
        householdId: "hh-1",
        userId: "user-1",
        institutionId: BANKSAPI_DEMO_PROVIDER_ID,
        redirectUri: CALLBACK,
      }),
    ).rejects.toThrow("BANKSAPI_HTTP_401");
    expect(logger.warn).toHaveBeenCalledWith("banksapi.http_rejected", {
      path: "/auth/oauth2/token",
      status: 401,
    });
  });

  it("logs a missing REG/Protect location without the session URL", async () => {
    mockAuthThen((path, init) => {
      if (
        path === "/customer/v2/bankzugaenge?maxTransactions=all" &&
        init?.method === "POST"
      ) {
        return res(200, { id: "not-a-form" });
      }
      return res(500);
    });
    await expect(
      createBanksapiAdapter().createConnectionSession({
        householdId: "hh-1",
        userId: "user-1",
        institutionId: BANKSAPI_DEMO_PROVIDER_ID,
        redirectUri: CALLBACK,
      }),
    ).rejects.toThrow("BANKSAPI_WEBFORM_FAILED");
    expect(logger.warn).toHaveBeenCalledWith("banksapi.webform_missing", {
      status: 200,
      hasLocation: false,
    });
  });

  it("appends callbackUrl for an http localhost return", async () => {
    const localCallback =
      "http://localhost:3003/api/bank-ais/callback?ref=captain.11111111-1111-4111-8111-111111111111.accounts";
    mockAuthThen((path, init) => {
      if (
        path === "/customer/v2/bankzugaenge?maxTransactions=all" &&
        init?.method === "POST"
      ) {
        return res(451, null, {
          location: `https://banksapi.io/customer/v2/webform?session=${WEBFORM_SESSION}&useCase=CREATE_ACCOUNT`,
        });
      }
      return res(500, { error: "unexpected" });
    });

    const session = await createBanksapiAdapter().createConnectionSession({
      householdId: "hh-1",
      userId: "user-1",
      institutionId: BANKSAPI_DEMO_PROVIDER_ID,
      redirectUri: localCallback,
    });

    const callback = new URL(session.authorizeUrl).searchParams.get(
      "callbackUrl",
    );
    expect(callback).toBe(localCallback);
  });

  it("asks for full history on renew, never on the silent refresh", async () => {
    const posts: string[] = [];
    mockAuthThen((path, init) => {
      if (
        path.startsWith("/customer/v2/bankzugaenge") &&
        init?.method === "POST"
      ) {
        posts.push(path);
        if (posts.length === 1) {
          return res(451, null, {
            location: `https://banksapi.io/customer/v2/webform?session=${WEBFORM_SESSION}&useCase=REFRESH`,
          });
        }
        return res(201, { [ACCESS_ID]: DEMO_ACCESS });
      }
      if (path.endsWith("/issues")) return res(200, []);
      return res(404);
    });
    const adapter = createBanksapiAdapter();
    await requireMethod(adapter.createUpdateSession)({
      householdId: "hh-1",
      userId: "user-1",
      institutionId: BANKSAPI_DEMO_PROVIDER_ID,
      redirectUri: CALLBACK,
      vendorConnectionId: ACCESS_ID,
    });
    await requireMethod(adapter.refreshRemoteData)(ACCESS_ID, {
      userId: "user-1",
    });
    expect(posts[0]).toBe(
      "/customer/v2/bankzugaenge?refresh=true&maxTransactions=all",
    );
    expect(posts[1]).toBe("/customer/v2/bankzugaenge?refresh=true");
  });

  it("asks for full history when renew has to start SCA", async () => {
    const posts: string[] = [];
    mockAuthThen((path, init) => {
      if (init?.method === "DELETE") return res(200, { rows: 0 });
      if (path.includes("refresh=true") && init?.method === "POST") {
        posts.push(path);
        return res(201, {
          [ACCESS_ID]: {
            ...DEMO_ACCESS,
            relations: [
              ...DEMO_ACCESS.relations,
              {
                rel: "start_sca",
                href: `https://banksapi.io/customer/v2/bankzugaenge/${ACCESS_ID}/consent`,
              },
            ],
          },
        });
      }
      if (path.includes("/consent") && init?.method === "POST") {
        posts.push(path);
        return res(451, null, {
          location: `https://banksapi.io/customer/v2/webform?session=${WEBFORM_SESSION}&useCase=REFRESH`,
        });
      }
      return res(404);
    });
    const session = await requireMethod(
      createBanksapiAdapter().createUpdateSession,
    )({
      householdId: "hh-1",
      userId: "user-1",
      institutionId: BANKSAPI_DEMO_PROVIDER_ID,
      redirectUri: CALLBACK,
      vendorConnectionId: ACCESS_ID,
    });
    expect(posts).toEqual([
      "/customer/v2/bankzugaenge?refresh=true&maxTransactions=all",
      `/customer/v2/bankzugaenge/${ACCESS_ID}/consent?maxTransactions=all`,
    ]);
    expect(session.authorizeUrl).toContain(WEBFORM_SESSION);
  });
  it("keeps bankzugang id as sessionId on SCA refresh 451", async () => {
    mockAuthThen((path, init) => {
      if (
        path.startsWith("/customer/v2/bankzugaenge") &&
        init?.method === "POST"
      ) {
        return res(451, null, {
          location: `https://banksapi.io/customer/v2/webform?session=${WEBFORM_SESSION}&useCase=REFRESH`,
        });
      }
      return res(500);
    });

    const update = requireMethod(createBanksapiAdapter().createUpdateSession);
    const session = await update({
      householdId: "hh-1",
      userId: "user-1",
      institutionId: BANKSAPI_DEMO_PROVIDER_ID,
      redirectUri: CALLBACK,
      vendorConnectionId: ACCESS_ID,
    });
    expect(session.sessionId).toBe(WEBFORM_SESSION);
    expect(session.authorizeUrl).toContain(WEBFORM_SESSION);
    expect(JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))).toEqual({
      [ACCESS_ID]: {},
    });
  });

  it("completes callback from Demo access and maps USER_CANCELLED to error", async () => {
    mockAuthThen((path) => {
      if (path === `/customer/v2/bankzugaenge/${ACCESS_ID}`) {
        return res(200, DEMO_ACCESS);
      }
      return res(404);
    });
    const adapter = createBanksapiAdapter();
    const ok = await adapter.handleCallback({
      provider: "banksapi",
      state: ACCESS_ID,
      actor: { userId: "user-1" },
    });
    expect(ok).toMatchObject({
      connectionId: ACCESS_ID,
      status: "active",
      remoteAccountCount: 1,
      remoteInstitutionId: BANKSAPI_DEMO_PROVIDER_ID,
    });

    const cancelled = await adapter.handleCallback({
      provider: "banksapi",
      state: ACCESS_ID,
      error: "USER_CANCELLED",
      actor: { userId: "user-1" },
    });
    expect(cancelled.status).toBe("error");
  });

  it("resolves callback via vendor UUID when state is the webform session", async () => {
    mockAuthThen((path) => {
      if (path === `/customer/v2/bankzugaenge/${WEBFORM_SESSION}`) {
        return res(404);
      }
      if (path === `/customer/v2/bankzugaenge/${ACCESS_ID}`) {
        return res(200, DEMO_ACCESS);
      }
      return res(404);
    });
    const result = await createBanksapiAdapter().handleCallback({
      provider: "banksapi",
      state: WEBFORM_SESSION,
      code: ACCESS_ID,
      actor: { userId: "user-1" },
    });
    expect(result.connectionId).toBe(ACCESS_ID);
    expect(result.status).toBe("active");
  });

  it("retries cash 400 without from and follows get_kontoumsaetze", async () => {
    const seen: string[] = [];
    mockAuthThen((path) => {
      if (path === `/customer/v2/bankzugaenge/${ACCESS_ID}/${PRODUCT_ID}`) {
        return res(200, DEMO_ACCESS.bankprodukte[0]);
      }
      if (path.includes("/kontoumsaetze")) {
        seen.push(path);
        if (path.includes("from=")) return res(400, { error: "bad from" });
        return res(200, [
          {
            id: "tx-1",
            betrag: -100,
            verwendungszweck: "GA NR00006110",
            buchungsdatum: "2026-01-18 00:00:00",
            gegenkontoInhaber: "",
          },
        ]);
      }
      return res(404);
    });
    const rows = await createBanksapiAdapter().fetchTransactions({
      connectionId: ACCESS_ID,
      accountRef: ACCOUNT_REF,
      since: "2026-01-01",
      actor: { userId: "user-1" },
    });
    expect(seen.some((p) => p.includes("from="))).toBe(true);
    expect(seen.some((p) => !p.includes("from="))).toBe(true);
    expect(rows).toEqual([
      expect.objectContaining({
        externalId: "tx-1",
        bookedOn: "2026-01-18",
        amount: "-100",
      }),
    ]);
  });

  it("returns sca when refresh 201 includes start_sca", async () => {
    mockAuthThen((path, init) => {
      if (path.includes("refresh=true") && init?.method === "POST") {
        return res(201, {
          [ACCESS_ID]: {
            ...DEMO_ACCESS,
            relations: [
              ...DEMO_ACCESS.relations,
              {
                rel: "start_sca",
                href: `https://banksapi.io/customer/v2/bankzugaenge/${ACCESS_ID}/consent/sca-1`,
              },
            ],
          },
        });
      }
      return res(404);
    });
    const refreshScaRel = requireMethod(
      createBanksapiAdapter().refreshRemoteData,
    );
    await expect(
      refreshScaRel(ACCESS_ID, {
        userId: "user-1",
      }),
    ).resolves.toBe("sca");
  });

  it("returns sca on refresh 451 and updated on 201 without SCA", async () => {
    mockAuthThen((path, init) => {
      if (path.includes("refresh=true") && init?.method === "POST") {
        return res(451, null, {
          location: `https://banksapi.io/customer/v2/webform?session=${WEBFORM_SESSION}`,
        });
      }
      return res(404);
    });
    const refresh451 = requireMethod(createBanksapiAdapter().refreshRemoteData);
    await expect(
      refresh451(ACCESS_ID, {
        userId: "user-1",
      }),
    ).resolves.toBe("sca");

    mockAuthThen((path, init) => {
      if (path.includes("refresh=true") && init?.method === "POST") {
        return res(201, { [ACCESS_ID]: DEMO_ACCESS });
      }
      if (path.endsWith("/issues")) return res(200, []);
      return res(404);
    });
    const refreshOk = requireMethod(createBanksapiAdapter().refreshRemoteData);
    await expect(
      refreshOk(ACCESS_ID, {
        userId: "user-1",
      }),
    ).resolves.toBe("updated");
  });

  it("lists the Demo Provider from GET /providers/v2/coredata", async () => {
    mockAuthThen((path) => {
      if (path === "/providers/v2/coredata") {
        return res(200, [
          {
            id: BANKSAPI_DEMO_PROVIDER_ID,
            name: "Demo Provider",
            blz: "00000000",
            bic: "DEMOXXXX",
            capabilities: ["KONTEN", "DEPOTS"],
          },
        ]);
      }
      return res(404);
    });
    const rows = await createBanksapiAdapter().listInstitutions("DE", "Demo");
    expect(rows).toEqual([
      expect.objectContaining({
        id: BANKSAPI_DEMO_PROVIDER_ID,
        name: "Demo Provider",
        supportedScopes: ["cash", "depot"],
      }),
    ]);
  });

  it("still offers Demo Provider when client credentials are rejected", async () => {
    fetchMock.mockImplementation(async () => res(401));
    const rows = await createBanksapiAdapter().listInstitutions("DE", null);
    expect(rows).toEqual([
      expect.objectContaining({
        id: BANKSAPI_DEMO_PROVIDER_ID,
        name: "Demo Provider",
      }),
    ]);
  });

  it("does not offer Demo Provider when the directory returns 402", async () => {
    fetchMock.mockImplementation(async () => res(402));
    await expect(
      createBanksapiAdapter().listInstitutions("DE", null),
    ).rejects.toThrow("BANKSAPI_HTTP_402");
  });
});
