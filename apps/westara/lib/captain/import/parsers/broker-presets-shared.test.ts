import { describe, expect, it } from "vitest";

import {
  type BrokerPresetId,
  brokerTemplateHref,
} from "@/lib/captain/import/parsers/broker-presets-shared";

const SAMPLED: BrokerPresetId[] = [
  "volksbank",
  "comdirect",
  "trade_republic",
  "etoro",
  "robinhood",
];

describe("brokerTemplateHref", () => {
  it("hides Example CSV when it would repeat the Westara template or invent a layout", () => {
    expect(brokerTemplateHref("auto")).toBeNull();
    expect(brokerTemplateHref("interactive_brokers")).toBeNull();
    expect(brokerTemplateHref("degiro")).toBeNull();
    expect(brokerTemplateHref("consorsbank")).toBeNull();
  });

  it("points named brokers at their own sample", () => {
    for (const preset of SAMPLED) {
      expect(brokerTemplateHref(preset)).toBe(
        `/api/import/template?format=csv&broker=${preset}`,
      );
    }
  });

  it("points Other at the generic CSV", () => {
    expect(brokerTemplateHref("other")).toBe("/api/import/template?format=csv");
  });
});
