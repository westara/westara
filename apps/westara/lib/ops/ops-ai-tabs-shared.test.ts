import { describe, expect, it } from "vitest";

import { opsAiHref, parseOpsAiPageTab } from "./ops-ai-tabs-shared";

describe("parseOpsAiPageTab", () => {
  it("defaults to now", () => {
    expect(parseOpsAiPageTab(null)).toBe("now");
    expect(parseOpsAiPageTab("")).toBe("now");
    expect(parseOpsAiPageTab("live")).toBe("now");
    expect(parseOpsAiPageTab("posture")).toBe("now");
    expect(parseOpsAiPageTab("now")).toBe("now");
  });

  it("maps spend aliases", () => {
    expect(parseOpsAiPageTab("spend")).toBe("spend");
    expect(parseOpsAiPageTab("usage")).toBe("spend");
    expect(parseOpsAiPageTab("credits")).toBe("spend");
    expect(parseOpsAiPageTab("billing")).toBe("spend");
  });

  it("maps models aliases", () => {
    expect(parseOpsAiPageTab("models")).toBe("models");
    expect(parseOpsAiPageTab("routing")).toBe("models");
  });
});

describe("opsAiHref", () => {
  it("omits the default tab", () => {
    expect(opsAiHref("now")).toBe("/ops/ai");
    expect(opsAiHref()).toBe("/ops/ai");
    expect(opsAiHref("spend")).toBe("/ops/ai?tab=spend");
    expect(opsAiHref("models")).toBe("/ops/ai?tab=models");
  });
});
