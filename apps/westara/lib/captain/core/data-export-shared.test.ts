import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  omitInjectedHouseholdId,
  savingsGoalLinksForExport,
  toExportedFeedbackRow,
  toExportedTwoFactor,
} from "@/lib/captain/core/data-export-shared";

describe("toExportedFeedbackRow", () => {
  const createdAt = new Date("2026-04-01T08:00:00.000Z");

  it("keeps the captain's own text, reply wish, and status", () => {
    const row = toExportedFeedbackRow({
      createdAt,
      pageUrl: "/budget",
      body: "The total looks wrong",
      replyRequested: true,
      status: "new",
    });
    expect(row).toEqual({
      createdAt,
      pagePath: "/budget",
      text: "The total looks wrong",
      replyRequested: true,
      status: "new",
    });
    expect(Object.keys(row).sort()).toEqual([
      "createdAt",
      "pagePath",
      "replyRequested",
      "status",
      "text",
    ]);
  });

  it("treats a missing reply wish as no", () => {
    expect(
      toExportedFeedbackRow({
        createdAt,
        pageUrl: null,
        body: "no reply",
        replyRequested: null,
        status: "triaged",
      }).replyRequested,
    ).toBe(false);
    expect(
      toExportedFeedbackRow({
        createdAt,
        pageUrl: "/bridge",
        body: "no reply",
        replyRequested: false,
        status: "handled",
      }).replyRequested,
    ).toBe(false);
  });

  it("strips an email segment from the stored page path", () => {
    expect(
      toExportedFeedbackRow({
        createdAt,
        pageUrl: "/x/name@example.com/y",
        body: "path",
        replyRequested: false,
        status: "new",
      }).pagePath,
    ).toBe("/x/:id/y");
  });
});

describe("toExportedTwoFactor", () => {
  it("reports on, off, and never set without a secret", () => {
    const createdAt = new Date("2026-02-01T00:00:00.000Z");
    const enabledAt = new Date("2026-02-02T00:00:00.000Z");
    expect(toExportedTwoFactor(null)).toEqual({
      enabled: false,
      enabledAt: null,
      createdAt: null,
    });
    expect(toExportedTwoFactor({ enabledAt: null, createdAt })).toEqual({
      enabled: false,
      enabledAt: null,
      createdAt,
    });
    expect(toExportedTwoFactor({ enabledAt, createdAt })).toEqual({
      enabled: true,
      enabledAt,
      createdAt,
    });
    expect(Object.keys(toExportedTwoFactor({ enabledAt, createdAt }))).toEqual([
      "enabled",
      "enabledAt",
      "createdAt",
    ]);
  });
});

describe("captain data export fields", () => {
  const source = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "data-export.ts"),
    "utf8",
  );

  it("exports the captain's own feedback rows and notes consent proof", () => {
    expect(source).toContain(
      "userFeedback: feedbackRows.map(toExportedFeedbackRow)",
    );
    expect(source).toContain("eq(userFeedback.userId, userId)");
    expect(source).not.toContain("screenshotData");
    expect(source).not.toContain("internalNote");
    const consent = source.slice(
      source.indexOf("emailConsent:"),
      source.indexOf("userFeedback:"),
    );
    for (const field of [
      "consentVersion",
      "optedInAt",
      "confirmedAt",
      "withdrawnAt",
      "confirmMethod",
      "source",
      "checkboxText",
    ]) {
      expect(consent).toContain(field);
    }
    expect(consent).not.toContain("ipHash");
    expect(consent).not.toContain("userAgent");
  });

  it("exports the captain's own sign-up source and campaign tags (Art. 15)", () => {
    expect(source).toContain("signupAttribution: signupAttributionRows");
    expect(source).toContain("eq(signupAttributions.userId, userId)");
  });

  it("keeps conversation messages and omits the system prompt", () => {
    expect(source).toContain("messages: aiConversations.messages");
    expect(source).not.toContain("systemContext");
  });

  it("drops the household id injected onto budget rows", () => {
    expect(
      omitInjectedHouseholdId([
        { id: "tx-1", payee: "Market", householdId: "hh-1" },
      ]),
    ).toEqual([{ id: "tx-1", payee: "Market" }]);
    const budget = source.slice(
      source.indexOf("budgetTransactions:"),
      source.indexOf("budgetRules:"),
    );
    expect(budget).toContain("omitInjectedHouseholdId");
    expect(budget).toContain("revealBudgetTransactionRows");
  });

  it("keeps a goal and its own-account links in one export", () => {
    const goalId = "goal-1";
    const ownAccount = "acct-own";
    const partnerAccount = "acct-partner";
    expect(
      savingsGoalLinksForExport(
        [
          { goalId, accountId: ownAccount, userId: "partner" },
          { goalId, accountId: partnerAccount, userId: "partner" },
          { goalId: "other-goal", accountId: ownAccount, userId: "me" },
        ],
        [{ id: goalId, userId: "me" }],
        new Set([ownAccount]),
      ),
    ).toEqual([{ goalId, accountId: ownAccount, userId: "me" }]);
    expect(source).toContain("savingsGoalLinksForExport");
    expect(source).toContain("savingsGoals.userId");
  });
});
