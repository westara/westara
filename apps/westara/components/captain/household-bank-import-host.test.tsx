/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock(
  "@/components/captain/intelligence/bank-statement-import-sheet",
  () => ({
    BankStatementImportSheet: ({
      open,
      initialFiles,
    }: {
      open: boolean;
      initialFiles: File[] | null;
    }) => (
      <output data-open={open}>{initialFiles?.[0]?.name ?? "no file"}</output>
    ),
  }),
);

import { HouseholdBankImportHost } from "@/components/captain/household-bank-import-host";
import { openBankStatementImport } from "@/lib/captain/import/quick-import-shared";

let root: Root;
let host: HTMLDivElement;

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
});

const sheet = () => host.querySelector("output");
const mount = () => act(() => root.render(<HouseholdBankImportHost />));

describe("HouseholdBankImportHost", () => {
  it("stays closed until somebody asks", () => {
    mount();
    expect(sheet()?.dataset.open).toBe("false");
    act(() => openBankStatementImport());
    expect(sheet()?.dataset.open).toBe("true");
  });

  it("opens for a page that asked before the shell was listening", () => {
    // /budget/spend?import=1 opened directly: the page mounts first.
    openBankStatementImport([new File(["a"], "umsatz.csv")]);
    mount();
    expect(sheet()?.dataset.open).toBe("true");
    expect(sheet()?.textContent).toBe("umsatz.csv");
  });

  it("answers a request once, not again on the next start", () => {
    openBankStatementImport();
    mount();
    act(() => root.unmount());
    root = createRoot(host);
    mount();
    expect(sheet()?.dataset.open).toBe("false");
  });
});
