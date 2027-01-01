import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { accountHubPortemonnaieChrome } from "@/lib/captain/accounts/account-hub-actions-shared";
import { accountListIsPortemonnaie } from "@/lib/captain/accounts/accounts-settings-shared";
import { accountCanAppearInBankAisMap } from "@/lib/captain/bank-ais/bank-ais-ui-shared";

const source = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/accounts/account-detail-sheet.tsx",
  ),
  "utf8",
);

describe("Konto hub Aktionen paint", () => {
  it("keeps every Aktionen jump as the same outline row", () => {
    const start = source.indexOf("{copy.detail.quickActions}");
    const end = source.indexOf("accounts-hub-footer");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const aktionen = source.slice(start, end);
    expect(aktionen).toContain('actionVariant="secondary"');
    expect(aktionen).not.toContain('actionVariant="primary"');
    expect(aktionen).not.toContain('actionVariant="tertiary"');
    expect(aktionen).toContain('data-testid="account-hub-add-booking"');
    expect(aktionen).toContain('testId="account-hub-statement"');
    const gates = readFileSync(
      path.join(
        process.cwd(),
        "lib/captain/accounts/account-hub-actions-shared.ts",
      ),
      "utf8",
    );
    expect(gates).toContain("accountTypeFeedsActuals(input.accountType)");
  });

  it("shows the 90-day saldo on a cash Konto, not on every hub", () => {
    expect(source).toContain("AccountCashBalanceChart");
    expect(source).toContain("isCashAccountType(account.accountType)");
    expect(source).toContain("balance={cashChartSeed.balance}");
  });

  it("labels the saldo chart in the currency of its numbers", () => {
    expect(source).toContain("currency={cashChartSeed.currency}");
    expect(source).not.toContain("balance={account.totalValue}");
    expect(source).not.toContain('currency={nativeCode ?? "EUR"}');
  });

  it("puts Zusammenführen with the bank rows and keeps the name clear of the status pill", () => {
    expect(source).not.toContain("DropdownMenu");
    expect(source).not.toContain("MoreVertical");
    const header = source.slice(
      source.indexOf("accounts-hub-header"),
      source.indexOf("accounts-hub-body"),
    );
    expect(header).toContain("text-pretty");
    expect(header).not.toContain("truncate");
    expect(header).not.toContain("accounts-hub-connection");
    expect(header).not.toContain("AccountConnectionBadge");
    expect(source).toContain("onMergeAccounts=");
    const status = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bank-ais/bank-ais-status.tsx",
      ),
      "utf8",
    );
    expect(status).toContain('data-testid="account-hub-merge"');
    expect(status).toContain("accounts-hub-watch-tools--stack");
    const tools = status.indexOf("accounts-hub-watch-tools--stack");
    const merge = status.indexOf("{renderMergeRow()}", tools);
    const unlink = status.indexOf('data-testid="bank-ais-unlink"', tools);
    expect(merge).toBeGreaterThan(tools);
    expect(unlink).toBeGreaterThan(merge);
  });

  it("keeps a Portemonnaie sheet to saldo, bookings, and edit", () => {
    const manual = accountHubPortemonnaieChrome({
      id: "wallet-1",
      accountType: "bank_cash",
      isPortemonnaie: true,
      positionCount: 0,
      transactionCount: 0,
      canAppearInBankAis: accountCanAppearInBankAisMap("bank_cash"),
    });
    expect(
      accountListIsPortemonnaie({
        accountType: "bank_cash",
        isPortemonnaie: true,
      }),
    ).toBe(true);
    expect(accountCanAppearInBankAisMap("bank_cash")).toBe(true);
    expect(manual.showBankAis).toBe(false);
    expect(manual.showAisLinkError).toBe(false);
    expect(manual.showEmptyHint).toBe(false);
    expect(manual.showBooking).toBe(true);
    expect(manual.showStatement).toBe(true);
    // The opening is edited on the Bargeld page, not in Activity.
    expect(manual.showOpeningBalance).toBe(false);
    expect(manual.showEdit).toBe(true);
    expect(manual.showCashChart).toBe(false);
    expect(manual.showWithdrawal).toBe(false);
    expect(manual.showCashPage).toBe(true);

    const errored = accountHubPortemonnaieChrome({
      id: "wallet-1",
      accountType: "bank_cash",
      isPortemonnaie: true,
      connectionStatus: "error",
      positionCount: 0,
      transactionCount: 0,
      canAppearInBankAis: true,
    });
    const giroError = accountHubPortemonnaieChrome({
      id: "giro-1",
      accountType: "bank_cash",
      connectionStatus: "error",
      positionCount: 0,
      transactionCount: 0,
      canAppearInBankAis: true,
    });
    expect(giroError.showAisLinkError).toBe(true);
    expect(giroError.showBankAis).toBe(true);
    expect(errored.showAisLinkError).toBe(false);
    expect(errored.showBankAis).toBe(false);
    expect(errored.showEmptyHint).toBe(false);

    const giro = accountHubPortemonnaieChrome({
      id: "giro-1",
      accountType: "bank_cash",
      positionCount: 0,
      transactionCount: 0,
      canAppearInBankAis: true,
    });
    expect(giro.showEmptyHint).toBe(true);
    expect(giro.showBankAis).toBe(true);
    expect(giro.showCashChart).toBe(true);
    expect(giro.showWithdrawal).toBe(true);
    expect(giro.showCashPage).toBe(false);

    const flaggedDepot = accountHubPortemonnaieChrome({
      id: "depot-1",
      accountType: "bank_portfolio",
      isPortemonnaie: true,
      positionCount: 0,
      transactionCount: 0,
      canAppearInBankAis: true,
    });
    expect(
      accountListIsPortemonnaie({
        accountType: "bank_portfolio",
        isPortemonnaie: true,
      }),
    ).toBe(false);
    expect(flaggedDepot.showBankAis).toBe(true);

    expect(source).toContain("accountHubPortemonnaieChrome");
    expect(source).toContain("chrome.showBankAis");
    expect(source).toContain("chrome.showAisLinkError");
    expect(source).toContain("chrome.showEmptyHint");
    expect(source).toContain("chrome.showBooking");
    expect(source).toContain("chrome.showOpeningBalance");
    expect(source).toContain("chrome.showStatement");
    expect(source).toContain("chrome.showEdit");
    expect(source).toContain("chrome.showCashChart");
    expect(source).toContain("chrome.showCashPage");
    expect(source).toContain("chrome.showWithdrawal");
    expect(source).toContain('data-testid="account-hub-open-cash"');
    expect(source).toContain("href={cashHref}");
    expect(source).toContain("accountRowKindLabel(account)");
    expect(source).toContain("copy.accountRowTypeLabel(account)");
    expect(source).not.toContain("!portemonnaie &&");
  });

  it("keeps a flagged tin edit to the wallet line", () => {
    const form = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/account-form-sheet.tsx",
      ),
      "utf8",
    );
    const bookFields = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/account-form-book-fields.tsx",
      ),
      "utf8",
    );
    expect(form).toContain("accountListIsPortemonnaie(account)");
    const typeField = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/account-form-type-field.tsx",
      ),
      "utf8",
    );
    expect(typeField).toContain("if (flaggedTin) {");
    expect(typeField).toContain("copy.form.fields.portemonnaieLocked");
    expect(form).toContain("flaggedTin={flaggedTin}");
    expect(bookFields).toContain("isBtcAccount || isIlliquid || flaggedTin");
    expect(form).toContain("showIdentitySection && !isIlliquid && !flaggedTin");
    expect(form).toContain("{flaggedTin ? null : (");
  });

  it("keeps gold on Konto bearbeiten in the footer", () => {
    const footer = source.slice(source.indexOf("accounts-hub-footer"));
    expect(footer).toContain('actionVariant="primary"');
    expect(footer).toContain("copy.detail.editAccount");
  });

  it("returns from overview edit with Zurück and still closes on X", () => {
    const table = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/accounts-settings-table.tsx",
      ),
      "utf8",
    );
    const form = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/account-form-sheet.tsx",
      ),
      "utf8",
    );
    expect(table).toContain("setEditReturnsToDetail(true)");
    expect(table).toContain("setDetailOpen(true)");
    expect(table).toContain("if (!open) setEditReturnsToDetail(false)");
    expect(form).toContain("onBack != null && !showTypeList");
    expect(form).toContain("onBack?.()");
    expect(form).toContain("onClose={() => onOpenChange(false)}");
  });

  it("paints negative saldo crimson instead of muted", () => {
    expect(source).toContain("accountSaldoToneClass(account.totalValue)");
    expect(source).not.toMatch(
      /account\.totalValue > 0\s*\?\s*"text-foreground"\s*:\s*"text-muted-foreground"/,
    );
  });

  it("types Restschuld on a manual Kredit and keeps the dash for every other blank Wert", () => {
    expect(source).toContain("accountHubEditsManualLoanPrincipal");
    expect(source).toContain("AccountHubLoanPrincipal");
    expect(source).toContain("account.loanBalanceKnown === false");
    const gates = readFileSync(
      path.join(
        process.cwd(),
        "lib/captain/accounts/account-hub-actions-shared.ts",
      ),
      "utf8",
    );
    expect(gates).toContain("accountHubSuppressOpeningBalance");
    const editor = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/account-hub-loan-principal.tsx",
      ),
      "utf8",
    );
    expect(editor).toContain('data-hub-loan-principal=""');
    expect(editor).toContain("remainingPrincipal");
    expect(editor).toContain("/api/settings/accounts/");
    expect(editor).not.toContain("costBasis");
    expect(editor).not.toContain("opening_balance");
    expect(editor).not.toContain('actionVariant="primary"');
  });
});
