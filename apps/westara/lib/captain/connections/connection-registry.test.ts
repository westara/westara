import { readFileSync } from "node:fs";
import path from "node:path";

import { findCanonBannedClaims } from "@captain/marketing-shared/marketing-banned-claims-shared";
import { describe, expect, it, vi } from "vitest";

import { AGGREGATION_PROVIDER_IDS } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { createComingConnectionAdapter } from "@/lib/captain/connections/coming-connection-adapter";
import {
  CONNECTION_PROVIDERS,
  connectionProviderById,
} from "@/lib/captain/connections/connection-provider-registry-shared";
import {
  applyConnectionFixture,
  buildConnectionCatalog,
  CONNECTION_PREVIEW_NOW,
  connectionPreviewSnapshot,
  connectionStatusParts,
  fallbackConnectionCatalog,
  parseConnectionFixture,
  parseConnectionPreview,
  reconsentDaysRemaining,
  resolveConnectionCardAction,
} from "@/lib/captain/connections/connection-status-shared";
import { createEtoroConnectionAdapter } from "@/lib/captain/connections/etoro-connection-adapter";
import { createFinapiConnectionAdapter } from "@/lib/captain/connections/finapi-connection-adapter";
import { westaraAppRoot } from "@/lib/monorepo-root";

const person = { kind: "all" } as const;
const now = new Date(CONNECTION_PREVIEW_NOW);

function aisRow(
  partial: Partial<{
    id: string;
    provider: string;
    status: string;
    accountId: string | null;
    lastSyncedAt: string | null;
    accessExpiresAt: string | null;
    disconnectScheduledAt: string | null;
  }>,
) {
  return {
    id: partial.id ?? "ais-1",
    provider: partial.provider ?? "finapi",
    status: partial.status ?? "linked",
    accountId: partial.accountId ?? null,
    lastSyncedAt: partial.lastSyncedAt ?? null,
    accessExpiresAt: partial.accessExpiresAt ?? null,
    lastError: null,
    disconnectScheduledAt: partial.disconnectScheduledAt ?? null,
  };
}

describe("connection provider registry", () => {
  it("lists the five providers and keeps brokers out of AIS ids", () => {
    expect(CONNECTION_PROVIDERS.map((row) => row.id)).toEqual([
      "finapi",
      "banksapi",
      "etoro",
      "ibkr",
      "robinhood",
    ]);
    for (const row of CONNECTION_PROVIDERS) {
      if (row.kind === "broker") {
        expect(AGGREGATION_PROVIDER_IDS).not.toContain(row.id);
      }
    }
    expect(AGGREGATION_PROVIDER_IDS).toContain("finapi");
    expect(AGGREGATION_PROVIDER_IDS).toContain("banksapi");
  });

  it("marks sandbox, live, and coming without a fake handoff", () => {
    expect(connectionProviderById("finapi")).toMatchObject({
      availability: "sandbox",
      reconsentIntervalDays: 90,
      loginHandoff: "external",
      authMethod: "web_form",
      trust: { readOnly: true, revocable: true, booksInFrankfurt: true },
    });
    expect(connectionProviderById("etoro")).toMatchObject({
      availability: "live",
      reconsentIntervalDays: null,
      loginHandoff: "in_app",
      authMethod: "read_key",
      logoPath: "/institutions/etoro-mark.svg",
    });
    expect(connectionProviderById("banksapi")?.loginHandoff).toBe("none");
    expect(connectionProviderById("ibkr")?.availability).toBe("live");
    expect(connectionProviderById("robinhood")).toMatchObject({
      availability: "coming",
      privacyUrl: null,
      loginHandoff: "none",
    });
    for (const id of ["banksapi", "ibkr", "robinhood"] as const) {
      expect(connectionProviderById(id)?.trust).toEqual({
        readOnly: false,
        revocable: false,
        booksInFrankfurt: false,
      });
    }
  });

  it("keeps the English value lines free of canon bans", () => {
    for (const row of CONNECTION_PROVIDERS) {
      expect(findCanonBannedClaims([row.valueSentence])).toEqual([]);
      expect(row.valueSentence.endsWith(".")).toBe(false);
    }
  });
});

