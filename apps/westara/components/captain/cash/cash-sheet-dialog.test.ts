import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Desktop centering must use ! utilities. [data-side=bottom] sets inset-x-0
 * and bottom-0 at the same specificity, so a plain lg:-translate-x-1/2
 * shifts a full-width sheet halfway off the left edge.
 */
const files = [
  "cash-split-sheet.tsx",
  "cash-deposit-sheet.tsx",
  "cash-spend-sheet.tsx",
  "cash-expense-sheet.tsx",
];

describe("cash sheets center on lg", () => {
  it("pins the shared dialog with important offsets", () => {
    const source = readFileSync(join(__dirname, "cash-form-sheet.tsx"), "utf8");
    expect(source).toContain("lg:!inset-x-auto");
    expect(source).toContain("lg:!left-1/2");
    expect(source).toContain("lg:!top-1/2");
    expect(source).toContain("lg:!-translate-x-1/2");
    expect(source).toContain("lg:!-translate-y-1/2");
    expect(source).toContain("useMobileFormSheetKeyboardLayout");
    expect(source).toContain("budget-sheet-form");
    expect(source).toContain("window.scrollTo(0, 0)");
    expect(source).not.toMatch(/[^!]lg:-translate-x-1\/2/);
    expect(source).not.toMatch(/[^!]lg:left-1\/2/);
  });

  it.each(files)("%s uses the shared phone sheet", (name) => {
    const source = readFileSync(join(__dirname, name), "utf8");
    expect(source).toContain("<CashFormSheet");
    expect(source).toContain("<BudgetSheetBody");
    expect(source).not.toMatch(/[^!]lg:-translate-x-1\/2/);
  });
});

describe("Aufteilen uses the booking form controls", () => {
  it("amount and category fields, no chip rails or step counter", () => {
    const source = readFileSync(
      join(__dirname, "cash-split-sheet.tsx"),
      "utf8",
    );
    expect(source).toContain("id={`cash-split-amount-${line.key}`}");
    expect(source).toContain('inputMode="decimal"');
    expect(source).toContain("value={line.raw}");
    expect(source).toContain(
      "updateLine(line.key, { raw: event.target.value })",
    );
    expect(source).toContain("parseBudgetMoneyInput(line.raw)");
    expect(source).toContain("BudgetWritableCategoryField");
    expect(source).toContain("equalBudgetSplitAmounts");
    expect(source).toContain('t("split.restStays")');
    expect(source).not.toContain("data-cash-chips");
    expect(source).not.toContain('t("split.step"');
  });
});

describe("the euro field can take the full amount", () => {
  it("puts Alles inside the money control", () => {
    const field = readFileSync(
      join(__dirname, "../money-amount-field.tsx"),
      "utf8",
    );
    expect(field).toContain("data-cash-fill-amount");
    expect(field).toContain("captain-money-amount-wrap--fill");
  });
});

describe("assign deposit matches the booking dialog", () => {
  it("uses the gold footer, a hairline wallet row, and no book-anyway control", () => {
    const source = readFileSync(
      join(__dirname, "cash-deposit-sheet.tsx"),
      "utf8",
    );
    expect(source).toContain('variant="gold"');
    expect(source).toContain('t("actions.cancel")');
    expect(source).toContain('t("deposit.after"');
    expect(source).toContain('t("deposit.overspend"');
    expect(source).toContain("cash-deposit-wallet");
    expect(source).not.toContain("rounded-lg border");
    expect(source).not.toContain("bookAnyway");
  });
});

describe("Ausgabe note", () => {
  it.each(["cash-spend-sheet.tsx", "cash-expense-sheet.tsx"])(
    "%s shows a one-line note",
    (name) => {
      const source = readFileSync(join(__dirname, name), "utf8");
      if (name === "cash-spend-sheet.tsx") {
        const note = source.match(
          /<input\s+id=\{\x60\$\{uid\}-note\x60\}[\s\S]*?\/>/,
        );
        expect(note?.[0]).toContain('type="text"');
        expect(note?.[0]).toContain("value={notes}");
      } else {
        expect(source).toContain("budget-form-textarea--note");
        expect(source).toContain("rows={1}");
      }
      expect(source).toContain("BUDGET_BOOKING_NOTE_MAX_LEN");
      expect(source).toContain('t("page.note")');
      expect(source).not.toMatch(
        /mode\.kind === "edit" \? \(\s*<div className="budget-form-field min-w-0">\s*<Label htmlFor=\{`\$\{uid\}-note`\}/,
      );
    },
  );

  it("keeps the note to one line in the form styles", () => {
    const css = readFileSync(
      join(__dirname, "../../../app/globals.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\.captain-textarea\.budget-form-textarea--payee,\s*\.captain-textarea\.budget-form-textarea--note \{/,
    );
  });
});

describe("Ausgabe uses the Aufteilen booking form", () => {
  it.each(["cash-spend-sheet.tsx", "cash-expense-sheet.tsx"])(
    "%s has the amount, category, remainder and gold Fertig",
    (name) => {
      const source = readFileSync(join(__dirname, name), "utf8");
      if (name === "cash-spend-sheet.tsx") {
        expect(source).toContain("id={`${uid}-amount`}");
        expect(source).toContain('inputMode="decimal"');
        expect(source).toContain("value={raw}");
        expect(source).toContain("parseBudgetMoneyInput(raw)");
      } else {
        expect(source).toContain("BudgetMoneyAmountField");
      }
      expect(source).toContain("BudgetWritableCategoryField");
      expect(source).toContain('t("split.remaining"');
      expect(source).toContain('t("split.restStays")');
      expect(source).toContain('t("actions.done")');
      expect(source).toContain('variant="gold"');
      expect(source).toContain('t("sheet.fillAll")');
      if (name === "cash-spend-sheet.tsx") {
        expect(source).toContain(
          "onClick={() => setRaw(formatBudgetMoneyInput(stand))}",
        );
      } else {
        expect(source).toContain("onFill=");
      }
      expect(source).not.toContain("<select");
      expect(source).not.toContain("BUDGET_CASH_SPENT_CATEGORY");
    },
  );
});
