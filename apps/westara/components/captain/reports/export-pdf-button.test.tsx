/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => ({ allowed: true }));
vi.mock("@/providers/captain-reports-access", () => ({
  useReportsAccess: () => access.allowed,
}));

import { ExportPdfButton } from "@/components/captain/reports/export-pdf-button";
import en from "@/messages/en.json";

let root: Root;
let host: HTMLDivElement;
const onExport = vi.fn();

function render(busy = false) {
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        timeZone="Europe/Berlin"
        messages={en}
      >
        <ExportPdfButton onExport={onExport} busy={busy} testId="pdf" />
      </NextIntlClientProvider>,
    ),
  );
  const button = document.querySelector<HTMLButtonElement>(
    '[data-testid="pdf"]',
  );
  if (!button) throw new Error("no button");
  return button;
}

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

describe("ExportPdfButton", () => {
  it("exports with reports in the plan", async () => {
    access.allowed = true;
    const button = render();
    await act(async () => button.click());
    expect(onExport).toHaveBeenCalledOnce();
  });

  it("waits while a PDF is being made", () => {
    access.allowed = true;
    const button = render(true);
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
  });

  it("explains the plan on Free and never exports", async () => {
    access.allowed = false;
    const button = render();
    await act(async () => button.click());
    expect(onExport).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(en.reports.hub.planNote);
    expect(
      document.querySelector('a[href*="reports_gate"]')?.textContent,
    ).toContain(en.reports.planGate.cta);
  });
});
