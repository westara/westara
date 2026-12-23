import { DEFAULT_MARKETING_LEGAL_OPERATOR } from "@captain/marketing-shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mode, getResolvedLegalOperator } = vi.hoisted(() => ({
  mode: { sovereign: false },
  getResolvedLegalOperator: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => mode.sovereign,
}));
vi.mock("@/lib/ops/legal-operator-store", () => ({ getResolvedLegalOperator }));
vi.mock("@/lib/ops/legal-posture", () => ({
  resolveLegalMarketingOrigin: () => "https://www.westara.io",
}));

import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";

describe("resolveEmailLegalFooter", () => {
  beforeEach(() => {
    mode.sovereign = false;
    getResolvedLegalOperator.mockReset().mockResolvedValue({
      operator: DEFAULT_MARKETING_LEGAL_OPERATOR,
    });
  });

  it("names the operator and links the legal pages in the hosted app", async () => {
    const footer = await resolveEmailLegalFooter({ locale: "de" });
    for (const part of [footer.html, footer.text]) {
      expect(part).toContain("GbR");
      expect(part).toContain("/imprint");
      expect(part).toContain("/privacy");
    }
  });

  it("is empty on a self-hosted install, where someone else sends the mail", async () => {
    mode.sovereign = true;
    expect(await resolveEmailLegalFooter({ locale: "de" })).toEqual({
      html: "",
      text: "",
    });
    expect(getResolvedLegalOperator).not.toHaveBeenCalled();
  });
});
