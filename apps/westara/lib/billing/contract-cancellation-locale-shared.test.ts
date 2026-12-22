import { describe, expect, it } from "vitest";

import { resolveCancellationRequestLocale } from "@/lib/billing/contract-cancellation-locale-shared";

function headers(init: Record<string, string>) {
  return new Headers(init);
}

describe("resolveCancellationRequestLocale", () => {
  it("falls back to German without any signal", () => {
    expect(resolveCancellationRequestLocale(headers({}))).toBe("de");
    expect(
      resolveCancellationRequestLocale(
        headers({ "accept-language": "sv-SE,sv;q=0.9" }),
      ),
    ).toBe("de");
  });

  it("uses Accept-Language, q-aware", () => {
    expect(
      resolveCancellationRequestLocale(
        headers({ "accept-language": "xx,fr-FR;q=0.8,es;q=0.5" }),
      ),
    ).toBe("fr");
  });

  it("lets the locale cookie win over Accept-Language", () => {
    expect(
      resolveCancellationRequestLocale(
        headers({
          cookie: "a=1; captain-locale-preference=it; b=2",
          "accept-language": "fr",
        }),
      ),
    ).toBe("it");
  });

  it("ignores an invalid cookie value", () => {
    expect(
      resolveCancellationRequestLocale(
        headers({
          cookie: "captain-locale-preference=zz",
          "accept-language": "pl",
        }),
      ),
    ).toBe("pl");
  });
});
