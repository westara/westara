import { describe, expect, it } from "vitest";

import {
  buildBitcoinQrPayload,
  buildCryptoDonationOptions,
  buildLightningQrPayload,
  buildLiquidQrPayload,
} from "@/lib/billing/crypto-donations-shared";

describe("crypto donation QR payloads", () => {
  it("prefixes bare bitcoin addresses", () => {
    expect(buildBitcoinQrPayload("bc1qexample")).toBe("bitcoin:bc1qexample");
    expect(buildBitcoinQrPayload("bitcoin:bc1qexample")).toBe(
      "bitcoin:bc1qexample",
    );
  });

  it("prefixes liquid addresses", () => {
    expect(buildLiquidQrPayload("lq1example")).toBe("liquidnetwork:lq1example");
    expect(buildLiquidQrPayload("liquidnetwork:ex1")).toBe("liquidnetwork:ex1");
  });

  it("prefixes lightning invoices and addresses", () => {
    expect(buildLightningQrPayload("lnbc1example")).toBe(
      "lightning:lnbc1example",
    );
    expect(buildLightningQrPayload("captain@example.com")).toBe(
      "lightning:captain@example.com",
    );
    expect(buildLightningQrPayload("lightning:lnurl1…")).toBe(
      "lightning:lnurl1…",
    );
  });
});

describe("buildCryptoDonationOptions", () => {
  it("orders lightning before bitcoin and liquid", () => {
    const options = buildCryptoDonationOptions({
      bitcoinAddress: "bc1qbtc",
      liquidAddress: "lq1liquid",
      lightningUri: "captain@onion.onion",
    });
    expect(options.map((o) => o.method)).toEqual([
      "lightning",
      "bitcoin",
      "liquid",
    ]);
    expect(options[0]?.qrPayload).toBe("lightning:captain@onion.onion");
  });
});
