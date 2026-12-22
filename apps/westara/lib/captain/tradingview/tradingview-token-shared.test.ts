import { describe, expect, it } from "vitest";

import {
  generateTradingViewToken,
  hashTradingViewToken,
  isPlausibleTradingViewToken,
  tradingViewPublicOrigin,
  tradingViewTokenHint,
  tradingViewWebhookUrl,
} from "@/lib/captain/tradingview/tradingview-token-shared";

describe("TradingView webhook tokens", () => {
  it("issues an unguessable token and stores only a hash and a hint", () => {
    const token = generateTradingViewToken();
    expect(token).toHaveLength(43);
    expect(isPlausibleTradingViewToken(token)).toBe(true);
    expect(isPlausibleTradingViewToken("short")).toBe(false);
    expect(hashTradingViewToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashTradingViewToken(token)).toBe(hashTradingViewToken(token));
    expect(tradingViewTokenHint(token)).toBe(token.slice(-4));
    expect(tradingViewTokenHint(token)).not.toBe(token);
    expect(generateTradingViewToken()).not.toBe(token);
  });

  it("builds the public webhook address from the app origin", () => {
    expect(
      tradingViewPublicOrigin({
        nextAuthUrl: "https://app.westara.io/ignored",
      }),
    ).toBe("https://app.westara.io");
    const token = generateTradingViewToken();
    expect(tradingViewWebhookUrl("https://app.westara.io/", token)).toBe(
      `https://app.westara.io/api/webhooks/tradingview/${token}`,
    );
  });
});
