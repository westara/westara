import { describe, expect, it } from "vitest";

import {
  applyPlatformModelPreset,
  CURRENT_CATALOG_PLATFORM_MODEL_PRESET,
  clonePlatformAiRouting,
  codeDefaultEffortForSlot,
  codeDefaultModelForSlot,
  emptyPlatformAiRouting,
  isValidXaiModelIdFormat,
  normalizePlatformAiRouting,
  normalizeWithAliases,
  platformAiRoutingEqual,
  platformRoutingHasOverrides,
  resolvePlatformSlotModelId,
} from "@/lib/ops/platform-ai-routing-shared";

describe("isValidXaiModelIdFormat", () => {
  it("accepts console-style model ids", () => {
    expect(isValidXaiModelIdFormat("grok-4.5")).toBe(true);
    expect(isValidXaiModelIdFormat("grok-4.20-0309-reasoning")).toBe(true);
    expect(isValidXaiModelIdFormat("my_custom.model-1")).toBe(true);
  });

  it("rejects empty or unsafe ids", () => {
    expect(isValidXaiModelIdFormat("")).toBe(false);
    expect(isValidXaiModelIdFormat("a b")).toBe(false);
    expect(isValidXaiModelIdFormat("../evil")).toBe(false);
  });
});

describe("resolvePlatformSlotModelId", () => {
  it("uses code defaults when routing empty", () => {
    expect(
      resolvePlatformSlotModelId("stock_pulse", emptyPlatformAiRouting()),
    ).toBe("grok-4.7");
    expect(
      resolvePlatformSlotModelId(
        "stock_intelligence",
        emptyPlatformAiRouting(),
      ),
    ).toBe("grok-4.7");
    expect(
      resolvePlatformSlotModelId("stock_heavy", emptyPlatformAiRouting()),
    ).toBe("grok-4.7");
    expect(
      resolvePlatformSlotModelId(
        "budget_intelligence",
        emptyPlatformAiRouting(),
      ),
    ).toBe("grok-4.7");
    expect(codeDefaultEffortForSlot("chat")).toBe("low");
    expect(codeDefaultEffortForSlot("stock_intelligence")).toBe("medium");
    expect(codeDefaultEffortForSlot("stock_heavy")).toBe("high");
  });

  it("applies platform overrides and aliases", () => {
    const routing = normalizePlatformAiRouting({
      models: {
        stock_pulse: "legacy-fast",
        stock_intelligence: "grok-4.20-reasoning",
      },
      aliases: { "legacy-fast": "grok-4.20-0309-non-reasoning" },
      catalogExtras: [],
      notes: null,
    });
    expect(resolvePlatformSlotModelId("stock_pulse", routing)).toBe(
      "grok-4.20-0309-non-reasoning",
    );
    expect(resolvePlatformSlotModelId("stock_intelligence", routing)).toBe(
      "grok-4.20-0309-reasoning",
    );
  });

  it("lets chat inherit platform default", () => {
    const routing = normalizePlatformAiRouting({
      models: { default: "grok-4.3" },
      aliases: {},
      catalogExtras: [],
      notes: null,
    });
    expect(resolvePlatformSlotModelId("chat", routing)).toBe("grok-4.3");
  });
});

describe("normalizePlatformAiRouting", () => {
  it("strips invalid entries", () => {
    const routing = normalizePlatformAiRouting({
      models: {
        stock_pulse: "ok-model",
        chat: "not valid!",
      },
      aliases: { good: "also-good", bad: "no spaces" },
      catalogExtras: [
        { id: "grok-next", label: "Next" },
        { id: "bad id", label: "Nope" },
      ],
      notes: "  hello  ",
    });
    expect(routing.models.stock_pulse).toBe("ok-model");
    expect(routing.models.chat).toBeUndefined();
    expect(routing.aliases).toEqual({ good: "also-good" });
    expect(routing.catalogExtras).toEqual([{ id: "grok-next", label: "Next" }]);
    expect(routing.notes).toBe("hello");
    expect(platformRoutingHasOverrides(routing)).toBe(true);
  });
});

describe("normalizeWithAliases + code defaults", () => {
  it("maps legacy through ops then code aliases", () => {
    expect(
      normalizeWithAliases("grok-4-heavy", {
        "grok-4-heavy": "grok-4.5",
      }),
    ).toBe("grok-4.5");
  });

  it("reads env for deployment default slot", () => {
    expect(codeDefaultModelForSlot("default", "grok-4.3")).toBe("grok-4.3");
  });
});

describe("CURRENT_CATALOG_PLATFORM_MODEL_PRESET", () => {
  it("stores the flagship id and still resolves to the code flagship", () => {
    const next = applyPlatformModelPreset(
      emptyPlatformAiRouting(),
      CURRENT_CATALOG_PLATFORM_MODEL_PRESET,
    );
    expect(next.models.stock_pulse).toBe("grok-4.7");
    expect(next.models.chat).toBe("grok-4.7");
    expect(
      resolvePlatformSlotModelId(
        "stock_pulse",
        next,
        "grok-4.20-0309-non-reasoning",
      ),
    ).toBe("grok-4.7");
  });

  it("treats a saved grok-4.6 catalog pin as follow-code, not the stale env", () => {
    const routing = normalizePlatformAiRouting({
      models: {
        default: "grok-4.6",
        chat: "grok-4.6",
        insights: "grok-4.6",
        stock_pulse: "grok-4.6",
        stock_intelligence: "grok-4.6",
        stock_heavy: "grok-4.6",
        budget_intelligence: "grok-4.6",
        bank_csv: "grok-4.6",
        budget_rules_suggest: "grok-4.6",
      },
      aliases: {},
      catalogExtras: [],
      notes: null,
    });
    const staleEnv = "grok-4.20-0309-non-reasoning";
    expect(resolvePlatformSlotModelId("chat", routing, staleEnv)).toBe(
      "grok-4.7",
    );
    expect(resolvePlatformSlotModelId("bank_csv", routing, staleEnv)).toBe(
      "grok-4.7",
    );
    expect(resolvePlatformSlotModelId("stock_heavy", routing, staleEnv)).toBe(
      "grok-4.7",
    );
  });
});

describe("clonePlatformAiRouting / platformAiRoutingEqual", () => {
  it("clones nested maps and treats equal clones as equal", () => {
    const original = emptyPlatformAiRouting();
    original.models.chat = "grok-4.5";
    original.aliases = { "old-id": "grok-4.5" };
    original.catalogExtras = [{ id: "grok-5", label: "Grok 5" }];
    const clone = clonePlatformAiRouting(original);
    expect(platformAiRoutingEqual(original, clone)).toBe(true);
    clone.models.chat = "grok-4";
    expect(platformAiRoutingEqual(original, clone)).toBe(false);
    expect(original.models.chat).toBe("grok-4.5");
  });
});
