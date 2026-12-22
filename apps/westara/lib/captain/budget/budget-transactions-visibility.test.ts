import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { budgetTransactionIsInboxHidden } from "@/lib/captain/budget/budget-transactions-shared";
import {
  budgetActualsVisibleClause,
  budgetTransactionCreatedAtExactSql,
  excludePortfolioAccountActualsClause,
  inboxVisibleClause,
} from "@/lib/captain/budget/budget-transactions-visibility";

const dialect = new PgDialect();

function render(clause: Parameters<PgDialect["sqlToQuery"]>[0]) {
  const query = dialect.sqlToQuery(clause);
  return { text: query.sql.replace(/\s+/g, " "), params: query.params };
}

describe("budgetActualsVisibleClause (app list = MCP reads)", () => {
  it("hides cleared hashed twins", () => {
    const { text, params } = render(inboxVisibleClause());
    expect(text).toContain('"budget_transactions"."cleared" = $1');
    expect(text).toContain('"budget_transactions"."import_hash" is null');
    expect(params).toEqual([false]);
  });

  it("hides split identity rows, keeps legs", () => {
    const { text } = render(inboxVisibleClause());
    expect(text).toContain(
      '"budget_transactions"."split_role" is distinct from \'identity\'',
    );
    expect(text).not.toContain("'leg'");
  });

  it("excludes depot (bank_portfolio) accounts", () => {
    const { text } = render(excludePortfolioAccountActualsClause());
    expect(text).toContain("not exists");
    expect(text).toContain("'bank_portfolio'");
    expect(text).toContain(
      '"accounts"."id" = "budget_transactions"."account_id"',
    );
  });

  it("is the AND of both, nothing else", () => {
    const both = render(budgetActualsVisibleClause()).text;
    expect(both).toContain(render(inboxVisibleClause()).text);
    expect(both).toContain(render(excludePortfolioAccountActualsClause()).text);
  });

  it("matches the in-memory twin on every flag combination", () => {
    // SQL: visible when (cleared = false OR import_hash IS NULL)
    //      AND split_role IS DISTINCT FROM 'identity'.
    const sqlVisible = (row: {
      cleared: boolean;
      importHash: string | null;
      splitRole: "identity" | "leg" | null;
    }) =>
      (!row.cleared || row.importHash == null) && row.splitRole !== "identity";
    for (const cleared of [false, true]) {
      for (const importHash of [null, "bankais:vitest:1"]) {
        for (const splitRole of [null, "identity", "leg"] as const) {
          if (splitRole === "leg" && importHash) continue; // DB check forbids
          const row = { cleared, importHash, splitRole };
          expect(budgetTransactionIsInboxHidden(row)).toBe(!sqlVisible(row));
        }
      }
    }
  });
});

describe("budgetTransactionCreatedAtExactSql", () => {
  it("keeps microseconds in UTC", () => {
    const { text } = render(budgetTransactionCreatedAtExactSql());
    expect(text).toContain("AT TIME ZONE 'UTC'");
    expect(text).toContain('HH24:MI:SS.US"Z"');
  });
});
