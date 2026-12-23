import { describe, expect, it } from "vitest";

import { lintMarketingCopy } from "@/lib/ops/marketing-copy-lint-shared";

describe("marketing-copy-lint-shared", () => {
  it("returns empty for blank input and pass for clean canonical copy", () => {
    expect(lintMarketingCopy("   ", { surface: "social_post" })).toEqual({
      status: "empty",
      blockCount: 0,
      warnCount: 0,
      findings: [],
    });

    const clean = lintMarketingCopy(
      "Westara Software — one morning number for cash, depot, and Bitcoin without Excel. Self-host with Docker today. Encrypted · EU. https://www.westara.io/?utm_source=x&utm_medium=social&utm_campaign=morning",
      { surface: "social_post" },
    );
    expect(clean.status).toBe("pass");
    expect(clean.findings).toEqual([]);
  });

  it("blocks advice, bank, VAT, Family trial, privacy, self-host, AI, Kakeibo, and PII red lines", () => {
    const cases: [string, string][] = [
      ["Buy shares today for guaranteed returns.", "advice"],
      ["Wir sind eine Bank mit Einlagensicherung.", "bank-claim"],
      ["Solo €12.99 inkl. MwSt", "vat"],
      ["Start your 34-day Family trial now.", "family-trial"],
      [
        "Your data never leaves Germany with zero-knowledge sync.",
        "privacy-overclaim",
      ],
      ["Install via one-click Start9 Marketplace.", "self-host-overclaim"],
      ["Powered by Grok with unlimited Family AI.", "ai-overclaim"],
      ["Digital Kakeibo cuts spending 30%.", "kakeibo-overclaim"],
      ["Contact anna@example.com or DE89370400440532013000.", "pii-leak"],
    ];

    for (const [text, expectedRule] of cases) {
      const res = lintMarketingCopy(text, { surface: "social_post" });
      expect(res.status, text).toBe("block");
      expect(
        res.findings.some((f) => f.ruleId === expectedRule),
        `${text} -> ${expectedRule}`,
      ).toBe(true);
    }
  });

  it("enforces live bank sync and BTC pay gates dynamically", () => {
    const gatedBank = lintMarketingCopy(
      "Connect your bank today via finAPI (3,500+ banks).",
      { surface: "social_post", liveBankSyncPublic: false },
    );
    expect(gatedBank.status).toBe("block");
    expect(gatedBank.findings.some((f) => f.ruleId === "bank-sync-gated")).toBe(
      true,
    );

    const unlockedBank = lintMarketingCopy(
      "Connect your bank today via finAPI (3,500+ banks).",
      { surface: "social_post", liveBankSyncPublic: true },
    );
    expect(
      unlockedBank.findings.some((f) => f.ruleId === "bank-sync-gated"),
    ).toBe(false);

    const gatedBtc = lintMarketingCopy("You can now pay with Bitcoin.", {
      surface: "social_post",
      btcPayPublic: false,
    });
    expect(gatedBtc.status).toBe("block");
    expect(
      lintMarketingCopy("You can now pay with Bitcoin.", {
        surface: "social_post",
        btcPayPublic: true,
      }).status,
    ).toBe("pass");
  });

  it("warns on bare Westara titles, missing UTMs, lonely hashtags, hype voice, and Notizen amounts", () => {
    const bareTitle = lintMarketingCopy("Westara — Morning Overview", {
      surface: "public_title",
    });
    expect(bareTitle.status).toBe("warn");
    expect(bareTitle.findings.map((f) => f.ruleId)).toContain(
      "bare-name-title",
    );

    const okTitle = lintMarketingCopy("Westara Software — Morning Overview", {
      surface: "public_title",
    });
    expect(okTitle.status).toBe("pass");

    const socialWarns = lintMarketingCopy(
      "gm bulls 🚀 check https://www.westara.io #westara",
      { surface: "social_post" },
    );
    expect(socialWarns.status).toBe("warn");
    expect(socialWarns.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(["lonely-hashtag", "hype-voice", "missing-utm"]),
    );

    const notesAmount = lintMarketingCopy(
      "Your monthly budget of 2.500 € is ready.",
      { surface: "notes_email" },
    );
    expect(notesAmount.status).toBe("warn");
    expect(notesAmount.findings.map((f) => f.ruleId)).toContain("notes-amount");
  });
});
