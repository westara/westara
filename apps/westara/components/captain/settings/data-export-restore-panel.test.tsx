/**
 * @vitest-environment happy-dom
 */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}));

const runtimeMock = vi.hoisted(() => ({
  value: { dataExportRestoreEnabled: true } as {
    dataExportRestoreEnabled: boolean;
  } | null,
}));

vi.mock("next-intl", () => ({
  useTranslations:
    () => (key: string, values?: { count?: number; value?: string }) => {
      if (!values) return key;
      return `${key}|${values.value ?? values.count}`;
    },
}));

vi.mock("@/hooks/use-format-locale", () => ({
  useFormatLocale: () => "en-DE",
}));

vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ localizeError: (message: string) => message }),
}));

vi.mock("@/lib/captain/toast/captain-toast", () => ({ toast: toastMock }));

vi.mock("@/providers/deployment-provider", () => ({
  useOptionalDeploymentRuntime: () => runtimeMock.value,
}));

vi.mock("@/components/captain/captain-confirm-dialog", () => ({
  CaptainConfirmDialog: ({
    open,
    title,
    description,
    confirmLabel,
    confirmDisabled,
    confirmTestId,
    variant,
    onConfirm,
  }: {
    open: boolean;
    title: string;
    description?: ReactNode;
    confirmLabel?: string;
    confirmDisabled?: boolean;
    confirmTestId?: string;
    variant?: string;
    onConfirm: () => void | Promise<void>;
  }) =>
    open
      ? createElement(
          "div",
          { role: "alertdialog", "data-variant": variant },
          createElement("h2", null, title),
          description,
          createElement(
            "button",
            {
              type: "button",
              "data-testid": confirmTestId,
              disabled: confirmDisabled,
              onClick: () => void onConfirm(),
            },
            confirmLabel,
          ),
        )
      : null,
}));

import { DataExportRestorePanel } from "@/components/captain/settings/data-export-restore-panel";

type PreviewBody = {
  empty: boolean;
  counts: Record<string, number>;
  skipped: string[];
  updated: string[];
  unmapped: string[];
};

const PREVIEW: PreviewBody = {
  empty: false,
  counts: {
    accounts: 3,
    budgetTransactions: 1204,
    alerts: 2,
    watchlist: 1,
    profile: 1,
    householdBilling: 1,
  },
  skipped: ["householdBilling"],
  updated: ["profile"],
  unmapped: [],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

let root: Root | null = null;
let container: HTMLDivElement;
let fetchMock: ReturnType<typeof vi.fn>;

function q<T extends Element = HTMLElement>(testId: string): T | null {
  return container.querySelector<T>(`[data-testid="${testId}"]`);
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  act(() => {
    root = createRoot(container);
    root.render(createElement(DataExportRestorePanel));
  });
}

async function pickFile(name = "westara-export.zip") {
  const input = q<HTMLInputElement>("data-export-restore-file");
  if (!input) throw new Error("file input missing");
  const file = new File(["zip"], name, { type: "application/zip" });
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [file],
  });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
}

function click(el: Element | null) {
  if (!el) throw new Error("element missing");
  act(() => {
    (el as HTMLElement).click();
  });
}

function requestAt(index: number): { url: string; body: FormData } {
  const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit];
  return { url, body: init.body as FormData };
}

