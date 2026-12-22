import { describe, expect, it } from "vitest";
import type { MerchantLogoQueueRow } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { suggestMerchantLogoLocks } from "@/lib/captain/merchants/merchant-logo-suggestions-shared";

function row(
  partial: Pick<MerchantLogoQueueRow, "label" | "verdict" | "hitCount"> &
    Partial<MerchantLogoQueueRow>,
): MerchantLogoQueueRow {
  return {
    labelHash: partial.labelHash ?? partial.label.replaceAll(" ", "-"),
    label: partial.label,
    domain: partial.domain ?? null,
    status: partial.status ?? "missing",
    verdict: partial.verdict,
    hitCount: partial.hitCount,
    category: null,
  };
}

describe("suggestMerchantLogoLocks", () => {
  const pins = [
    row({
      label: "amazon",
      verdict: "pinned",
      domain: "amazon.de",
      hitCount: 4,
      status: "ready",
    }),
    row({
      label: "rewe",
      verdict: "pinned",
      domain: "rewe.de",
      hitCount: 9,
      status: "ready",
    }),
  ];

  it("marks an asked name that a pin already covers", () => {
    const [first] = suggestMerchantLogoLocks([
      ...pins,
      row({ label: "rewe markt", verdict: "open", hitCount: 2 }),
    ]);
    expect(first).toMatchObject({
      kind: "covered",
      label: "rewe markt",
      pinPhrase: "rewe",
      domain: "rewe.de",
    });
  });

  it("suggests a short form on the pinned domain", () => {
    const [first] = suggestMerchantLogoLocks([
      ...pins,
      row({ label: "amzn", verdict: "open", hitCount: 6 }),
    ]);
    expect(first).toMatchObject({
      kind: "near",
      label: "amzn",
      pinPhrase: "amazon",
      domain: "amazon.de",
    });
  });

  it("groups an unknown word that was asked often", () => {
    const suggestions = suggestMerchantLogoLocks([
      ...pins,
      row({ label: "norma fil", verdict: "open", hitCount: 2 }),
      row({ label: "norma berlin", verdict: "open", hitCount: 2 }),
    ]);
    expect(suggestions[0]).toMatchObject({
      kind: "busy",
      token: "norma",
      hits: 4,
    });
  });
});
