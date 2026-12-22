import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const here = path.join(process.cwd(), "components/captain/bank-ais");

function src(name: string): string {
  return readFileSync(path.join(here, name), "utf8");
}

describe("BankAisConnectScopeList", () => {
  it("renders every aggregation connect scope as a Kontenarten row", () => {
    const list = src("bank-ais-connect-scope-list.tsx");
    expect(list).toContain("AGGREGATION_CONNECT_SCOPES.map");
    expect(list).toContain("BankAisConnectScopeChoice");
    expect(list).toContain("copy.scopeLegend");
    expect(list).toContain("BANK_AIS_ADD_MORE_HELP_HREF");
    expect(list).toContain("<details");
    expect(list).not.toMatch(/<details[^>]*\sopen/);
  });

  it("is the leftover-type map on Konto hub, Integrations, and the return recap", () => {
    const hub = src("bank-ais-status.tsx");
    const integrations = src("bank-ais-integrations-bank-sheet.tsx");
    const recap = src("bank-ais-return-sheet-body.tsx");
    expect(hub).toContain("BankAisConnectScopeList");
    expect(hub).toContain("collapsible");
    expect(hub).not.toContain("BankAisAddMoreChips");
    expect(integrations).toContain("BankAisConnectScopeList");
    expect(integrations).not.toContain("collapsible");
    expect(integrations).not.toContain("BankAisConnectScopeChoice");
    expect(recap).toContain("BankAisConnectScopeList");
    expect(recap).not.toContain("BankAisAddMoreChips");
    expect(recap).not.toContain("collapsible");
    expect(recap).not.toContain("startNextScope");
    expect(recap).not.toContain("peekBankAisNextScope");
    expect(recap).toContain("postBankAisAddScopes");
    expect(recap).toContain("postBankAisRemoveScopes");
    expect(recap).toContain("BankAisHolenProgress");
    expect(recap).not.toContain('method: "DELETE"');
  });

  it("uses one Kontenarten list on an existing login in the connect sheet", () => {
    const connect = src("bank-ais-connect-sheet.tsx");
    expect(connect).toContain("BankAisLiveLoginScopeList");
    expect(connect).toContain("scopeCardTitle");
    expect(connect).toContain("min-h-0 flex-1 overflow-y-auto");
    expect(connect).toContain("hideTypesForSearch");
    expect(connect).not.toContain("searching && !selectedId");
    expect(connect).toContain("scopeMembershipTitle");
    expect(connect).not.toContain("scopeMoreAria");
    expect(connect).not.toContain("rememberBankAisScopeQueue");
    expect(connect).not.toContain("scope-queue");
  });
});

describe("bank AIS scope actions client", () => {
  it("posts scopes on the existing login and does not delete it", () => {
    const client = readFileSync(
      path.join(
        process.cwd(),
        "lib/captain/bank-ais/bank-ais-scope-actions-client.ts",
      ),
      "utf8",
    );
    expect(client).toContain("scopes: input.scopes");
    expect(client).toContain("/remove-scopes");
    expect(client).toContain("/reauth");
    expect(client).not.toContain("DELETE");
  });
});
