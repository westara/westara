import { describe, expect, it } from "vitest";

import { fleetReconcileQuantityHint } from "@/lib/captain/fleet/fleet-reconcile-quantity-hint-shared";
import { createTestNamespaceTranslator } from "@/lib/captain/i18n/test-namespace-translator-shared";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

function fleetTranslator(locale: "en" | "de") {
  const messages = locale === "de" ? deMessages : enMessages;
  return createTestNamespaceTranslator(
    messages.fleet as Record<string, unknown>,
  );
}

describe("fleetReconcileQuantityHint", () => {
  it("warns when fleet quantity exceeds logbook net with events present", () => {
    const t = fleetTranslator("en");
    const result = fleetReconcileQuantityHint(
      (key, values) => (values ? t(key, values) : t(key)),
      "en-US",
      {
        fleetQuantity: 10,
        logbookNetQuantity: 7,
        hasLogbookEvents: true,
      },
    );

    expect(result?.tone).toBe("warn");
    expect(result?.message).toContain("10");
    expect(result?.message).toContain("7");
    expect(result?.message).not.toContain("de-DE");
  });

  it("returns null when quantities match within epsilon", () => {
    const t = fleetTranslator("en");
    expect(
      fleetReconcileQuantityHint(
        (key, values) => (values ? t(key, values) : t(key)),
        "en-US",
        {
          fleetQuantity: 5,
          logbookNetQuantity: 5,
          hasLogbookEvents: true,
        },
      ),
    ).toBeNull();
  });

  it("localizes reconcile copy in German", () => {
    const t = fleetTranslator("de");
    const result = fleetReconcileQuantityHint(
      (key, values) => (values ? t(key, values) : t(key)),
      "de-DE",
      {
        fleetQuantity: 1000,
        logbookNetQuantity: 500,
        hasLogbookEvents: true,
      },
    );

    expect(result?.message).toContain("1.000");
    expect(result?.message).toContain("500");
    expect(result?.message).toMatch(/Positionen|Verlauf/i);
  });
});

describe("fleet ICU plural toasts", () => {
  it("renders healed toast without raw ICU syntax", () => {
    const t = fleetTranslator("en");
    const message = t("toast.healedDescription", { count: 3 });
    expect(message).toContain("3");
    expect(message).toContain("position");
    expect(message).not.toContain("{count, plural");
  });

  it("renders German healed toast", () => {
    const t = fleetTranslator("de");
    const message = t("toast.healedDescription", { count: 2 });
    expect(message).toContain("2");
    expect(message).toContain("Positionen");
    expect(message).not.toContain("{count, plural");
  });
});
