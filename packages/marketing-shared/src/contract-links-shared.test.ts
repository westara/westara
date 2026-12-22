import { describe, expect, it } from "vitest";

import {
  CONTRACT_ACTION_LABEL_LOCALES,
  CONTRACT_ACTION_PATHS,
  CONTRACT_ACTION_PUBLIC_PATHS,
  contractActionHrefs,
  contractActionLinkLabels,
} from "./contract-links-shared";
import { MARKETING_LOCALES } from "./locale-shared";

describe("contract action links", () => {
  it("covers every marketing locale with non-empty labels", () => {
    expect([...CONTRACT_ACTION_LABEL_LOCALES].sort()).toEqual(
      [...MARKETING_LOCALES].sort(),
    );
    for (const locale of MARKETING_LOCALES) {
      const labels = contractActionLinkLabels(locale);
      expect(labels.cancel.trim().length).toBeGreaterThan(0);
      expect(labels.withdraw.trim().length).toBeGreaterThan(0);
    }
  });

  it("uses the statutory German wording", () => {
    expect(contractActionLinkLabels("de").cancel).toBe(
      "Verträge hier kündigen",
    );
    expect(contractActionLinkLabels("de-DE").withdraw).toBe(
      "Vertrag widerrufen",
    );
  });

  it("falls back to English", () => {
    expect(contractActionLinkLabels("xx").cancel).toBe("Cancel contracts here");
    expect(contractActionLinkLabels(null).cancel).toBe("Cancel contracts here");
  });

  it("builds product hrefs", () => {
    expect(contractActionHrefs("https://app.westara.io/")).toEqual({
      cancelHref: "https://app.westara.io/kuendigen",
      withdrawHref: "https://app.westara.io/widerrufen",
    });
    expect(contractActionHrefs("")).toEqual({
      cancelHref: "/kuendigen",
      withdrawHref: "/widerrufen",
    });
  });

  it("lists canonical and alias public paths", () => {
    expect(CONTRACT_ACTION_PUBLIC_PATHS).toContain(
      CONTRACT_ACTION_PATHS.cancel,
    );
    expect(CONTRACT_ACTION_PUBLIC_PATHS).toContain("/cancel");
    expect(CONTRACT_ACTION_PUBLIC_PATHS).toContain("/withdraw");
  });
});
