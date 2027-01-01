import { describe, expect, it } from "vitest";

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import { recategorizePatchPlan } from "@/lib/captain/ai/ai-recategorize-apply-shared";
import {
  type AiReadToolResult,
  maskAiReadToolResultForModel,
  runExplainKpiTool,
} from "@/lib/captain/ai/ai-tools-shared";
import {
  assertProtectedCategoryI18nParity,
  buildAskArt9ModelMaskContext,
  createAskArt9ModelMaskState,
  isAskProtectedPlaceholderLabel,
  maskArt9HitsInPastedCsvText,
  maskAskPayloadForModel,
  maskContractsAskBlockForModel,
  protectedCategoryLabel,
  userMessageNamesCategory,
} from "@/lib/captain/ai/ask-art9-category-mask-shared";
import {
  buildContractsAskNotes,
  contractsAskPayload,
} from "@/lib/captain/contracts/contracts-ask-shared";
import { budgetTransactionPatchSchema } from "@/lib/validations/captain";

describe("ask Art. 9 category mask for model", () => {
  it("has protected-category copy in every locale", () => {
    assertProtectedCategoryI18nParity();
    expect(protectedCategoryLabel("de")).toBe("Geschützte Kategorie");
    expect(protectedCategoryLabel("en")).toBe("Protected category");
    expect(protectedCategoryLabel("fr")).toBe("Catégorie protégée");
  });

  it("masks sensitive categories in breakdown rows when not named", () => {
    const output = {
      rows: [
        { category: "Health & Medical", actual: 250, variance: 150 },
        { category: "Groceries", actual: 380, variance: -20 },
      ],
    };
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Warum sind die Lebensmittel so hoch?",
    });
    const masked = maskAskPayloadForModel(output, ctx);
    expect(masked.rows[0]?.category).toBe("Geschützte Kategorie 1");
    expect(masked.rows[0]?.category).not.toMatch(/Health|Medical|Gesundheit/i);
    expect(masked.rows[1]?.category).toBe("Groceries");
    expect(JSON.stringify(masked)).not.toContain("Health & Medical");
  });

  it("keeps category when Explain context is category-gravity for that row", () => {
    const output = {
      rows: [{ category: "Health & Medical", actual: 250, variance: 150 }],
    };
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Kurze Frage",
      explainContext: {
        topic: "category-gravity",
        category: "Health & Medical",
        categoryLabel: "Arzt & Apotheke",
        weightPct: 12,
        variance: 40,
      },
    });
    const masked = maskAskPayloadForModel(output, ctx);
    expect(masked.rows[0]?.category).toBe("Health & Medical");
  });

  it("reveals when the user names the localized category in the question", () => {
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Was steckt hinter Arzt & Apotheke diesen Monat?",
    });
    expect(
      userMessageNamesCategory(ctx.latestUserMessage, "Health & Medical", "de"),
    ).toBe(true);
    const output = {
      rows: [{ category: "Health & Medical", actual: 90, variance: 40 }],
    };
    const masked = maskAskPayloadForModel(output, ctx);
    expect(masked.rows[0]?.category).toBe("Health & Medical");
  });

  it("masks driver citation ids in explain_kpi snapshots", () => {
    const raw = runExplainKpiTool({
      topic: "category-gravity",
      category: "Donations",
      categoryLabel: "Spenden",
      weightPct: 8,
      variance: 12,
    });
    expect(raw.ok).toBe(true);
    if (!raw.ok || raw.tool !== "explain_kpi") return;
    const ctx = buildAskArt9ModelMaskContext({
      locale: "en",
      latestUserMessage: "How is my spending mix?",
    });
    const masked = maskAskPayloadForModel(raw.output, ctx);
    const citation = masked.citations.find((c) => c.kind === "driver");
    expect(citation?.id).toBe("Protected category 1");
    expect(JSON.stringify(masked)).not.toContain("Donations");
    expect(JSON.stringify(masked)).not.toContain("Spenden");
  });

  it("assigns distinct masked labels for multiple sensitive categories", () => {
    const output = {
      rows: [
        { category: "Health & Medical", amount: 10 },
        { category: "Donations", amount: 5 },
      ],
    };
    const ctx = buildAskArt9ModelMaskContext({
      locale: "en",
      latestUserMessage: "Overview please",
    });
    const masked = maskAskPayloadForModel(output, ctx);
    expect(masked.rows[0]?.category).toBe("Protected category 1");
    expect(masked.rows[1]?.category).toBe("Protected category 2");
  });

  it("masks Art. 9-adjacent payees in query_actuals rows", () => {
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Überblick bitte",
    });
    const masked = maskAskPayloadForModel(
      {
        rows: [
          {
            payee: "Praxis Dr. Muster Psychotherapie",
            category: "Health & Medical",
            amount: 120,
          },
        ],
      },
      ctx,
    );
    expect(masked.rows[0]?.payee).toBe("Geschützte Kategorie 1");
    expect(masked.rows[0]?.category).toBe("Geschützte Kategorie 2");
    expect(JSON.stringify(masked)).not.toContain("Psychotherapie");
  });

  it("adds the localized categoryLabel beside system categories for the model", () => {
    const toolResult = {
      ok: true as const,
      tool: "query_budget_variance" as const,
      output: {
        year: 2026,
        month: 11,
        truncated: false,
        total: 3,
        rows: [
          {
            category: "Asset Sale Proceeds",
            flow: "income" as const,
            planned: 0,
            actual: 180,
            variance: 180,
          },
          {
            category: "Health & Medical",
            flow: "expense" as const,
            planned: 50,
            actual: 90,
            variance: 40,
          },
          {
            category: "Gartenpflege",
            flow: "expense" as const,
            planned: 10,
            actual: 10,
            variance: 0,
          },
        ],
      },
    } satisfies AiReadToolResult;
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Was lief über Plan?",
    });
    const forModel = maskAiReadToolResultForModel(
      toolResult,
      ctx,
      createAskArt9ModelMaskState(),
    );
    if (!forModel.ok || forModel.tool !== "query_budget_variance") {
      throw new Error("expected query_budget_variance result");
    }
    const [sale, health, custom] = forModel.output.rows as Array<
      (typeof forModel.output.rows)[number] & { categoryLabel?: string }
    >;
    expect(sale?.category).toBe("Asset Sale Proceeds");
    expect(sale?.categoryLabel).toBe("Verkaufserlöse");
    // Art. 9 label is masked like the key, never leaked in German.
    expect(health?.categoryLabel).toBe(health?.category);
    expect(JSON.stringify(forModel)).not.toMatch(/Arzt|Apotheke|Health/);
    // Custom categories are already the captain's own words.
    expect(custom?.categoryLabel).toBeUndefined();
    // The client copy stays untouched.
    expect(toolResult.output.rows[0]).not.toHaveProperty("categoryLabel");
    // English needs no extra label when it equals the key. Medical has one
    // of its own, and that is masked as well.
    const en = maskAiReadToolResultForModel(
      toolResult,
      buildAskArt9ModelMaskContext({ locale: "en", latestUserMessage: "x" }),
      createAskArt9ModelMaskState(),
    );
    if (!en.ok || en.tool !== "query_budget_variance") {
      throw new Error("expected query_budget_variance result");
    }
    expect(en.output.rows[0]).not.toHaveProperty("categoryLabel");
    expect(JSON.stringify(en)).not.toMatch(/Medical/);
  });

  it("keeps ordinary payees and categories untouched", () => {
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "TK Maxx und Garten",
    });
    const masked = maskAskPayloadForModel(
      {
        rows: [
          { payee: "TK Maxx", category: "Groceries" },
          { payee: "Gartenpflege Müller", category: "Gartenpflege" },
          { payee: "Waschstraße", category: "Autopflege" },
        ],
      },
      ctx,
    );
    expect(masked.rows[0]?.payee).toBe("TK Maxx");
    expect(masked.rows[1]?.category).toBe("Gartenpflege");
    expect(masked.rows[2]?.category).toBe("Autopflege");
  });

  it("reuses stable N for the same category across two tool payloads in one request", () => {
    const state = createAskArt9ModelMaskState();
    const ctx = buildAskArt9ModelMaskContext({
      locale: "en",
      latestUserMessage: "Summary",
    });
    const first = maskAskPayloadForModel(
      { rows: [{ category: "Health & Medical" }] },
      ctx,
      state,
    );
    const second = maskAskPayloadForModel(
      { spikes: [{ category: "Health & Medical", payee: "Krankenzusatz" }] },
      ctx,
      state,
    );
    expect(first.rows[0]?.category).toBe("Protected category 1");
    expect(second.spikes[0]?.category).toBe("Protected category 1");
    expect(second.spikes[0]?.payee).toBe("Protected category 2");
  });

  it("masks large contracts payloads without leaking truncated JSON", () => {
    const rows = Array.from({ length: 60 }, (_, index) => ({
      displayName: `Psychotherapie Praxis Schmidt ${index}`,
      status: "active" as const,
      cadence: "monthly" as const,
      lastAmount: 120,
      currency: "EUR",
      kind: "insurance" as const,
      noticeBy: null,
      category: "Health & Medical",
      monthlyEquivalent: 120,
      evidenceBookings: [],
    }));
    const payload = contractsAskPayload(rows);
    const notes = buildContractsAskNotes({
      scope: "me",
      rows,
      planExpenseAnnual: 12_000,
      todayIso: "2026-10-08",
    });
    const block = [...notes, JSON.stringify(payload)].join("\n");
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Verträge",
    });
    const masked = maskContractsAskBlockForModel(
      block,
      ctx,
      createAskArt9ModelMaskState(),
    );
    expect(masked).not.toContain("Health & Medical");
    expect(masked).not.toContain("Psychotherapie");
    expect(() => JSON.parse(masked.split("\n").at(-1) ?? "[]")).not.toThrow();
  });

  it("omits contracts JSON when the trailing line is not parseable", () => {
    const block = "Scope: me\n[{broken";
    const ctx = buildAskArt9ModelMaskContext({
      locale: "en",
      latestUserMessage: "contracts",
    });
    const masked = maskContractsAskBlockForModel(
      block,
      ctx,
      createAskArt9ModelMaskState(),
    );
    expect(masked).toBe("Scope: me");
  });

  it("reveals Art. 9 category when the user names a stem (DE Gesundheit)", () => {
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Was habe ich für Gesundheit ausgegeben?",
    });
    expect(
      userMessageNamesCategory(ctx.latestUserMessage, "Health & Medical", "de"),
    ).toBe(true);
    const masked = maskAskPayloadForModel(
      { category: "Health & Medical" },
      ctx,
      createAskArt9ModelMaskState(),
    );
    expect((masked as { category: string }).category).toBe("Health & Medical");
  });

  it("masks line fields and payees beside masked categories", () => {
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Überblick",
    });
    const state = createAskArt9ModelMaskState();
    const masked = maskAskPayloadForModel(
      {
        line: "Health & Medical: 138,40 €",
        rows: [
          { payee: "Dr. Weber", category: "Health & Medical", amount: 120 },
        ],
      },
      ctx,
      state,
    ) as {
      line: string;
      rows: Array<{ payee: string; category: string }>;
    };
    expect(masked.line).not.toContain("Health & Medical");
    expect(masked.rows[0]?.category).toContain("Geschützte Kategorie");
    expect(masked.rows[0]?.payee).toContain("Geschützte Kategorie");
  });

  it("uses the same mask N for canonical and localized Art. 9 category names", () => {
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Überblick",
    });
    const state = createAskArt9ModelMaskState();
    const masked = maskAskPayloadForModel(
      {
        rows: [
          { category: "Health & Medical", amount: 1 },
          { category: "Arzt & Apotheke", amount: 2 },
        ],
      },
      ctx,
      state,
    ) as { rows: Array<{ category: string }> };
    expect(masked.rows[0]?.category).toBe(masked.rows[1]?.category);
    expect(masked.rows[0]?.category).toBe("Geschützte Kategorie 1");
  });

  it("masks detail free-text fields", () => {
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Überblick",
    });
    const masked = maskAskPayloadForModel(
      { detail: "Spenden an Caritas" },
      ctx,
    ) as { detail: string };
    expect(masked.detail).not.toContain("Spenden");
    expect(masked.detail).toMatch(/Geschützte Kategorie/);
  });

  it("tells the model when the contracts payload is partial", () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({
      name: `Contract ${i}`,
      status: "active",
      cadence: "monthly",
      lastAmount: 10,
      currency: "EUR",
      kind: "other",
      noticeBy: null,
      category: i === 2 ? "Health & Medical" : "Subscriptions",
    }));
    const block = `Scope: me\n${JSON.stringify(rows)}`;
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Verträge",
    });
    const masked = maskContractsAskBlockForModel(
      block,
      ctx,
      createAskArt9ModelMaskState(),
    );
    expect(masked).toMatch(/Showing \d+ of 60 contracts\./);
    expect(masked).not.toContain("Health & Medical");
  });

  it("masks matcher-hit payees and payees beside Art. 9 categories in pasted CSV", () => {
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "",
    });
    const state = createAskArt9ModelMaskState();
    const csv = [
      "date,payee,category,amount",
      "2026-08-01,Psychotherapie Schmidt,Health & Medical,120.00",
      "2026-08-02,Dr. Weber,Health & Medical,85.50",
      "2026-08-03,REWE,Groceries,42.10",
    ].join("\n");
    const masked = maskArt9HitsInPastedCsvText(csv, ctx, state);
    expect(masked).not.toContain("Psychotherapie Schmidt");
    expect(masked).not.toContain("Dr. Weber");
    expect(masked).not.toContain("Health & Medical");
    expect(masked).toContain("REWE");
    expect(masked).toContain("Groceries");
    expect(masked).toMatch(/Geschützte Kategorie/);
  });

  it("keeps quoted CSV cells intact while still masking Art. 9 values", () => {
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "",
    });
    const state = createAskArt9ModelMaskState();
    const csv = [
      "date,payee,category,amount",
      '2026-08-02,"Weber, Dr. med.",Health & Medical,85.50',
      "2026-08-03,REWE,Groceries,42.10",
    ].join("\n");
    const masked = maskArt9HitsInPastedCsvText(csv, ctx, state);
    expect(masked).not.toContain("Weber, Dr. med.");
    expect(masked).not.toContain("Health & Medical");
    expect(masked).toContain("REWE");
    expect(masked).toContain("Groceries");
    // Columns stay aligned: amount still last, not shifted into category.
    expect(masked.split("\n")[1]).toMatch(/,85\.50$/);
  });

  it("masks contracts payload names and categories for the model", () => {
    const rows = contractsAskPayload([
      {
        displayName: "Kirchengemeinde Musterstadt",
        status: "active",
        cadence: "yearly",
        lastAmount: 240,
        currency: "EUR",
        kind: "insurance",
        noticeBy: null,
        category: "Donations",
        monthlyEquivalent: null,
        evidenceBookings: [],
      },
    ]);
    const block = `Scope: me\n${JSON.stringify(rows)}`;
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Verträge",
    });
    const masked = maskContractsAskBlockForModel(
      block,
      ctx,
      createAskArt9ModelMaskState(),
    );
    expect(masked).not.toContain("Kirchengemeinde");
    expect(masked).not.toContain("Donations");
    expect(masked).toContain("Geschützte Kategorie");
  });

  it("keeps client tool results unmasked while model copy is masked", () => {
    const rows = [
      {
        id: "tx-1",
        date: "2026-10-01",
        payee: "Krankenzusatz",
        category: "Health & Medical",
        amount: 89,
        flow: "expense" as const,
        accountName: "Giro",
        accountLast4: "1234",
      },
    ];
    const proposal = parseActionProposal({
      id: "r-test",
      kind: "recategorize",
      title: "Recategorize 1: Health & Medical → Groceries",
      preview: {
        count: 1,
        from: "Health & Medical",
        to: "Groceries",
        sampleIds: ["tx-1"],
      },
      applyPath: "/api/budget/transactions",
      payload: { transactionIds: ["tx-1"], category: "Groceries" },
    });
    expect(proposal).not.toBeNull();
    const toolResult = {
      ok: true as const,
      tool: "query_actuals" as const,
      output: {
        year: 2026,
        month: 10,
        truncated: false,
        total: 1,
        rows,
        proposal: proposal ?? undefined,
      },
    } satisfies AiReadToolResult;
    const ctx = buildAskArt9ModelMaskContext({
      locale: "de",
      latestUserMessage: "Bitte sortieren",
    });
    const forModel = maskAiReadToolResultForModel(
      toolResult,
      ctx,
      createAskArt9ModelMaskState(),
    );
    expect(
      toolResult.ok &&
        toolResult.tool === "query_actuals" &&
        toolResult.output.proposal?.kind === "recategorize" &&
        toolResult.output.proposal.payload.category,
    ).toBe("Groceries");
    if (!forModel.ok || forModel.tool !== "query_actuals") {
      throw new Error("expected query_actuals result");
    }
    expect(forModel.output.proposal?.kind).toBe("recategorize");
    if (forModel.output.proposal?.kind !== "recategorize") {
      throw new Error("expected recategorize proposal");
    }
    expect(forModel.output.proposal.payload.category).toBe("Groceries");
    expect(JSON.stringify(forModel)).not.toContain("Krankenzusatz");
    expect(
      recategorizePatchPlan(
        parseActionProposal({
          id: "r-bad",
          kind: "recategorize",
          title: "Bad",
          preview: { count: 1, from: "X", to: "Y", sampleIds: ["tx-1"] },
          applyPath: "/api/budget/transactions",
          payload: {
            transactionIds: ["tx-1"],
            category: "Geschützte Kategorie 1",
          },
        }),
      ),
    ).toEqual([]);
    expect(
      budgetTransactionPatchSchema.safeParse({
        category: "Geschützte Kategorie 1",
      }).success,
    ).toBe(false);
  });

  it("detects protected placeholder labels in every locale", () => {
    expect(isAskProtectedPlaceholderLabel("Geschützte Kategorie 2")).toBe(true);
    expect(isAskProtectedPlaceholderLabel("Protected category 3")).toBe(true);
    expect(isAskProtectedPlaceholderLabel("Geschützte Kategorie #2")).toBe(
      true,
    );
    expect(isAskProtectedPlaceholderLabel("Groceries")).toBe(false);
  });
});
