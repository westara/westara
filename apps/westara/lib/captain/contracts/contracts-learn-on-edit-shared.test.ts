import { describe, expect, it } from "vitest";

import {
  buildContractLearnOnEditOffer,
  contractLearnOnEditSessionKey,
} from "@/lib/captain/contracts/contracts-learn-on-edit-shared";

describe("buildContractLearnOnEditOffer", () => {
  it("skips when nothing else matches", () => {
    expect(
      buildContractLearnOnEditOffer({
        payee: "Netflix",
        matchingUnlinkedCount: 0,
      }),
    ).toBeNull();
  });

  it("offers a cleaned payee when siblings exist", () => {
    const offer = buildContractLearnOnEditOffer({
      payee: "NETFLIX  EU  SEPA",
      matchingUnlinkedCount: 3,
    });
    expect(offer?.payeeContains.toLowerCase()).toContain("netflix");
    expect(offer?.matchingUnlinkedCount).toBe(3);
  });

  it("stable session keys ignore case", () => {
    expect(contractLearnOnEditSessionKey("Netflix")).toBe(
      contractLearnOnEditSessionKey("netflix"),
    );
  });
});
