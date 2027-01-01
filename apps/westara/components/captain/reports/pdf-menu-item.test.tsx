/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => ({ allowed: true }));
vi.mock("@/providers/captain-reports-access", () => ({
  useReportsAccess: () => access.allowed,
}));

import {
  PdfMenuItem,
  PdfPopoverRow,
  useRestoreFocusAfterBusy,
} from "@/components/captain/reports/pdf-menu-item";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buildHouseholdUsageUpgradeHref } from "@/lib/billing/plan-upgrade-rescue-shared";
import en from "@/messages/en.json";

let root: Root;
let host: HTMLDivElement;
const onExport = vi.fn();

function render(node: React.ReactNode) {
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        timeZone="Europe/Berlin"
        messages={en}
      >
        {node}
      </NextIntlClientProvider>,
    ),
  );
}

function renderMenu(busy = false, disabled = false) {
  render(
    <DropdownMenu open>
      <DropdownMenuContent>
        <PdfMenuItem
          onExport={onExport}
          busy={busy}
          disabled={disabled}
          label="Download PDF"
          testId="pdf"
        />
      </DropdownMenuContent>
    </DropdownMenu>,
  );
}

const byId = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  onExport.mockClear();
});

describe("PdfMenuItem", () => {
  it("exports with reports in the plan", async () => {
    access.allowed = true;
    renderMenu();
    await act(async () => byId("pdf")?.click());
    expect(onExport).toHaveBeenCalledOnce();
    expect(byId("reports-plan-note")).toBeNull();
  });

  it("shows the plan note inline and does not export on Free", async () => {
    access.allowed = false;
    renderMenu();
    expect(byId("reports-plan-note")).toBeNull();
    await act(async () => byId("pdf")?.click());
    expect(onExport).not.toHaveBeenCalled();
    expect(byId("reports-plan-note")).not.toBeNull();
    expect(byId("pdf")).not.toBeNull();
  });

  it("reaches the upgrade item with the arrow keys on Free", async () => {
    access.allowed = false;
    renderMenu();
    const row = byId("pdf");
    await act(async () => row?.click());
    const cta = byId("reports-plan-note-cta");
    expect(cta?.getAttribute("role")).toBe("menuitem");
    expect(cta?.getAttribute("href")).toBe(
      buildHouseholdUsageUpgradeHref("saas_pro", "reports_gate"),
    );
    await act(async () => row?.focus());
    await act(async () => {
      row?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(document.activeElement).toBe(cta);
  });

  it("keeps the PDF row enabled on Free without data and opens the note", async () => {
    access.allowed = false;
    renderMenu(false, true);
    const row = byId("pdf");
    expect(row?.hasAttribute("disabled")).toBe(false);
    expect(row?.getAttribute("aria-disabled")).toBeNull();
    expect(row?.hasAttribute("data-disabled")).toBe(false);
    await act(async () => row?.click());
    expect(byId("reports-plan-note")).not.toBeNull();
  });

  it("keeps the PDF row disabled on a paid plan without data", async () => {
    access.allowed = true;
    renderMenu(false, true);
    const row = byId("pdf");
    expect(row?.hasAttribute("data-disabled")).toBe(true);
    await act(async () => row?.click());
    expect(onExport).not.toHaveBeenCalled();
  });

  it("does not export while busy", async () => {
    access.allowed = true;
    renderMenu(true);
    expect(byId("pdf")?.getAttribute("aria-busy")).toBe("true");
    await act(async () => byId("pdf")?.click());
    expect(onExport).not.toHaveBeenCalled();
  });
});

describe("PdfPopoverRow", () => {
  it("exports with reports in the plan", async () => {
    access.allowed = true;
    render(<PdfPopoverRow onExport={onExport} label="PDF" testId="row" />);
    await act(async () => byId("row")?.click());
    expect(onExport).toHaveBeenCalledOnce();
  });

  it("shows the plan note on Free instead of exporting", async () => {
    access.allowed = false;
    render(<PdfPopoverRow onExport={onExport} label="PDF" testId="row" />);
    await act(async () => byId("row")?.click());
    expect(onExport).not.toHaveBeenCalled();
    expect(byId("reports-plan-note")).not.toBeNull();
  });

  it("keeps the upgrade link in the normal tab order on Free", async () => {
    access.allowed = false;
    render(<PdfPopoverRow onExport={onExport} label="PDF" testId="row" />);
    await act(async () => byId("row")?.click());
    const cta = byId("reports-plan-note-cta");
    expect(cta?.getAttribute("href")).toBe(
      buildHouseholdUsageUpgradeHref("saas_pro", "reports_gate"),
    );
    expect(cta?.getAttribute("tabindex")).not.toBe("-1");
    expect(cta?.getAttribute("role")).not.toBe("menuitem");
  });

  it("keeps the row enabled on Free without data and opens the note", async () => {
    access.allowed = false;
    render(
      <PdfPopoverRow onExport={onExport} label="PDF" testId="row" disabled />,
    );
    expect(byId("row")?.hasAttribute("disabled")).toBe(false);
    await act(async () => byId("row")?.click());
    expect(onExport).not.toHaveBeenCalled();
    expect(byId("reports-plan-note")).not.toBeNull();
  });

  it("keeps the row disabled on a paid plan without data", () => {
    access.allowed = true;
    render(
      <PdfPopoverRow onExport={onExport} label="PDF" testId="row" disabled />,
    );
    expect(byId("row")?.hasAttribute("disabled")).toBe(true);
  });
});

function FocusHarness({ busy }: { busy: boolean }) {
  const ref = useRestoreFocusAfterBusy<HTMLButtonElement>(busy);
  return (
    <button type="button" ref={ref} disabled={busy} data-testid="trigger">
      menu
    </button>
  );
}

/** happy-dom may not blur a disabled button; report lost focus explicitly. */
function loseFocus() {
  Object.defineProperty(document, "activeElement", {
    configurable: true,
    get: () => document.body,
  });
}

function restoreFocusReporting() {
  Reflect.deleteProperty(document, "activeElement");
}

afterEach(restoreFocusReporting);

describe("useRestoreFocusAfterBusy", () => {
  it("returns focus to the trigger when busy ends and focus was lost", () => {
    render(<FocusHarness busy={false} />);
    const trigger = byId("trigger");
    act(() => trigger?.focus());
    expect(document.activeElement).toBe(trigger);
    render(<FocusHarness busy />);
    loseFocus();
    expect(document.activeElement).toBe(document.body);
    const focus = vi.spyOn(trigger as HTMLElement, "focus");
    render(<FocusHarness busy={false} />);
    expect(focus).toHaveBeenCalledOnce();
  });

  it("does not steal focus that moved elsewhere", () => {
    const other = document.createElement("input");
    document.body.append(other);
    render(<FocusHarness busy />);
    other.focus();
    const focus = vi.spyOn(byId("trigger") as HTMLElement, "focus");
    render(<FocusHarness busy={false} />);
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(other);
    other.remove();
  });

  it("restores the kebab trigger after a keyboard PDF export", async () => {
    access.allowed = true;
    let finish: () => void = () => {};
    function Kebab() {
      const [busy, setBusy] = useState(false);
      const ref = useRestoreFocusAfterBusy<HTMLButtonElement>(busy);
      return (
        <DropdownMenu defaultOpen>
          <DropdownMenuTrigger ref={ref} disabled={busy} data-testid="kebab">
            menu
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <PdfMenuItem
              busy={busy}
              label="Download PDF"
              testId="pdf"
              onExport={() => {
                setBusy(true);
                finish = () => setBusy(false);
              }}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    render(<Kebab />);
    const item = byId("pdf");
    await act(async () => item?.focus());
    await act(async () => {
      item?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
      item?.dispatchEvent(
        new KeyboardEvent("keyup", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(byId("kebab")?.hasAttribute("disabled")).toBe(true);
    loseFocus();
    const trigger = byId("kebab") as HTMLElement;
    const focus = vi.spyOn(trigger, "focus");
    await act(async () => finish());
    expect(byId("kebab")?.hasAttribute("disabled")).toBe(false);
    expect(focus).toHaveBeenCalledOnce();
  });
});
