import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ImportPreview } from "@/lib/captain/core/types";

// Deep proxy: every copy key is a string that is also callable.
function copyProxy(path: string): unknown {
  const fn = (...args: unknown[]) => `${path}(${args.join(",")})`;
  return new Proxy(fn, {
    get: (_t, key) =>
      key === Symbol.toPrimitive || key === "toString"
        ? () => path
        : typeof key === "symbol"
          ? undefined
          : copyProxy(`${path}.${key}`),
  });
}

vi.mock("@/hooks/use-import-copy", () => ({
  useImportCopy: () => copyProxy("copy"),
}));
vi.mock("@/hooks/use-format-base-money", () => ({
  useFormatBaseMoney: () => ({ money: (v: number) => String(v) }),
}));
vi.mock("@/components/captain/captain-info-tip", () => ({
  CaptainInfoTip: () => null,
}));
vi.mock("@/components/captain/import/import-instrument-map", () => ({
  ImportInstrumentMap: () => null,
}));
vi.mock("@/components/captain/import/import-transaction-account-map", () => ({
  ImportTransactionAccountMap: () => null,
}));
vi.mock("@/components/captain/import/import-row-review", () => ({
  ImportRowReview: ({
    entries,
  }: {
    entries: { ticker?: string; flags: { message: string }[] }[];
  }) => (
    <ul data-testid="rows">
      {entries.map((e) => (
        <li key={e.ticker}>
          {e.ticker}|{e.flags.map((f) => f.message).join(";")}
        </li>
      ))}
    </ul>
  ),
}));

import { ImportConfirmPanel } from "./import-confirm-panel";

const account = { id: "acc-1", name: "Depot", slug: "depot" } as never;

const preview = {
  fileName: "depot.csv",
  accounts: 0,
  holdings: 0,
  transactions: 2,
  closedPositions: 0,
  dividends: 0,
  budgetEntries: 0,
  aumSnapshots: 0,
  momentumSignals: 0,
  summary: { health: "clean", warnings: 0, errors: 0 },
  transactionAccountKeys: [],
  transactionDuplicates: { existing: 1, workbook: 0, manual: 0, importable: 1 },
  rowManifestStats: {
    clean: 1,
    info: 0,
    suspicious: 0,
    skipped: 1,
    importing: 1,
  },
  rowManifest: [
    {
      sheet: "transactions",
      row: 2,
      status: "clean",
      willImport: true,
      flags: [],
      summary: "Buy",
      ticker: "GOOG",
      duplicateOnAccountIds: [],
    },
    {
      sheet: "transactions",
      row: 3,
      status: "skipped",
      willImport: false,
      flags: [
        { code: "duplicate_existing", message: "Already in your logbook" },
      ],
      summary: "Sell 01.12.",
      ticker: "TSLA",
      duplicateOnAccountIds: ["acc-1"],
    },
  ],
} as unknown as ImportPreview;

describe("ImportConfirmPanel skipped rows", () => {
  it("names the skipped duplicate row with its own ticker and reason", () => {
    const html = renderToStaticMarkup(
      <ImportConfirmPanel
        preview={preview}
        selectedSheets={["transactions"]}
        existingAccounts={[account]}
        transactionAccountMapping={{ Depot: "acc-1" }}
        onTransactionAccountMappingChange={() => undefined}
        acknowledgeHoldingsSync={false}
        acknowledgeWarnings={false}
        onHoldingsSyncChange={() => undefined}
        onWarningsChange={() => undefined}
      />,
    );
    const block = html.split('data-testid="import-skipped-rows"')[1] ?? "";
    expect(block).toContain("TSLA|Already in your logbook");
    expect(block).not.toContain("GOOG");
  });
});
