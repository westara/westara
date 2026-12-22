import { describe, expect, it } from "vitest";

import { parseOpsMailPageTab } from "./ops-mail-tabs-shared";

describe("parseOpsMailPageTab", () => {
  it("defaults to posture and accepts templates", () => {
    expect(parseOpsMailPageTab(null)).toBe("posture");
    expect(parseOpsMailPageTab("")).toBe("posture");
    expect(parseOpsMailPageTab("live")).toBe("posture");
    expect(parseOpsMailPageTab("templates")).toBe("templates");
  });
});
