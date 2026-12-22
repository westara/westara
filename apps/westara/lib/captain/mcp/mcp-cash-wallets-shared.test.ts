import { describe, expect, it } from "vitest";

import mcpDe from "@/lib/i18n/namespace-snippets/mcp-de.json";
import mcpEn from "@/lib/i18n/namespace-snippets/mcp-en.json";

import {
  isMcpCashWalletAccount,
  MCP_CASH_WALLET_MASKED_NAME,
  type McpCashWalletSource,
  projectMcpCashWallets,
} from "./mcp-cash-wallets-shared";
import type { McpHouseholdBookingScope } from "./mcp-data-filters";

const scope: McpHouseholdBookingScope = {
  actorUserId: "marco",
  householdId: "hh-1",
  memberUserIds: ["marco", "ada"],
};

function wallet(
  overrides: Partial<McpCashWalletSource> & Pick<McpCashWalletSource, "id">,
): McpCashWalletSource {
  return {
    userId: "marco",
    householdId: "hh-1",
    name: "Portemonnaie",
    attribution: "mine",
    accountType: "bank_cash",
    connectionStatus: "manual",
    nativeCurrency: "EUR",
    isActive: true,
    isPortemonnaie: true,
    statementBook: false,
    hasBankLink: false,
    isLinkedWallet: false,
    balance: 40,
    lastActivity: "2026-10-02",
    ...overrides,
  };
}

