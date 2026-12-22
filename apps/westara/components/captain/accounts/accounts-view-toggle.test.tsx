/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountsViewToggle } from "@/components/captain/accounts/accounts-view-toggle";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("AccountsViewToggle", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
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

  it("renders visible text labels for all enabled modes and invokes onChange", () => {
    const onChange = vi.fn();
    act(() => {
      root.render(
        createElement(AccountsViewToggle, {
          value: "list",
          onChange,
          viewAria: "Account layout",
          viewList: "List",
          viewByOwner: "By owner",
          viewByBank: "By bank",
          showOwner: true,
          showBank: true,
        }),
      );
    });

    const fieldset = host.querySelector(
      '[data-testid="accounts-view-toggle"]',
    ) as HTMLFieldSetElement | null;
    expect(fieldset?.getAttribute("aria-label")).toBe("Account layout");

    const listBtn = host.querySelector(
      '[data-testid="accounts-view-list"]',
    ) as HTMLButtonElement | null;
    const ownerBtn = host.querySelector(
      '[data-testid="accounts-view-owner"]',
    ) as HTMLButtonElement | null;
    const bankBtn = host.querySelector(
      '[data-testid="accounts-view-bank"]',
    ) as HTMLButtonElement | null;

    expect(listBtn?.textContent).toBe("List");
    expect(ownerBtn?.textContent).toBe("By owner");
    expect(bankBtn?.textContent).toBe("By bank");
    expect(listBtn?.getAttribute("aria-pressed")).toBe("true");
    expect(ownerBtn?.getAttribute("aria-pressed")).toBe("false");
    expect(bankBtn?.getAttribute("aria-pressed")).toBe("false");

    act(() => {
      ownerBtn?.click();
      bankBtn?.click();
      listBtn?.click();
    });

    expect(onChange).toHaveBeenNthCalledWith(1, "owner");
    expect(onChange).toHaveBeenNthCalledWith(2, "bank");
    expect(onChange).toHaveBeenNthCalledWith(3, "list");
  });

  it("omits owner or bank buttons when grouping is unavailable", () => {
    act(() => {
      root.render(
        createElement(AccountsViewToggle, {
          value: "owner",
          onChange: vi.fn(),
          viewAria: "Account layout",
          viewList: "List",
          viewByOwner: "By owner",
          viewByBank: "By bank",
          showOwner: true,
          showBank: false,
        }),
      );
    });

    expect(
      host.querySelector('[data-testid="accounts-view-list"]'),
    ).not.toBeNull();
    expect(
      host
        .querySelector('[data-testid="accounts-view-owner"]')
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(host.querySelector('[data-testid="accounts-view-bank"]')).toBeNull();
  });

  it("lives in the table utility strip inside accounts-toolbar-table-stack", () => {
    const settingsTable = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/accounts-settings-table.tsx",
      ),
      "utf8",
    );
    const utilityBar = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/accounts-table-utility-bar.tsx",
      ),
      "utf8",
    );
    const toolbar = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/accounts-page-toolbar.tsx",
      ),
      "utf8",
    );
    const stackIndex = settingsTable.indexOf("accounts-toolbar-table-stack");
    const utilityBarIndex = settingsTable.indexOf("<AccountsTableUtilityBar");
    const tableIndex = settingsTable.indexOf("<AccountsDesktopTable");

    expect(stackIndex).toBeGreaterThan(-1);
    expect(utilityBarIndex).toBeGreaterThan(stackIndex);
    expect(tableIndex).toBeGreaterThan(utilityBarIndex);

    const utilityIndex = utilityBar.indexOf("accounts-table-utility-bar");
    const toggleIndex = utilityBar.indexOf("<AccountsViewToggle");
    expect(utilityIndex).toBeGreaterThan(-1);
    expect(toggleIndex).toBeGreaterThan(utilityIndex);

    expect(toolbar).not.toContain("AccountsViewToggle");
  });
});
