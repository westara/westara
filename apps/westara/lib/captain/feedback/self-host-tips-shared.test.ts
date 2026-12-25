import { describe, expect, it } from "vitest";

import {
  lightningQrPayload,
  onchainQrPayload,
  resolveSelfHostTipAddresses,
  tipQrPayload,
  visibleTipAddress,
} from "./self-host-tips-shared";

describe("visibleTipAddress", () => {
  it.each([
    null,
    undefined,
    "",
    "   ",
    "REPLACE_ME_BTC",
    "REPLACE_ME_LN",
    "  REPLACE_ME  ",
  ])("hides %j", (value) => {
    expect(visibleTipAddress(value)).toBeNull();
  });

  it("keeps and trims a configured value", () => {
    expect(visibleTipAddress("  value-1 ")).toBe("value-1");
  });
});

describe("resolveSelfHostTipAddresses", () => {
  it("returns null when both are hidden", () => {
    expect(
      resolveSelfHostTipAddresses({ btc: "REPLACE_ME_BTC", lightning: "" }),
    ).toBeNull();
    expect(resolveSelfHostTipAddresses({})).toBeNull();
  });

  it("keeps the one that is configured", () => {
    expect(
      resolveSelfHostTipAddresses({ btc: "REPLACE_ME_BTC", lightning: "ln-1" }),
    ).toEqual({ btc: null, lightning: "ln-1" });
    expect(
      resolveSelfHostTipAddresses({ btc: "btc-1", lightning: null }),
    ).toEqual({ btc: "btc-1", lightning: null });
  });
});

describe("QR payloads", () => {
  it("adds the lightning: scheme only when missing", () => {
    expect(lightningQrPayload("ln-1")).toBe("lightning:ln-1");
    expect(lightningQrPayload("lightning:ln-1")).toBe("lightning:ln-1");
    expect(lightningQrPayload("LIGHTNING:ln-1")).toBe("LIGHTNING:ln-1");
  });

  it("adds the bitcoin: scheme only when missing", () => {
    expect(onchainQrPayload("btc-1")).toBe("bitcoin:btc-1");
    expect(onchainQrPayload("bitcoin:btc-1")).toBe("bitcoin:btc-1");
  });

  it("dispatches by method", () => {
    expect(tipQrPayload("lightning", "x")).toBe("lightning:x");
    expect(tipQrPayload("onchain", "x")).toBe("bitcoin:x");
  });
});
