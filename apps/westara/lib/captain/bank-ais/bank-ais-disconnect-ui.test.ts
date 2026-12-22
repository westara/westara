import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = path.join(fileURLToPath(new URL(".", import.meta.url)));

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

describe("AIS disconnect UI contracts", () => {
  it("Konto sheet unlinks this host and never sends wipeImportedHistory", () => {
    const status = read(
      "../../../components/captain/bank-ais/bank-ais-status.tsx",
    );
    expect(status).toContain("/unlink-account");
    expect(status).not.toContain("wipeImportedHistory");
    expect(status).toContain("copy.unlink");
  });

  it("Integrationen Trennen has no wipe checkbox", () => {
    const sheet = read(
      "../../../components/captain/bank-ais/bank-ais-integrations-bank-sheet.tsx",
    );
    expect(sheet).not.toContain("wipeImports");
    expect(sheet).toContain("bank-ais-disconnect-bank");
    expect(sheet).not.toContain("bank-ais-disconnect-undo");
    expect(sheet).not.toContain("onUndoDisconnect");
    expect(sheet).toContain("bank-ais-wipe-confirm-input");
    expect(sheet).toContain("LOGBOOK_FORM_BTN_DESTRUCTIVE");
    expect(sheet).not.toContain("captain-bg-gold");
  });

  it("DELETE connection route no longer accepts wipeImportedHistory", () => {
    const route = read("../../../app/api/bank-ais/connections/[id]/route.ts");
    expect(route).not.toContain("wipeImportedHistory");
    const del = route.slice(route.indexOf("export async function DELETE"));
    expect(del).not.toContain("request.json()");
    expect(route).toContain("personFilterFromRequestUrl");
  });

  it("wipe domain never touches budget_rules", () => {
    const wipe = read("./bank-ais-wipe.ts");
    expect(wipe).not.toMatch(/budgetRules|budget_rules/);
  });

  it("Konto Lösen never schedules vendor Trennen", () => {
    const unlink = read("./bank-ais-disconnect.ts");
    expect(unlink).toContain("unlinkBankAisAccountFromVendorGroup");
    expect(unlink).not.toContain("revokeBankAisVendorGroup");
    const status = read(
      "../../../components/captain/bank-ais/bank-ais-status.tsx",
    );
    expect(status).toContain("copy.toastUnlinked");
    expect(status).not.toContain("toastDisconnectScheduled");
  });

  it("wipe is server-gated to Trennen and restore is scoped to household + bank", () => {
    const wipe = read("./bank-ais-wipe.ts");
    expect(wipe).toContain("bankAisVendorGroupAllowsWipe");
    expect(wipe).toContain("WIPE_STILL_CONNECTED");
    expect(wipe).toContain("ledgerUserIdPredicate");
    expect(wipe).toContain("bankAisWipeRestoreLogbookFeeFields");
    expect(wipe).toContain(".returning({ id: budgetTransactions.id })");
    expect(wipe).toContain("originConnectionId");
    expect(wipe).toContain("canRestore");
    const sheet = read(
      "../../../components/captain/bank-ais/bank-ais-integrations-bank-sheet.tsx",
    );
    expect(sheet).toContain("withHouseholdPersonQuery");
    expect(sheet).toContain("bankAisWipeBatchMatchesVendorGroup");
    expect(sheet).toContain("connectionEpoch");
    expect(sheet).toContain("bankAisWipeConfirmMatches");
    expect(sheet).toContain("dispatchAccountsRowsRefresh");
    const teaser = read(
      "../../../components/captain/integrations/open-banking-integration-teaser.tsx",
    );
    expect(teaser).toContain("withHouseholdPersonQuery");
    expect(teaser).toContain("includeDisconnected");
    expect(teaser).toContain("vendorRevoked");
    expect(teaser).not.toContain("undo-disconnect");
    const service = read("./bank-ais-service.ts");
    expect(service).toContain("DISCONNECT_PENDING");
  });

  it("undo refuses a removal that has already been requested", () => {
    const undo = read("./bank-ais-disconnect.ts");
    const start = undo.indexOf(
      "export async function undoScheduledBankAisDisconnect",
    );
    const end = undo.indexOf(
      "export async function finalizeDueBankAisVendorRevokes",
    );
    const body = undo.slice(start, end);
    expect(body).toContain('throw new Error("DISCONNECT_UNDO_EXPIRED")');
    expect(body).not.toContain("disconnectRestoreStatus");
    expect(undo).toContain("bankAisVendorRevokeIsGone");
  });

  it("last-remote account delete schedules Integrationen Trennen instead of inline vendor revoke", () => {
    const service = read("./bank-ais-service.ts");
    expect(service).not.toContain("revokeBankAisVendorConsent");
    const start = service.indexOf(
      "export async function revokeBankAisConnection",
    );
    const end = service.indexOf(
      "export async function revokeBankAisVendorGroup",
    );
    const body = service.slice(start, end);
    expect(body).toContain("revokeBankAisVendorGroup");
    expect(body).not.toContain("adapter.revoke");
    const groupStart = service.indexOf(
      "export async function revokeBankAisVendorGroup",
    );
    const groupEnd = service.indexOf(
      "export async function suggestBankAisAccountMap",
    );
    const group = service.slice(groupStart, groupEnd);
    expect(group).toContain("adapter.revoke");
    expect(group).toContain("includeRevokedSiblings: true");
    expect(group).toContain("vendorRevoked");
    expect(group).not.toContain("undoUntil");
  });
});
