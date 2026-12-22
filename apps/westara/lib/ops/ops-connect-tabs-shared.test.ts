import { describe, expect, it } from "vitest";

import {
  opsConnectHref,
  parseOpsConnectPageTab,
} from "./ops-connect-tabs-shared";

describe("parseOpsConnectPageTab", () => {
  it("defaults to banks", () => {
    expect(parseOpsConnectPageTab(null)).toBe("banks");
    expect(parseOpsConnectPageTab("")).toBe("banks");
    expect(parseOpsConnectPageTab("banks")).toBe("banks");
    expect(parseOpsConnectPageTab("ais")).toBe("banks");
  });

  it("maps broker aliases", () => {
    expect(parseOpsConnectPageTab("brokers")).toBe("brokers");
    expect(parseOpsConnectPageTab("etoro")).toBe("brokers");
    expect(parseOpsConnectPageTab("broker")).toBe("brokers");
  });
});

describe("opsConnectHref", () => {
  it("omits the default tab", () => {
    expect(opsConnectHref("banks")).toBe("/ops/connect");
    expect(opsConnectHref("brokers")).toBe("/ops/connect?tab=brokers");
  });
});