describe("connection status", () => {
  it("counts re-consent days and treats a short overdue as overdue", () => {
    expect(reconsentDaysRemaining("2026-10-18T12:00:00.000Z", now)).toBe(14);
    expect(reconsentDaysRemaining("2026-10-19T12:00:00.000Z", now)).toBe(15);
    expect(reconsentDaysRemaining("2026-10-04T12:00:00.000Z", now)).toBe(0);
    expect(reconsentDaysRemaining("2026-10-04T11:00:00.000Z", now)).toBe(-1);
    expect(reconsentDaysRemaining("2026-10-03T12:00:00.000Z", now)).toBe(-1);
    expect(reconsentDaysRemaining(null, now)).toBeNull();
  });

  it("hides the status line until connected and warns inside 14 days", () => {
    const hidden = connectionStatusParts(
      {
        connected: false,
        accountCount: 2,
        lastSyncedAt: "2026-10-04T09:30:00.000Z",
        errorCount: 1,
        reconsentDueAt: "2026-10-10T12:00:00.000Z",
        consentExpired: true,
      },
      now,
    );
    expect(hidden).toEqual([]);

    const due = connectionStatusParts(
      {
        connected: true,
        accountCount: 2,
        lastSyncedAt: "2026-10-04T09:30:00.000Z",
        errorCount: 1,
        reconsentDueAt: "2026-10-18T12:00:00.000Z",
        consentExpired: false,
      },
      now,
    );
    expect(due.map((part) => part.kind)).toEqual([
      "lastSync",
      "accounts",
      "errors",
      "reconsent",
    ]);

    const quiet = connectionStatusParts(
      {
        connected: true,
        accountCount: 1,
        lastSyncedAt: null,
        errorCount: 0,
        reconsentDueAt: "2026-10-19T12:00:00.000Z",
        consentExpired: false,
      },
      now,
    );
    expect(quiet).toEqual([{ kind: "accounts", count: 1 }]);
  });

  it("treats an expired consent without a date as overdue", () => {
    const parts = connectionStatusParts(
      {
        connected: true,
        accountCount: 1,
        lastSyncedAt: null,
        errorCount: 0,
        reconsentDueAt: null,
        consentExpired: true,
      },
      now,
    );
    expect(parts).toEqual([
      { kind: "accounts", count: 1 },
      { kind: "reconsent", days: -1 },
    ]);
  });

  it("resolves connect, coming, unavailable, and connected", () => {
    expect(
      resolveConnectionCardAction({
        availability: "sandbox",
        connected: false,
        connectOffered: true,
      }),
    ).toBe("connect");
    expect(
      resolveConnectionCardAction({
        availability: "live",
        connected: false,
        connectOffered: false,
      }),
    ).toBe("unavailable");
    expect(
      resolveConnectionCardAction({
        availability: "coming",
        connected: false,
        connectOffered: false,
      }),
    ).toBe("coming");
    expect(
      resolveConnectionCardAction({
        availability: "coming",
        connected: true,
        connectOffered: false,
      }),
    ).toBe("connected");
    expect(
      resolveConnectionCardAction({
        availability: "live",
        connected: true,
        connectOffered: true,
        errorCount: 1,
      }),
    ).toBe("error");
  });

  it("builds the catalog from AIS and broker rows", () => {
    const catalog = buildConnectionCatalog({
      finapi: {
        entitled: true,
        connectProviders: ["finapi"],
        rows: [
          aisRow({
            id: "f1",
            status: "linked",
            lastSyncedAt: "2026-10-01T00:00:00.000Z",
            accessExpiresAt: "2026-10-20T00:00:00.000Z",
          }),
          aisRow({ id: "f2", status: "pending" }),
          aisRow({ id: "f3", status: "revoked" }),
          aisRow({
            id: "f4",
            status: "expired",
            accessExpiresAt: null,
          }),
          aisRow({ id: "gone", status: "linked", disconnectScheduledAt: "x" }),
        ],
      },
      banksapi: {
        rows: [aisRow({ id: "b1", provider: "banksapi", status: "linked" })],
      },
      etoro: {
        connectOffered: true,
        rows: [
          {
            id: "e1",
            accountId: "acct-1",
            status: "active",
            lastSyncedAt: "2026-10-02T00:00:00.000Z",
            cashShell: false,
          },
          {
            id: "e2",
            accountId: "acct-1",
            status: "active",
            cashShell: true,
          },
          { id: "e3", accountId: "acct-2", status: "disconnected" },
        ],
      },
      ibkr: {
        rows: [
          {
            id: "i1",
            accountId: "ib-acct",
            status: "error",
            lastError: "flex",
          },
        ],
      },
    });

    const byId = Object.fromEntries(catalog.map((row) => [row.id, row]));
    expect(byId.finapi).toMatchObject({
      action: "connected",
      connectOffered: true,
      snapshot: {
        connected: true,
        accountCount: 2,
        errorCount: 0,
        consentExpired: true,
      },
      targetIds: ["f1", "f4"],
    });
    expect(byId.banksapi).toMatchObject({
      action: "connected",
      connectOffered: false,
      availability: "coming",
      targetIds: ["b1"],
    });
    expect(byId.etoro).toMatchObject({
      action: "connected",
      snapshot: { accountCount: 1, reconsentDueAt: null, errorCount: 0 },
      targetIds: ["acct-1"],
    });
    expect(byId.ibkr).toMatchObject({
      action: "error",
      connectOffered: false,
      snapshot: { errorCount: 1, accountCount: 1 },
    });
    expect(byId.robinhood?.action).toBe("unavailable");
  });

  it("keeps an offered sandbox finAPI connectable", () => {
    expect(
      resolveConnectionCardAction({
        availability: "sandbox",
        connected: false,
        connectOffered: true,
      }),
    ).toBe("connect");
    expect(
      resolveConnectionCardAction({
        availability: "sandbox",
        connected: true,
        connectOffered: true,
      }),
    ).toBe("connected");

    const catalog = buildConnectionCatalog({
      finapi: {
        entitled: true,
        connectProviders: ["finapi"],
        rows: [
          aisRow({
            id: "f1",
            status: "linked",
            lastSyncedAt: "2026-10-01T00:00:00.000Z",
          }),
        ],
      },
      banksapi: { rows: [] },
      etoro: { connectOffered: false, rows: [] },
      ibkr: { rows: [], connectOffered: true },
    });
    const finapi = catalog.find((row) => row.id === "finapi");
    expect(finapi?.action).toBe("connected");
    expect(finapi?.availability).toBe("sandbox");
    expect(catalog.find((row) => row.id === "ibkr")?.action).toBe("connect");
  });

  it("names the IBKR file import unless Flex is offered", () => {
    const closed = buildConnectionCatalog({
      finapi: {
        entitled: false,
        connectProviders: [],
        rows: [],
      },
      banksapi: { rows: [] },
      etoro: { connectOffered: false, rows: [] },
      ibkr: { rows: [], connectOffered: false },
    });
    expect(closed.find((row) => row.id === "ibkr")?.action).toBe("import");

    const flex = buildConnectionCatalog({
      finapi: {
        entitled: false,
        connectProviders: [],
        rows: [],
      },
      banksapi: { rows: [] },
      etoro: { connectOffered: false, rows: [] },
      ibkr: { rows: [], connectOffered: true },
    });
    expect(flex.find((row) => row.id === "ibkr")).toMatchObject({
      action: "connect",
      connectOffered: true,
    });
  });

  it("shows an error when a broker list rejects", () => {
    const catalog = buildConnectionCatalog({
      finapi: {
        entitled: false,
        connectProviders: [],
        rows: [],
      },
      banksapi: { rows: [] },
      etoro: { connectOffered: true, rows: [], listFailed: true },
      ibkr: { rows: [], listFailed: true },
    });
    expect(catalog.find((row) => row.id === "etoro")?.action).toBe("error");
    expect(catalog.find((row) => row.id === "ibkr")?.action).toBe("error");
    expect(catalog.find((row) => row.id === "etoro")?.snapshot.errorCount).toBe(
      1,
    );
  });

  it("offers finAPI only when entitled and the adapter is allowed", () => {
    const off = buildConnectionCatalog({
      finapi: {
        entitled: false,
        connectProviders: ["finapi"],
        rows: [],
      },
      banksapi: { rows: [] },
      etoro: { connectOffered: false, rows: [] },
      ibkr: { rows: [] },
    });
    expect(off.find((row) => row.id === "finapi")?.action).toBe("unavailable");
    expect(off.find((row) => row.id === "etoro")?.action).toBe("unavailable");

    const banksOnly = fallbackConnectionCatalog({
      entitled: true,
      connectProviders: ["banksapi"],
      aisRows: [],
    });
    expect(banksOnly.find((row) => row.id === "finapi")?.action).toBe(
      "unavailable",
    );
  });

  it("parses dev preview tokens and keeps eToro off the bank re-consent date", () => {
    const params = new URLSearchParams(
      "connectionPreview=finapi:reconsent&connectionFixture=reconsent",
    );
    expect(parseConnectionPreview(params)).toEqual({
      id: "finapi",
      step: "reconsent",
    });
    expect(parseConnectionFixture(params)).toBe("reconsent");
    expect(
      parseConnectionPreview(new URLSearchParams("connectionPreview=nope")),
    ).toBeNull();

    const base = fallbackConnectionCatalog({
      entitled: true,
      connectProviders: ["finapi"],
      aisRows: [],
    });
    const next = applyConnectionFixture(base, "reconsent");
    const finapi = next.find((row) => row.id === "finapi");
    const etoro = next.find((row) => row.id === "etoro");
    expect(finapi?.snapshot.reconsentDueAt).toBe("2026-10-10T12:00:00.000Z");
    expect(finapi?.action).toBe("connected");
    expect(finapi?.targetIds).toEqual([]);
    expect(etoro?.snapshot).toMatchObject({
      connected: true,
      reconsentDueAt: null,
      consentExpired: false,
    });
    expect(connectionPreviewSnapshot("error").errorCount).toBe(1);
    const gallery = applyConnectionFixture(base, "gallery");
    expect(gallery.map((row) => [row.id, row.action])).toEqual([
      ["finapi", "connected"],
      ["banksapi", "coming"],
      ["etoro", "connect"],
      ["ibkr", "import"],
      ["robinhood", "error"],
    ]);
    expect(gallery.every((row) => row.targetIds.length === 0)).toBe(true);
    const parts = connectionStatusParts(
      connectionPreviewSnapshot("reconsent"),
      now,
    );
    expect(
      parts.some((part) => part.kind === "reconsent" && part.days === 6),
    ).toBe(true);
  });
});

