import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  BUDGET_INBOX_ACCOUNT_COL_CH_MAX,
  BUDGET_INBOX_ACCOUNT_COL_CH_MIN,
  BUDGET_INBOX_ACCOUNT_COL_PAD_REM,
  BUDGET_INBOX_CATEGORY_COL_CH_MAX,
  BUDGET_INBOX_CATEGORY_COL_CH_MIN,
  BUDGET_INBOX_CATEGORY_COL_CHROME_REM,
  BUDGET_INBOX_PAYEE_COL_CH_MAX,
  BUDGET_INBOX_PAYEE_COL_CH_MIN,
  BUDGET_INBOX_PAYEE_COL_CHROME_REM,
  budgetInboxAccountColumnCh,
  budgetInboxAccountColumnWidth,
  budgetInboxCategoryColumnCh,
  budgetInboxCategoryColumnWidth,
  budgetInboxPayeeColumnCh,
  budgetInboxPayeeColumnWidth,
  budgetInboxTableIsCompact,
} from "@/lib/captain/budget/budget-inbox-column-layout-shared";
import { westaraAppRoot } from "@/lib/monorepo-root";

describe("budgetInboxAccountColumnCh", () => {
  it("floors empty or short lines so the Konto header still fits", () => {
    expect(budgetInboxAccountColumnCh([])).toBe(
      BUDGET_INBOX_ACCOUNT_COL_CH_MIN,
    );
    expect(budgetInboxAccountColumnCh(["", "  ", null, undefined])).toBe(
      BUDGET_INBOX_ACCOUNT_COL_CH_MIN,
    );
    expect(budgetInboxAccountColumnCh(["Konto"])).toBe(
      BUDGET_INBOX_ACCOUNT_COL_CH_MIN,
    );
  });

  it("tracks the longest visible account line", () => {
    expect(budgetInboxAccountColumnCh(["Giro", "Kontokorrent"])).toBe(
      "Kontokorrent".length,
    );
    expect(budgetInboxAccountColumnCh(["ING Extra-Konto", "Giro · 0042"])).toBe(
      "ING Extra-Konto".length,
    );
  });

  it("caps a long account line so Empfänger keeps leftover space", () => {
    const long = "Familien-Gemeinschaftskonto Sparkasse";
    expect(long.length).toBeGreaterThan(BUDGET_INBOX_ACCOUNT_COL_CH_MAX);
    expect(budgetInboxAccountColumnCh([long])).toBe(
      BUDGET_INBOX_ACCOUNT_COL_CH_MAX,
    );
  });
});

describe("budgetInboxPayeeColumnCh", () => {
  it("floors a short name so the From / payee header still fits", () => {
    expect(budgetInboxPayeeColumnCh([])).toBe(BUDGET_INBOX_PAYEE_COL_CH_MIN);
    expect(budgetInboxPayeeColumnCh(["Ada Lee"])).toBe(
      BUDGET_INBOX_PAYEE_COL_CH_MIN,
    );
  });

  it("tracks a longer merchant and caps a narrative payee", () => {
    const merchant = "Netto Marken-Discount";
    expect(budgetInboxPayeeColumnCh([merchant, "REWE"])).toBe(merchant.length);
    const narrative = "A".repeat(BUDGET_INBOX_PAYEE_COL_CH_MAX + 20);
    expect(budgetInboxPayeeColumnCh([narrative])).toBe(
      BUDGET_INBOX_PAYEE_COL_CH_MAX,
    );
  });
});

describe("budgetInboxPayeeColumnWidth", () => {
  it("emits ch + logo chrome for the Empfänger col", () => {
    expect(budgetInboxPayeeColumnWidth(["Netto Marken-Discount"])).toBe(
      `calc(${"Netto Marken-Discount".length}ch + ${BUDGET_INBOX_PAYEE_COL_CHROME_REM}rem)`,
    );
  });
});

describe("budgetInboxCategoryColumnCh", () => {
  it("floors a short label so the Kategorie header still fits", () => {
    expect(budgetInboxCategoryColumnCh([])).toBe(
      BUDGET_INBOX_CATEGORY_COL_CH_MIN,
    );
    expect(budgetInboxCategoryColumnCh(["", "  ", null, undefined])).toBe(
      BUDGET_INBOX_CATEGORY_COL_CH_MIN,
    );
    expect(budgetInboxCategoryColumnCh(["Abos", "Miete"])).toBe(
      BUDGET_INBOX_CATEGORY_COL_CH_MIN,
    );
  });

  it("sizes to the longest visible label so built-in names are not capped", () => {
    const labels = [
      "Freizeit & Sport",
      "Entertainment & Sport",
      "Staatliche Leistungen",
      "Gesundheit & Medizin",
      "Schuldenrückzahlung",
      "Salary — Full-time",
      "Asset Sale Proceeds",
      "Government Benefits",
      "Dividends & Interest",
      "Childcare & School",
    ];
    for (const label of labels) {
      expect(budgetInboxCategoryColumnCh([label])).toBe(label.length);
    }
    expect(budgetInboxCategoryColumnCh(["Miete", "Freizeit & Sport"])).toBe(
      "Freizeit & Sport".length,
    );
  });

  it("caps a custom label at the stored 48 characters", () => {
    const max = "A".repeat(BUDGET_INBOX_CATEGORY_COL_CH_MAX);
    const over = "A".repeat(BUDGET_INBOX_CATEGORY_COL_CH_MAX + 12);
    expect(budgetInboxCategoryColumnCh([max])).toBe(
      BUDGET_INBOX_CATEGORY_COL_CH_MAX,
    );
    expect(budgetInboxCategoryColumnCh([over])).toBe(
      BUDGET_INBOX_CATEGORY_COL_CH_MAX,
    );
  });
});