beforeEach(() => {
  runtimeMock.value = { dataExportRestoreEnabled: true };
  toastMock.success.mockReset();
  toastMock.error.mockReset();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("DataExportRestorePanel", () => {
  it("renders nothing when the Ops flag is off", () => {
    runtimeMock.value = { dataExportRestoreEnabled: false };
    render();
    expect(container.innerHTML).toBe("");
  });

  it("starts as one Choose export… button over a hidden file input", () => {
    render();
    const choose = q<HTMLButtonElement>("data-export-restore-choose");
    expect(choose?.textContent).toBe("choose");
    expect(choose?.tagName).toBe("BUTTON");
    expect(choose?.disabled).toBe(false);

    const input = q<HTMLInputElement>("data-export-restore-file");
    expect(input?.type).toBe("file");
    expect(input?.className).toContain("sr-only");
    expect(input?.tabIndex).toBe(-1);
    expect(input?.getAttribute("accept")).toBe(".zip,application/zip");
    expect(choose?.getAttribute("aria-controls")).toBe(input?.id);

    // No browser file chrome, no Preview, no Restore before a file is read.
    expect(container.textContent).not.toContain("preview");
    expect(q("data-export-restore-open")).toBeNull();
    expect(q("data-export-restore-summary")).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it("opens the native picker from the button (keyboard path)", () => {
    render();
    const input = q<HTMLInputElement>("data-export-restore-file");
    const pick = vi.spyOn(input as HTMLInputElement, "click");
    const choose = q<HTMLButtonElement>("data-export-restore-choose");
    choose?.focus();
    expect(document.activeElement).toBe(choose);
    click(choose);
    expect(pick).toHaveBeenCalledTimes(1);
  });

  it("previews on pick, then Restore… confirms with replace never pre-ticked", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(PREVIEW))
      .mockResolvedValueOnce(jsonResponse({ ok: true, restored: 1210 }));
    render();
    await pickFile();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const preview = requestAt(0);
    expect(preview.url).toBe("/api/settings/data/restore/preview");
    expect(preview.body.get("file")).toBeInstanceOf(File);
    expect(preview.body.get("confirmReset")).toBeNull();

    const summary = q("data-export-restore-summary");
    expect(summary?.textContent).toContain("westara-export.zip");
    // Localized, ordered parts; skipped and updated sections are not counted.
    expect(summary?.textContent).toContain(
      "sections.accounts|3 · sections.budgetTransactions|1.204 · sections.other|3",
    );
    expect(summary?.textContent).toContain("householdHasData");
    expect(summary?.textContent).toContain("updatedNote");
    expect(summary?.textContent).toContain("skippedNote");
    expect(summary?.textContent).not.toContain("householdBilling");
    expect(toastMock.success).not.toHaveBeenCalled();

    expect(q("data-export-restore-choose")).toBeNull();
    const open = q<HTMLButtonElement>("data-export-restore-open");
    expect(open?.textContent).toBe("restoreAction");
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();

    click(open);
    const dialog = container.querySelector('[role="alertdialog"]');
    expect(dialog?.getAttribute("data-variant")).toBe("destructive");
    expect(dialog?.textContent).toContain("confirmReplace");

    const reset = q<HTMLInputElement>("data-export-restore-confirm-reset");
    const confirm = q<HTMLButtonElement>("data-export-restore-confirm");
    expect(reset?.checked).toBe(false);
    expect(confirm?.disabled).toBe(true);

    click(confirm);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    click(reset);
    expect(
      q<HTMLInputElement>("data-export-restore-confirm-reset")?.checked,
    ).toBe(true);
    expect(q<HTMLButtonElement>("data-export-restore-confirm")?.disabled).toBe(
      false,
    );

    click(q("data-export-restore-confirm"));
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const restore = requestAt(1);
    expect(restore.url).toBe("/api/settings/data/restore");
    expect(restore.body.get("confirmReset")).toBe("true");
    expect(toastMock.success).toHaveBeenCalledWith("restored");

    // Back to the first state.
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
    expect(q("data-export-restore-summary")).toBeNull();
    expect(q("data-export-restore-choose")).not.toBeNull();
  });

  it("clears the replace tick when the dialog is reopened", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(PREVIEW));
    render();
    await pickFile();

    click(q("data-export-restore-open"));
    click(q("data-export-restore-confirm-reset"));
    expect(
      q<HTMLInputElement>("data-export-restore-confirm-reset")?.checked,
    ).toBe(true);

    // Reopen from the row: the tick must not carry over.
    click(q("data-export-restore-open"));
    expect(
      q<HTMLInputElement>("data-export-restore-confirm-reset")?.checked,
    ).toBe(false);
  });

  it("restores into an empty household without a replace checkbox", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ ...PREVIEW, empty: true }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, restored: 1210 }));
    render();
    await pickFile();

    expect(q("data-export-restore-summary")?.textContent).toContain(
      "householdEmpty",
    );
    click(q("data-export-restore-open"));
    const dialog = container.querySelector('[role="alertdialog"]');
    expect(dialog?.getAttribute("data-variant")).toBe("default");
    expect(dialog?.textContent).toContain("confirmEmpty");
    expect(q("data-export-restore-confirm-reset")).toBeNull();
    expect(q<HTMLButtonElement>("data-export-restore-confirm")?.disabled).toBe(
      false,
    );

    click(q("data-export-restore-confirm"));
    await flush();
    const restore = requestAt(1);
    expect(restore.url).toBe("/api/settings/data/restore");
    expect(restore.body.get("confirmReset")).toBeNull();
  });

  it("blocks the restore when the export has unmapped sections", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...PREVIEW, unmapped: ["futureSection", "other2"] }),
    );
    render();
    await pickFile();

    expect(q("data-export-restore-unmapped")?.textContent).toBe(
      "unmappedNote|2",
    );
    expect(q("data-export-restore-summary")?.textContent).not.toContain(
      "futureSection",
    );
    expect(q("data-export-restore-open")).toBeNull();
    expect(q("data-export-restore-choose")).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows the server error and returns to Choose export… when preview fails", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: "Export file checksum does not match." }, 400),
    );
    render();
    await pickFile();

    expect(toastMock.error).toHaveBeenCalledWith(
      "Export file checksum does not match.",
    );
    expect(q("data-export-restore-summary")).toBeNull();
    expect(q("data-export-restore-open")).toBeNull();
    expect(q("data-export-restore-choose")?.textContent).toBe("choose");
  });

  it("keeps the dialog open and the file when the restore fails", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ ...PREVIEW, empty: true }))
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error:
              "This household already has data. Confirm reset to replace it.",
          },
          409,
        ),
      );
    render();
    await pickFile();
    click(q("data-export-restore-open"));
    click(q("data-export-restore-confirm"));
    await flush();

    expect(toastMock.error).toHaveBeenCalledWith(
      "This household already has data. Confirm reset to replace it.",
    );
    expect(toastMock.success).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(q("data-export-restore-summary")?.textContent).toContain(
      "westara-export.zip",
    );
  });
});
