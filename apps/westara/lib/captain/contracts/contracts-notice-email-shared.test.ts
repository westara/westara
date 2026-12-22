import { describe, expect, it } from "vitest";

import { buildContractNoticeEmailCopy } from "@/lib/captain/contracts/contracts-notice-email-shared";

describe("buildContractNoticeEmailCopy", () => {
  it("names the contracts and does not pitch cancel", () => {
    const copy = buildContractNoticeEmailCopy({
      names: ["Haftpflicht", "Telekom"],
      contractsUrl: "https://app.westara.test/budget/contracts",
      assetOrigin: "https://app.westara.test",
    });
    expect(copy.subject).toMatch(/2 contract notice-by/);
    expect(copy.text).toContain("Haftpflicht");
    expect(copy.text).toContain("Open Contracts:");
    expect(copy.text).not.toMatch(/cancel|Kündigungsservice|save €/i);
    expect(copy.html).toContain("Haftpflicht");
  });
});