describe("connection adapters", () => {
  it("finAPI connect forces the provider and refuses a missing institution", async () => {
    const startRequisition = vi.fn(async () => ({ connectionId: "c1" }));
    const adapter = createFinapiConnectionAdapter({
      startRequisition,
      handleCallback: vi.fn(),
      syncConnection: vi.fn(),
      revokeGroup: vi.fn(),
      loadRows: vi.fn(async () => []),
    });
    const missing = await adapter.connect({
      actorUserId: "user",
      personFilter: person,
      redirectUrl: "https://westara.test/back",
    });
    expect(missing).toEqual({
      ok: false,
      reason: "invalid",
      code: "INSTITUTION_REQUIRED",
    });
    expect(startRequisition).not.toHaveBeenCalled();

    const started = await adapter.connect({
      actorUserId: "user",
      personFilter: person,
      institutionId: "bank-1",
      redirectUrl: "https://westara.test/back",
      returnTo: "integrations",
    });
    expect(started.ok).toBe(true);
    expect(startRequisition).toHaveBeenCalledWith(
      "user",
      expect.objectContaining({
        institutionId: "bank-1",
        provider: "finapi",
        returnTo: "integrations",
      }),
      person,
    );
  });

  it("finAPI sync skips a row owned by another AIS provider", async () => {
    const syncConnection = vi.fn();
    const adapter = createFinapiConnectionAdapter({
      startRequisition: vi.fn(),
      handleCallback: vi.fn(async () => ({ handled: true })),
      syncConnection,
      revokeGroup: vi.fn(),
      loadRows: vi.fn(async () => []),
    });
    const skipped = await adapter.sync({
      actorUserId: "user",
      personFilter: person,
      connectionId: "b1",
      ownerProvider: "banksapi",
    });
    expect(skipped).toMatchObject({ ok: false, code: "PROVIDER_MISMATCH" });
    expect(syncConnection).not.toHaveBeenCalled();

    await adapter.sync({
      actorUserId: "user",
      personFilter: person,
      connectionId: "f1",
      ownerProvider: "finapi",
    });
    expect(syncConnection).toHaveBeenCalledWith("user", "f1", person, null);
  });

  it("eToro connect delegates and does not sync", async () => {
    const connectAccount = vi.fn(async () => ({ id: "e1" }));
    const syncConnection = vi.fn();
    const adapter = createEtoroConnectionAdapter({
      connectAccount,
      syncConnection,
      disconnectAccount: vi.fn(),
      listRows: vi.fn(async () => []),
    });
    const result = await adapter.connect({
      actorUserId: "user",
      personFilter: person,
      accountId: "acct",
      apiKey: "pub",
      userKey: "read",
    });
    expect(result.ok).toBe(true);
    expect(connectAccount).toHaveBeenCalledWith(
      "user",
      { accountId: "acct", apiKey: "pub", userKey: "read" },
      person,
    );
    expect(syncConnection).not.toHaveBeenCalled();
  });

  it("coming adapters never succeed a mutation or call vendor hooks", async () => {
    const onConnect = vi.fn();
    const onCallback = vi.fn();
    const onSync = vi.fn();
    const onDisconnect = vi.fn();
    const loadSnapshot = vi.fn(async () =>
      connectionPreviewSnapshot("connected"),
    );
    for (const id of ["banksapi", "ibkr", "robinhood"] as const) {
      const adapter = createComingConnectionAdapter(id, {
        onConnect,
        onCallback,
        onSync,
        onDisconnect,
        loadSnapshot: id === "robinhood" ? undefined : loadSnapshot,
      });
      const connect = await adapter.connect({
        actorUserId: "user",
        personFilter: person,
      });
      const callback = await adapter.callback({});
      const sync = await adapter.sync({
        actorUserId: "user",
        personFilter: person,
        connectionId: "x",
      });
      const disconnect = await adapter.disconnect({
        actorUserId: "user",
        personFilter: person,
        accountId: "x",
      });
      for (const result of [connect, callback, sync, disconnect]) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.reason).toBe("coming");
      }
      const status = await adapter.status({
        actorUserId: "user",
        personFilter: person,
      });
      expect(status.ok).toBe(true);
    }
    expect(onConnect).not.toHaveBeenCalled();
    expect(onCallback).not.toHaveBeenCalled();
    expect(onSync).not.toHaveBeenCalled();
    expect(onDisconnect).not.toHaveBeenCalled();
    expect(loadSnapshot).toHaveBeenCalled();
  });

  it("factory files do not import the services", () => {
    const root = path.join(westaraAppRoot(), "lib/captain/connections");
    for (const file of [
      "finapi-connection-adapter.ts",
      "etoro-connection-adapter.ts",
      "coming-connection-adapter.ts",
    ]) {
      const src = readFileSync(path.join(root, file), "utf8");
      expect(src).not.toContain("bank-ais-service");
      expect(src).not.toContain("etoro-connect-service");
      expect(src).not.toContain("ibkr-connect-service");
      expect(src).not.toContain('import "server-only"');
    }
  });
});