describe("budgetInboxCategoryColumnWidth", () => {
  it("emits ch + tile, gap, and cell pad for the Kategorie col", () => {
    expect(budgetInboxCategoryColumnWidth(["Freizeit & Sport"])).toBe(
      `calc(${"Freizeit & Sport".length}ch + ${BUDGET_INBOX_CATEGORY_COL_CHROME_REM}rem)`,
    );
  });
});

describe("budgetInboxAccountColumnWidth", () => {
  it("emits ch + cell pad for the Konto col", () => {
    expect(budgetInboxAccountColumnWidth(["Kontokorrent"])).toBe(
      `calc(${"Kontokorrent".length}ch + ${BUDGET_INBOX_ACCOUNT_COL_PAD_REM}rem)`,
    );
  });
});

describe("Actuals desktop inbox column contract", () => {
  const tableSource = readFileSync(
    path.join(
      westaraAppRoot(),
      "components/captain/budget/budget-inbox-desktop-table.tsx",
    ),
    "utf8",
  );
  const cssSource = readFileSync(
    path.join(westaraAppRoot(), "app/globals.css"),
    "utf8",
  );

  it("lets Konto take leftover width; Kategorie and Empfänger follow visible lines", () => {
    expect(tableSource).toContain("budgetInboxPayeeColumnWidth");
    expect(tableSource).toContain("budgetInboxCategoryColumnWidth");
    expect(tableSource).not.toContain("budgetInboxAccountColumnWidth");
    expect(tableSource).not.toContain("w-[min(24rem,40%)]");
    expect(tableSource).not.toContain("w-[10.5rem]");
    const colgroup = tableSource.slice(
      tableSource.indexOf("<colgroup>"),
      tableSource.indexOf("</colgroup>"),
    );
    expect(colgroup).toMatch(/<col \/>/);
    expect(colgroup).toContain("categoryColWidth");
    expect(colgroup).toContain("payeeColWidth");
    expect(colgroup.indexOf("payeeColWidth")).toBeLessThan(
      colgroup.indexOf("<col />"),
    );
  });

  it("truncates Empfänger inside its column; Konto can use the spare width", () => {
    const payeeTh = tableSource.slice(
      tableSource.indexOf('sortColumn === "payee"') - 220,
      tableSource.indexOf('sortColumn === "payee"'),
    );
    expect(payeeTh).toContain('className="max-w-0 overflow-hidden p-0"');

    const accountTh = tableSource.slice(
      tableSource.indexOf('sortColumn === "importNote"') - 220,
      tableSource.indexOf('sortColumn === "importNote"'),
    );
    expect(accountTh).toContain("overflow-hidden");
    expect(accountTh).not.toContain("max-w-0");
  });

  it("documents content-sized Empfänger and leftover Konto in table CSS", () => {
    expect(cssSource).toMatch(
      /\.budget-inbox-table\s*\{[^}]*table-layout:\s*fixed/,
    );
    expect(cssSource).toMatch(/Konto is\s*leftover/);
    expect(cssSource).toMatch(/Empfänger size to the longest visible label/);
  });
});

describe("Actuals row hint leaves the wheel on the list", () => {
  it("keeps the cursor-tracked hint non-hoverable so it cannot cover the scroller", () => {
    const desktop = readFileSync(
      path.join(
        westaraAppRoot(),
        "components/captain/budget/budget-inbox-desktop-table.tsx",
      ),
      "utf8",
    );
    const phone = readFileSync(
      path.join(
        westaraAppRoot(),
        "components/captain/budget/budget-transaction-row-mobile.tsx",
      ),
      "utf8",
    );
    for (const source of [desktop, phone]) {
      expect(source).toMatch(
        /<Tooltip[^>]*trackCursorAxis="x"[^>]*disableHoverablePopup/,
      );
      expect(source).toContain('variant="panel"');
      expect(source).toContain("text-muted-foreground");
      expect(source).not.toContain("<TooltipContent>");
    }
  });
});

describe("budgetInboxTableIsCompact", () => {
  it("folds category under the payee only in a narrow, measured table", () => {
    expect(budgetInboxTableIsCompact(770)).toBe(true);
    expect(budgetInboxTableIsCompact(1100)).toBe(false);
    expect(budgetInboxTableIsCompact(null)).toBe(false);
    expect(budgetInboxTableIsCompact(0)).toBe(false);
  });
});
