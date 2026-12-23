import { describe, expect, it } from "vitest";

import {
  buildBitcoinQrPayload,
  buildCryptoDonationOptions,
  buildLightningQrPayload,
  buildLiquidQrPayload,
  hasCryptoDonationOptions,
  stripUriScheme,
} from "./crypto-donations-shared";

describe("QR payload builders", () => {
  it("prefixes schemes when missing", () => {
    expect(buildLightningQrPayload("lnbc1…")).toBe("lightning:lnbc1…");
    expect(buildLightningQrPayload("user@ln.example")).toBe(
      "lightning:user@ln.example",
    );
    expect(buildBitcoinQrPayload("bc1qabc")).toBe("bitcoin:bc1qabc");
    expect(buildLiquidQrPayload("VJL…")).toBe("liquidnetwork:VJL…");
  });

  it("preserves existing schemes", () => {
    expect(buildLightningQrPayload("lightning:x")).toBe("lightning:x");
    expect(buildBitcoinQrPayload("bitcoin:y")).toBe("bitcoin:y");
    expect(buildLiquidQrPayload("liquid:z")).toBe("liquid:z");
  });
});

describe("stripUriScheme", () => {
  it("removes known crypto schemes", () => {
    expect(stripUriScheme("bitcoin:bc1")).toBe("bc1");
    expect(stripUriScheme("LIGHTNING:lnurl1")).toBe("lnurl1");
  });
});

describe("buildCryptoDonationOptions", () => {
  it("omits empty methods and builds ordered options", () => {
    const options = buildCryptoDonationOptions({
      lightningUri: "lnbc1x",
      bitcoinAddress: null,
      liquidAddress: "  liquidaddr  ",
    });
    expect(options.map((o) => o.method)).toEqual(["lightning", "liquid"]);
    expect(hasCryptoDonationOptions(options)).toBe(true);
    expect(hasCryptoDonationOptions([])).toBe(false);
  });

  it("uses Bitcoin BTC label and avoids em-dashes in fallback hints", () => {
    const options = buildCryptoDonationOptions({
      lightningUri: "lnbc1x",
      bitcoinAddress: "bc1qexample",
      liquidAddress: "lq1example",
    });
    const btc = options.find((o) => o.method === "bitcoin");
    expect(btc?.label).toBe("Bitcoin BTC");
    for (const option of options) {
      expect(option.hint).not.toContain("—");
    }
  });
});