describe("connection copy canon", () => {
  it("scans each connections snippet string on its own", () => {
    const dir = path.join(westaraAppRoot(), "lib/i18n/namespace-snippets");
    const locales = [
      "en",
      "de",
      "es",
      "fr",
      "it",
      "pt",
      "nl",
      "da",
      "pl",
      "el",
      "ru",
    ];
    const leaves: string[] = [];
    const walk = (value: unknown) => {
      if (typeof value === "string") {
        leaves.push(value);
        return;
      }
      if (value && typeof value === "object") {
        for (const child of Object.values(value)) walk(child);
      }
    };
    for (const locale of locales) {
      const json = JSON.parse(
        readFileSync(path.join(dir, `connections-${locale}.json`), "utf8"),
      ) as unknown;
      walk(json);
    }
    const hits = leaves.flatMap((text) => findCanonBannedClaims([text]));
    expect(hits).toEqual([]);
    // finAPI keeps its licensed-reader sentence. The password claim and
    // "confirm at your bank" stay out. Login and TAN are the finAPI form.
    const banned =
      /never stores|speichert dein bankpasswort|ne stocke jamais|no guarda nunca|non memorizza mai|nunca guarda|bankwachtwoord nooit|gemmer aldrig|nigdy nie przechowuje|не хранит ваш|bei deiner bank|at your bank|chez votre banque/i;
    for (const text of leaves) {
      expect(text).not.toMatch(banned);
    }
    const soon =
      /coming soon|bald|demnächst|bientôt|pronto|presto|binnenkort|snart|wkrótce|em breve|скоро|σύντομα/i;
    for (const text of leaves) {
      if (!/ibkr|interactive brokers/i.test(text)) continue;
      expect(text).not.toMatch(soon);
    }
    const en = JSON.parse(
      readFileSync(path.join(dir, "connections-en.json"), "utf8"),
    ) as {
      connections: {
        about: Record<string, string>;
        value: Record<string, string>;
      };
    };
    const de = JSON.parse(
      readFileSync(path.join(dir, "connections-de.json"), "utf8"),
    ) as { connections: { about: Record<string, string> } };
    // Provider-neutral (claims fix 18.10): no AISP brand in user copy.
    expect(en.connections.about.finapi).toContain(
      "BaFin-supervised account information service",
    );
    expect(en.connections.about.finapi).toContain(
      "your bank connection’s form",
    );
    expect(de.connections.about.finapi).toContain(
      "von der BaFin beaufsichtigten Kontoinformationsdienst",
    );
    expect(de.connections.about.finapi).toContain(
      "Formular deiner Bankverbindung",
    );
    for (const text of [
      en.connections.about.finapi,
      de.connections.about.finapi,
    ]) {
      expect(text).not.toMatch(/finapi|banksapi/i);
    }
    for (const row of CONNECTION_PROVIDERS) {
      expect(en.connections.value[row.id]).toBe(row.valueSentence);
    }
  });
});
