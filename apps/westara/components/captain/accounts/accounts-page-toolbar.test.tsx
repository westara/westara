/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const pushMock = vi.hoisted(() => vi.fn());
const refreshMock = vi.hoisted(() => vi.fn());
const readBankAisStatusShared = vi.hoisted(() =>
  vi.fn().mockResolvedValue(null),
);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

vi.mock("@/hooks/use-entitlements", () => ({
  useHasFeature: () => true,
}));

vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: vi.fn() }),
}));

vi.mock("@/hooks/use-accounts-copy", () => ({
  useAccountsCopy: () => ({
    toolbar: {
      addAccount: "Add manual account",
      import: "Import",
      viewAria: "Account layout",
      viewList: "List",
      viewByOwner: "By owner",
      viewByBank: "By bank",
    },
    illiquid: {
      addCta: "Add illiquid asset",
    },
    export: {
      menuAria: "Accounts options",
      actionsSection: "Add",
      exportSection: "Export",
      csv: "CSV",
      pdfReport: "PDF report",
      pdfPreparing: "Preparing PDF",
    },
  }),
}));

vi.mock("@/hooks/use-bank-ais-copy", () => ({
  useBankAisCopy: () => ({
    connectCta: "Connect bank",
    syncNow: "Sync now",
    syncBankNow: "Sync bank",
    syncDepotNow: "Sync depot",
    syncWait: "Syncing",
    syncBankWait: "Syncing bank",
    syncDepotWait: "Syncing depot",
    mapChooseAccounts: "Choose accounts",
    mapChooseAccountsShort: "Choose",
    mapChooseAccountsOpen: (count: number) => `Choose (${count})`,
    progressReopen: "Show progress",
    returnConnecting: "Connecting",
    overflowSection: "Bank",
    toastSyncFailed: "Sync failed",
  }),
}));

vi.mock("@/lib/captain/bank-ais/bank-ais-status-read-shared", () => ({
  readBankAisStatusShared,
}));

import { AccountsPageToolbar } from "@/components/captain/accounts/accounts-page-toolbar";

describe("AccountsPageToolbar", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    pushMock.mockReset();
    refreshMock.mockReset();
    readBankAisStatusShared.mockResolvedValue({
      configured: true,
      entitled: true,
      connections: [],
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it("places quiet Import left of gold Connect bank and omits the view toggle", async () => {
    await act(async () => {
      root.render(
        createElement(AccountsPageToolbar, {
          onExportCsv: vi.fn(),
          onExportPdf: vi.fn(),
          initialAis: {
            configured: true,
            entitled: true,
            connections: [],
          },
        }),
      );
    });

    const importBtn = host.querySelector(
      '[data-testid="accounts-import"]',
    ) as HTMLButtonElement | null;
    const primaryBtn = host.querySelector(
      '[data-testid="accounts-bank-ais-primary"]',
    ) as HTMLButtonElement | null;
    const menuBtn = host.querySelector(
      '[data-testid="accounts-export-menu"]',
    ) as HTMLButtonElement | null;

    expect(importBtn).not.toBeNull();
    expect(primaryBtn).not.toBeNull();
    expect(menuBtn).not.toBeNull();
    expect(
      host.querySelector('[data-testid="accounts-view-toggle"]'),
    ).toBeNull();

    // Import sits left of Connect bank (DOCUMENT_POSITION_FOLLOWING === 4)
    expect(
      importBtn && primaryBtn
        ? Boolean(
            importBtn.compareDocumentPosition(primaryBtn) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          )
        : false,
    ).toBe(true);
    expect(importBtn?.className).toContain("captain-quiet-outline");
    expect(importBtn?.className).toContain("hidden");
    expect(importBtn?.className).toContain("sm:inline-flex");
    expect(primaryBtn?.className).toContain("hidden");
    expect(primaryBtn?.className).toContain("sm:inline-flex");
    expect(menuBtn?.className).toContain("size-11");
    expect(menuBtn?.className).toContain("rounded-full");

    act(() => {
      importBtn?.click();
    });
    expect(pushMock).toHaveBeenCalledWith("/import");
  });

  it("keeps Import visible even when Open Banking is not configured", async () => {
    readBankAisStatusShared.mockResolvedValue({
      configured: false,
      entitled: false,
      connections: [],
    });
    await act(async () => {
      root.render(
        createElement(AccountsPageToolbar, {
          onExportCsv: vi.fn(),
          onExportPdf: vi.fn(),
          initialAis: {
            configured: false,
            entitled: false,
            connections: [],
          },
        }),
      );
    });

    expect(
      host.querySelector('[data-testid="accounts-import"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="accounts-bank-ais-primary"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="accounts-export-menu"]'),
    ).not.toBeNull();
  });

  it("hides Import and Connect bank in illiquid mode", async () => {
    await act(async () => {
      root.render(
        createElement(AccountsPageToolbar, {
          onExportCsv: vi.fn(),
          onExportPdf: vi.fn(),
          illiquidMode: true,
          initialAis: {
            configured: true,
            entitled: true,
            connections: [],
          },
        }),
      );
    });

    expect(host.querySelector('[data-testid="accounts-import"]')).toBeNull();
    expect(
      host.querySelector('[data-testid="accounts-bank-ais-primary"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="accounts-export-menu"]'),
    ).not.toBeNull();
  });
});