describe("get_cash_wallets projection", () => {
  it("returns own and joint balances and drops partner-private and bank books", () => {
    const page = projectMcpCashWallets({
      scope,
      limit: 20,
      wallets: [
        wallet({
          id: "own",
          name: "E2E Portemonnaie",
          balance: 80,
          attribution: "mine",
        }),
        wallet({
          id: "unassigned",
          name: "Tin",
          attribution: "unassigned",
          balance: 5,
          lastActivity: null,
        }),
        wallet({
          id: "joint",
          userId: "ada",
          name: "Gemeinsam",
          attribution: "joint",
          balance: 12.5,
          lastActivity: "2026-09-01",
        }),
        wallet({
          id: "partner",
          userId: "ada",
          name: "Ada privat",
          attribution: "partner",
          balance: 99,
        }),
        wallet({
          id: "ada-mine",
          userId: "ada",
          name: "Ada eigen",
          attribution: "mine",
          balance: 7,
        }),
        wallet({
          id: "giro",
          name: "Giro",
          isPortemonnaie: false,
          balance: 1000,
        }),
        wallet({
          id: "linked-bank",
          name: "Sparkasse",
          isPortemonnaie: false,
          isLinkedWallet: true,
          connectionStatus: "connected",
          hasBankLink: true,
          balance: 250,
        }),
        wallet({
          id: "statement",
          name: "Fonds",
          statementBook: true,
          balance: 3,
        }),
        wallet({
          id: "chf",
          name: "Bargeld CHF",
          nativeCurrency: "CHF",
          balance: 20,
          lastActivity: "2026-08-15",
        }),
      ],
    });

    expect(page.truncated).toBe(false);
    expect(page.total).toBe(4);
    expect(page.wallets.map((row) => row.id)).toEqual([
      "chf",
      "own",
      "unassigned",
      "joint",
    ]);
    expect(page.wallets.find((row) => row.id === "own")).toEqual({
      id: "own",
      name: "E2E Portemonnaie",
      currency: "EUR",
      balance: 80,
      ownership: "own",
      lastActivity: "2026-10-02",
    });
    expect(page.wallets.find((row) => row.id === "joint")).toMatchObject({
      ownership: "joint",
      currency: "EUR",
      balance: 12.5,
      lastActivity: "2026-09-01",
    });
    expect(page.wallets.find((row) => row.id === "unassigned")).toMatchObject({
      ownership: "own",
      lastActivity: null,
    });
    expect(page.wallets.find((row) => row.id === "chf")).toMatchObject({
      currency: "CHF",
      ownership: "own",
    });
    const json = JSON.stringify(page);
    expect(json).not.toContain("Ada privat");
    expect(json).not.toContain("notes");
    expect(json).not.toContain("Giro");
    expect(json).not.toContain("Fonds");
    for (const row of page.wallets) {
      expect(Object.keys(row).sort()).toEqual([
        "balance",
        "currency",
        "id",
        "lastActivity",
        "name",
        "ownership",
      ]);
    }
  });

  it("returns an empty list when nothing is a cash wallet", () => {
    const page = projectMcpCashWallets({
      scope,
      limit: 20,
      wallets: [
        wallet({ id: "giro", name: "Girokonto", isPortemonnaie: false }),
      ],
    });
    expect(page).toEqual({ wallets: [], truncated: false, total: 0 });
  });

  it("masks an Art. 9 wallet name unless the token unmasks the holder's own wallet", () => {
    const sensitive = wallet({
      id: "health",
      name: "Krankenkasse",
      attribution: "mine",
    });
    const joint = wallet({
      id: "joint-health",
      userId: "ada",
      name: "Gewerkschaft",
      attribution: "joint",
    });
    const masked = projectMcpCashWallets({
      scope,
      limit: 20,
      wallets: [sensitive, joint],
    });
    expect(masked.wallets.map((row) => row.name)).toEqual([
      MCP_CASH_WALLET_MASKED_NAME,
      MCP_CASH_WALLET_MASKED_NAME,
    ]);
    expect(masked.wallets.map((row) => row.balance)).toEqual([40, 40]);

    const unmasked = projectMcpCashWallets({
      scope,
      limit: 20,
      unmaskOwn: true,
      wallets: [sensitive, joint],
    });
    expect(unmasked.wallets.find((row) => row.id === "health")?.name).toBe(
      "Krankenkasse",
    );
    expect(
      unmasked.wallets.find((row) => row.id === "joint-health")?.name,
    ).toBe(MCP_CASH_WALLET_MASKED_NAME);
  });

  it("redacts an IBAN in the wallet name and fails closed on a sealed name", () => {
    const page = projectMcpCashWallets({
      scope,
      limit: 20,
      wallets: [
        wallet({
          id: "iban",
          name: "Tin DE89370400440532013000",
        }),
        wallet({
          id: "sealed",
          name: "enc:book:v1:ciphertext",
          rawName: "enc:book:v1:ciphertext",
        }),
      ],
    });
    expect(page.wallets.find((row) => row.id === "iban")?.name).not.toContain(
      "DE89370400440532013000",
    );
    expect(page.wallets.find((row) => row.id === "sealed")?.name).toBe(
      MCP_CASH_WALLET_MASKED_NAME,
    );
  });

  it("caps the page after the visibility filter", () => {
    const page = projectMcpCashWallets({
      scope,
      limit: 1,
      wallets: [
        wallet({ id: "a", name: "A" }),
        wallet({ id: "b", name: "B" }),
        wallet({ id: "hidden", userId: "ada", attribution: "partner" }),
      ],
    });
    expect(page.truncated).toBe(true);
    expect(page.total).toBe(2);
    expect(page.wallets).toHaveLength(1);
  });

  it("does not treat a plain bank cash book as Bargeld", () => {
    expect(
      isMcpCashWalletAccount(
        wallet({ id: "giro", name: "Giro", isPortemonnaie: false }),
      ),
    ).toBe(false);
    expect(
      isMcpCashWalletAccount(
        wallet({
          id: "linked",
          name: "Wallet",
          isPortemonnaie: false,
          isLinkedWallet: true,
        }),
      ),
    ).toBe(true);
  });
});

describe("cash wallet consent copy", () => {
  it("uses the approved one-liners on the scope tick", () => {
    expect(mcpDe.mcp.scopeHints["4"]).toBe(
      "Salden deiner Bargeld-Portemonnaies, eigene und gemeinsame.",
    );
    expect(mcpEn.mcp.scopeHints["4"]).toBe(
      "Balances of your cash wallets, own and joint.",
    );
    expect(mcpDe.mcp.scopeCashWallets).toBe("Portemonnaie / Bargeld");
    expect(mcpEn.mcp.scopeCashWallets).toBe("Portemonnaie / cash");
  });

  it("keeps the consent lines short and the 90-day end", () => {
    expect(mcpDe.mcp.mcpOnBody).toContain("Nur lesen");
    expect(mcpDe.mcp.mcpOnBody).toContain("privaten Konten anderer");
    expect(mcpEn.mcp.mcpOnBody).toContain("Read only");
    expect(mcpEn.mcp.mcpOnBody).toContain("private accounts");
    expect(mcpDe.mcp.scopeCashWallets).toContain("Portemonnaie / Bargeld");
    expect(mcpEn.mcp.scopeCashWallets).toContain("Portemonnaie / cash");
    expect(mcpDe.mcp.mcpOnRevoke).toContain("90 Tagen");
    expect(mcpEn.mcp.mcpOnRevoke).toContain("90 days");
  });
});
