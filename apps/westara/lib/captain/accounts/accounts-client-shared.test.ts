import { describe, expect, it, vi } from "vitest";

import {
  fetchAccountsSettingsClient,
  patchAccountAttributionClient,
} from "@/lib/captain/accounts/accounts-client-shared";

describe("fetchAccountsSettingsClient", () => {
  it("returns accounts on success", async () => {
    const account = {
      id: "a1",
      name: "Broker",
      slug: "broker",
      accountType: "bank_portfolio",
      nativeCurrency: "EUR",
      ownerLabel: null,
      attribution: "unassigned" as const,
      color: null,
      connectionStatus: "manual",
      isActive: true,
      iban: null,
      ibanLast4: null,
      institutionName: null,
      externalRef: null,
      network: null,
      notes: null,
      positionCount: 0,
      btcQuantity: 0,
      totalValue: 0,
      costBasisBase: 0,
      transactionCount: 0,
      netFlowEur: 0,
      cashValue: 0,
      btcValue: 0,
      equitiesValue: 0,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ accounts: [account] }),
      }),
    );

    await expect(fetchAccountsSettingsClient()).resolves.toEqual([account]);
    expect(fetch).toHaveBeenCalledWith("/api/settings/accounts", {
      cache: "no-store",
    });
  });

  it("throws when the response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: "Unauthorized" }),
      }),
    );

    await expect(fetchAccountsSettingsClient()).rejects.toThrow("Unauthorized");
  });
});

describe("patchAccountAttributionClient", () => {
  it("PATCHes only the attribution label", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      text: async () =>
        JSON.stringify({ account: { id: "acc-1", attribution: "joint" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await patchAccountAttributionClient("acc-1", "joint", "me");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/api/settings/accounts/acc-1");
    expect(String(url)).toContain("person=me");
    expect(init).toMatchObject({ method: "PATCH" });
    const body = JSON.parse(String((init as { body?: string }).body));
    expect(body).toEqual({ attribution: "joint" });
    expect(body).not.toHaveProperty("user_id");
    expect(body).not.toHaveProperty("userId");
  });
});
