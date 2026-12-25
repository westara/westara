import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { aiCreditOwnKeyLines } from "./ai-credit-cost-shared";

/**
 * Legal 1b names xAI in one Help sentence.
 * L-160 names the pre-registered MCP client "Grok Bot".
 * Callers lowercase first. Bare "grok" and "xai" still fail.
 */
function helpVisibleWithoutOwnKey(text: string): string {
  let next = text;
  for (const line of aiCreditOwnKeyLines()) {
    next = next.replaceAll(line.toLowerCase(), "");
  }
  return next.replaceAll("grok bot", "");
}

import {
  adaptHelpLinkForSurface,
  buildHelpFaqSections,
  buildHelpResources,
  collectRelatedHelpItemIds,
  dedupeHelpLinks,
  estimateHelpReading,
  findHelpItemById,
  HELP_OWN_CHAT_ITEM_ID,
  HELP_PRODUCT_GRAMMAR_ITEM_ID,
  HELP_SECTION_ORDER,
  helpArticleCopyMarkdown,
  helpGuideExcerpt,
  helpGuideToMarkdown,
  helpItemIdFromHref,
  helpLibraryToMarkdown,
  helpTopicToMarkdown,
  matchesHelpAudience,
  matchesHelpCatalog,
  matchesHelpFaq,
  matchesHelpProductMode,
  PRODUCT_PLANS_USAGE_HREF,
  parseHelpAnswerBlocks,
  resolvePublicHelpHref,
  scoreHelpFaqMatch,
  splitHelpInlineBold,
} from "./help-content-shared";

describe("help-content-shared", () => {
  it("keeps household modules and self-hosting in canonical section order", () => {
    expect([...HELP_SECTION_ORDER]).toEqual([
      "start",
      "privacy",
      "household",
      "contracts",
      "ais",
      "portfolio",
      "accounts",
      "illiquid",
      "calculators",
      "import",
      "prices",
      "ai",
      "mcp",
      "radar",
      "currency",
      "bitcoin",
      "selfhost",
      "advanced",
    ]);
  });

  it("matches audience by surface", () => {
    expect(matchesHelpAudience(undefined, "marketing")).toBe(true);
    expect(matchesHelpAudience("both", "product")).toBe(true);
    expect(matchesHelpAudience("prospect", "marketing")).toBe(true);
    expect(matchesHelpAudience("prospect", "product")).toBe(false);
    expect(matchesHelpAudience("captain", "product")).toBe(true);
    expect(matchesHelpAudience("captain", "marketing")).toBe(false);
  });

  it("filters FAQ and resources by surface", () => {
    const payload = {
      sections: [
        {
          id: "start",
          title: "Übersicht",
          description: "d",
          items: [
            {
              id: "shared",
              question: "Shared?",
              answer: "Yes",
            },
            {
              id: "prospect-only",
              question: "Prospect?",
              answer: "Welcome",
              audience: "prospect" as const,
            },
            {
              id: "captain-only",
              question: "Captain?",
              answer: "Outbox",
              audience: "captain" as const,
            },
          ],
        },
      ],
      resources: [
        {
          label: "Plans",
          href: "/plans",
          description: "p",
          audience: "prospect" as const,
        },
        {
          label: "Import",
          href: "/import",
          description: "i",
        },
      ],
    };
    const marketing = buildHelpFaqSections(payload, { surface: "marketing" });
    expect(marketing[0]?.items.map((i) => i.id)).toEqual([
      "shared",
      "prospect-only",
    ]);
    expect(
      buildHelpResources(payload, { surface: "marketing" }).map((r) => r.href),
    ).toEqual(["/plans", "/import"]);

    const product = buildHelpFaqSections(payload, { surface: "product" });
    expect(product[0]?.items.map((i) => i.id)).toEqual([
      "shared",
      "captain-only",
    ]);
    expect(
      buildHelpResources(payload, { surface: "product" }).map((r) => r.href),
    ).toEqual(["/import"]);
  });

  it("rewrites conversion links for product surface", () => {
    expect(
      adaptHelpLinkForSurface(
        { label: "Welcome", href: "/welcome" },
        "product",
      ),
    ).toMatchObject({
      label: "Welcome",
      href: "/bridge",
      external: false,
    });
    expect(
      adaptHelpLinkForSurface({ label: "Sign up", href: "/sign-up" }, "product")
        ?.href,
    ).toBe(PRODUCT_PLANS_USAGE_HREF);
    expect(
      adaptHelpLinkForSurface({ label: "Plans", href: "/plans" }, "product")
        ?.href,
    ).toBe(PRODUCT_PLANS_USAGE_HREF);
    expect(
      adaptHelpLinkForSurface({ label: "Sign in", href: "/login" }, "product"),
    ).toBeNull();
    expect(
      adaptHelpLinkForSurface(
        { label: "Plans", href: "/plans", audience: "prospect" },
        "product",
      ),
    ).toBeNull();
  });

  it("filters answer chips by link audience and dedupes product rewrites", () => {
    const payload = {
      sections: [
        {
          id: "start",
          title: "Übersicht",
          description: "d",
          items: [
            {
              id: "pricing",
              question: "Plans?",
              answer: "Free and paid.",
              links: [
                {
                  label: "Compare",
                  href: "/plans",
                  audience: "prospect" as const,
                },
                {
                  label: "Usage",
                  href: PRODUCT_PLANS_USAGE_HREF,
                  audience: "captain" as const,
                },
                { label: "Legacy sign-up", href: "/sign-up" },
              ],
            },
          ],
        },
      ],
      resources: [],
    };

    const marketingLinks = buildHelpFaqSections(payload, {
      surface: "marketing",
    })[0]?.items[0]?.links?.map((l) => l.href);
    expect(marketingLinks).toEqual(["/plans", "/sign-up"]);

    const productLinks = buildHelpFaqSections(payload, {
      surface: "product",
    })[0]?.items[0]?.links?.map((l) => l.href);
    // captain chip + legacy /sign-up rewritten to same usage href → one entry
    expect(productLinks).toEqual([PRODUCT_PLANS_USAGE_HREF]);
  });

  it("dedupes help links by href", () => {
    expect(
      dedupeHelpLinks([
        { label: "A", href: "/a" },
        { label: "A2", href: "/a" },
        { label: "B", href: "/b" },
      ]).map((l) => l.href),
    ).toEqual(["/a", "/b"]);
  });

  it("splits inline **bold** segments", () => {
    expect(splitHelpInlineBold("Use **Cloud (SaaS)** or home.")).toEqual([
      { type: "text", value: "Use " },
      { type: "bold", value: "Cloud (SaaS)" },
      { type: "text", value: " or home." },
    ]);
    expect(parseHelpAnswerBlocks("")).toEqual([]);
    expect(
      parseHelpAnswerBlocks(
        "Lead sentence.\n\n• First item\n• **Bold** item\n\nClose.",
      ),
    ).toEqual([
      { type: "paragraph", text: "Lead sentence." },
      { type: "ul", items: ["First item", "**Bold** item"] },
      { type: "paragraph", text: "Close." },
    ]);
    expect(
      parseHelpAnswerBlocks(
        "Lead sentence.\n\n**How to do it**\n\n1) One step\n2) Two step",
      ),
    ).toEqual([
      { type: "paragraph", text: "Lead sentence." },
      { type: "heading", text: "How to do it" },
      { type: "ol", items: ["One step", "Two step"] },
    ]);
    expect(parseHelpAnswerBlocks("Do this:\n1) One step\n2) Two step")).toEqual(
      [
        { type: "paragraph", text: "Do this:" },
        { type: "ol", items: ["One step", "Two step"] },
      ],
    );

    expect(estimateHelpReading("Short answer only.")).toEqual({
      kind: "quick",
    });
    // ~120 words → 2 min at 100 wpm ceil (not stuck at 1 via round/180)
    const mid = Array.from({ length: 120 }, (_, i) => `w${i}`).join(" ");
    expect(estimateHelpReading(mid)).toEqual({ kind: "minutes", minutes: 2 });
    const long = Array.from({ length: 320 }, (_, i) => `w${i}`).join(" ");
    expect(estimateHelpReading(long)).toEqual({ kind: "minutes", minutes: 4 });
    expect(
      helpGuideExcerpt(
        "On Solo and Family (cloud), you can connect household payment accounts. You approve a **read** at your bank.\n\n**Three steps on Accounts**",
      ),
    ).toMatch(/^On Solo and Family/);
    expect(helpGuideExcerpt("Short.").length).toBeLessThan(20);

    expect(splitHelpInlineBold("plain")).toEqual([
      { type: "text", value: "plain" },
    ]);
  });

  it("matches product mode and lab catalog", () => {
    expect(matchesHelpProductMode(undefined, "saas")).toBe(true);
    expect(matchesHelpProductMode("both", "saas")).toBe(true);
    expect(matchesHelpProductMode("saas", "saas")).toBe(true);
    expect(matchesHelpProductMode("sovereign", "saas")).toBe(false);
    expect(matchesHelpProductMode("sovereign", "sovereign")).toBe(true);
    expect(matchesHelpProductMode("sovereign", "all")).toBe(true);

    expect(matchesHelpCatalog(undefined, false)).toBe(true);
    expect(matchesHelpCatalog("core", false)).toBe(true);
    expect(matchesHelpCatalog("lab", false)).toBe(false);
    expect(matchesHelpCatalog("lab", true)).toBe(true);
  });

  it("filters by productMode and excludes lab by default", () => {
    const payload = {
      sections: [
        {
          id: "start",
          title: "Start",
          description: "d",
          items: [
            { id: "shared", question: "Shared?", answer: "Yes" },
            {
              id: "self-host",
              question: "Self-host?",
              answer: "Start9",
              productMode: "sovereign" as const,
            },
            {
              id: "easter",
              question: "Easter?",
              answer: "Egg",
              catalog: "lab" as const,
            },
          ],
        },
      ],
      resources: [
        {
          label: "Core",
          href: "/help?item=shared",
          description: "c",
        },
        {
          label: "Lab",
          href: "/help?item=easter",
          description: "l",
          catalog: "lab" as const,
        },
      ],
    };

    const saas = buildHelpFaqSections(payload, {
      surface: "product",
      productMode: "saas",
    });
    expect(saas[0]?.items.map((i) => i.id)).toEqual(["shared"]);

    const sovereign = buildHelpFaqSections(payload, {
      surface: "product",
      productMode: "sovereign",
    });
    expect(sovereign[0]?.items.map((i) => i.id)).toEqual([
      "shared",
      "self-host",
    ]);

    const withLab = buildHelpFaqSections(payload, {
      surface: "product",
      productMode: "saas",
      includeLab: true,
    });
    expect(withLab[0]?.items.map((i) => i.id)).toEqual(["shared", "easter"]);

    expect(
      buildHelpResources(payload, {
        surface: "product",
        productMode: "saas",
      }).map((r) => r.label),
    ).toEqual(["Core"]);
  });

  it("filters by reading depth", () => {
    const payload = {
      sections: [
        {
          id: "start",
          title: "Übersicht",
          description: "d",
          items: [
            {
              id: "easy",
              question: "Easy?",
              answer: "Yes",
              depth: "everyday" as const,
            },
            {
              id: "hard",
              question: "Hard?",
              answer: "FIFO",
              depth: "advanced" as const,
            },
          ],
        },
      ],
      resources: [
        {
          label: "Privacy",
          href: "/help?item=security-encryption",
          description: "p",
          depth: "everyday" as const,
        },
        {
          label: "BIP",
          href: "/help?item=bip",
          description: "b",
          depth: "advanced" as const,
        },
      ],
    };
    expect(
      buildHelpFaqSections(payload, { depth: "everyday" })[0]?.items.map(
        (i) => i.id,
      ),
    ).toEqual(["easy"]);
    expect(
      buildHelpFaqSections(payload, { depth: "advanced" })[0]?.items.map(
        (i) => i.id,
      ),
    ).toEqual(["hard"]);
    expect(
      buildHelpResources(payload, { depth: "everyday" }).map((r) => r.href),
    ).toEqual(["/help?item=security-encryption"]);
  });

  it("matches FAQ queries", () => {
    expect(
      matchesHelpFaq(
        "grok-privacy",
        "What does Grok receive?",
        "scoped",
        "ai",
        "grok",
      ),
    ).toBe(true);
    expect(matchesHelpFaq("x", "No", "match", undefined, "zzzz")).toBe(false);
  });

  it("matches multi-word queries by every token (AND)", () => {
    expect(
      matchesHelpFaq(
        "security-encryption",
        "Is my data encrypted? Who can see it?",
        "Your data stays private.",
        "encrypted privacy who can see data security",
        "encrypted who can see",
      ),
    ).toBe(true);
    expect(
      matchesHelpFaq(
        "security-theme",
        "Theme",
        "dark light",
        "theme",
        "encrypted who can see",
      ),
    ).toBe(false);
  });

  it("reads a Help item id from a deep link", () => {
    expect(helpItemIdFromHref("/help?item=ais-fetch")).toBe("ais-fetch");
    expect(helpItemIdFromHref("/accounts")).toBeNull();
  });

  it("ranks the German savings guide first for sparen", () => {
    const helpDe = JSON.parse(
      readFileSync(new URL("../content/help-de.json", import.meta.url), "utf8"),
    ) as {
      sections: Array<{
        title: string;
        items: Array<{
          id: string;
          question: string;
          answer: string;
          keywords?: string;
        }>;
      }>;
    };
    const rows = helpDe.sections.flatMap((section) =>
      section.items.map((item) => ({
        ...item,
        topic: section.title,
      })),
    );
    const ranked = rows
      .filter((item) =>
        matchesHelpFaq(
          item.id,
          item.question,
          item.answer,
          `${item.keywords ?? ""} ${item.topic}`,
          "sparen",
        ),
      )
      .sort(
        (left, right) =>
          scoreHelpFaqMatch(
            right.id,
            right.question,
            right.answer,
            `${right.keywords ?? ""} ${right.topic}`,
            "sparen",
          ) -
          scoreHelpFaqMatch(
            left.id,
            left.question,
            left.answer,
            `${left.keywords ?? ""} ${left.topic}`,
            "sparen",
          ),
      );
    expect(ranked[0]?.id).toBe("household-savings-goals");
    expect(ranked[0]?.question).toMatch(/Sparziel/);
    expect(
      ranked.slice(0, 3).some((item) => /bausparen/i.test(item.keywords ?? "")),
    ).toBe(false);
  });

  it("ranks title hits above body-only FAQ matches", () => {
    const query = "fetch";
    const title = scoreHelpFaqMatch(
      "ais-fetch",
      "How do I fetch bank bookings?",
      "After you assign",
      "holen",
      query,
    );
    const body = scoreHelpFaqMatch(
      "household-open-banking",
      "How does bank sync work?",
      "Later fetches add new days only.",
      "open banking",
      query,
    );
    expect(title).toBeGreaterThan(body);
  });

  it("prefers linked Help items over later topic neighbors", () => {
    expect(
      collectRelatedHelpItemIds({
        currentId: "ais-assign",
        links: [
          { href: "/help?item=ais-skip" },
          { href: "/accounts" },
          { href: "/help?item=ais-holders" },
        ],
        sectionItemIds: ["security-open-banking", "ais-assign", "ais-skip"],
        knownIds: new Set([
          "ais-skip",
          "ais-holders",
          "security-open-banking",
          "ais-assign",
        ]),
      }),
    ).toEqual(["ais-skip", "ais-holders", "security-open-banking"]);
  });

  it("resolves marketing vs product hrefs", () => {
    const origins = {
      productOrigin: "https://app.example.com",
      marketingOrigin: "https://www.example.com",
    };
    expect(resolvePublicHelpHref("/welcome", origins)).toBe(
      "https://www.example.com/",
    );
    expect(resolvePublicHelpHref("/plans", origins)).toBe(
      "https://www.example.com/plans",
    );
    expect(resolvePublicHelpHref("/help?q=grok", origins)).toBe(
      "https://www.example.com/help?q=grok",
    );
    expect(resolvePublicHelpHref("/bridge", origins)).toBe(
      "https://app.example.com/bridge",
    );
    expect(resolvePublicHelpHref("/privacy", origins)).toBe(
      "https://www.example.com/privacy",
    );
    expect(resolvePublicHelpHref("/terms", origins)).toBe(
      "https://www.example.com/terms",
    );
    expect(resolvePublicHelpHref("/helpers", origins)).toBe(
      "https://app.example.com/helpers",
    );
    expect(resolvePublicHelpHref("mailto:a@b.c", origins)).toBe("mailto:a@b.c");
  });

  it("serializes a guide as Markdown without keywords", () => {
    const markdown = helpGuideToMarkdown({
      item: {
        id: "household-budget",
        question: "How does the household budget work?",
        answer:
          "Westara keeps plan and actuals in two places.\n\n• **Budget** — year plan\n• **Actuals** — what happened\n\nTap a cell to edit.",
        links: [
          { label: "Budget", href: "/budget" },
          { label: "Actuals", href: "/budget/spend" },
        ],
      },
      collectionTitle: "Budget & spending",
    });
    expect(markdown).toContain("# How does the household budget work?");
    expect(markdown).toContain("Collection: Budget & spending");
    expect(markdown).toContain("Source: /help?item=household-budget");
    expect(markdown).toContain("- **Budget** — year plan");
    expect(markdown).toContain("- [Budget](/budget)");
    expect(markdown).not.toContain("keywords");
    expect(markdown).not.toContain("everyday");
  });

  it("prepends grammar to a single-guide copy unless the guide is grammar", () => {
    const grammar = {
      id: HELP_PRODUCT_GRAMMAR_ITEM_ID,
      question: "What names and rules should an assistant follow?",
      answer: "Plan means a budget line.",
    };
    const withGrammar = helpArticleCopyMarkdown({
      item: {
        id: "household-budget",
        question: "How does the household budget work?",
        answer: "Budget is the year plan table.",
      },
      collectionTitle: "Budget & spending",
      grammar,
      preamble: "Use only this manual.",
      relatedHeading: "Verwandte Anleitungen",
    });
    expect(withGrammar.startsWith("Use only this manual.")).toBe(true);
    expect(withGrammar).toContain(
      "# What names and rules should an assistant follow?",
    );
    expect(withGrammar).toContain("# How does the household budget work?");
    const justGrammar = helpArticleCopyMarkdown({
      item: grammar,
      grammar,
      preamble: "Use only this manual.",
    });
    expect(
      justGrammar.split("What names and rules should an assistant follow?")
        .length,
    ).toBe(2);
  });

  it("prepends product grammar when copying another topic", () => {
    const grammar = {
      id: HELP_PRODUCT_GRAMMAR_ITEM_ID,
      question: "What names and rules should an assistant follow?",
      answer: "Plan means a budget line. Tarif means Solo or Family.",
    };
    const markdown = helpTopicToMarkdown({
      section: {
        id: "household",
        title: "Budget & spending",
        description: "Year plan and actuals.",
        items: [
          {
            id: "household-budget",
            question: "How does the household budget work?",
            answer: "Budget is the year plan table.",
          },
        ],
      },
      grammar,
      preamble: "Use only this manual.",
    });
    expect(markdown.startsWith("Use only this manual.")).toBe(true);
    expect(markdown).toContain("# Budget & spending");
    expect(markdown).toContain(
      "## What names and rules should an assistant follow?",
    );
    expect(markdown).toContain("## How does the household budget work?");
    expect(markdown.indexOf(HELP_PRODUCT_GRAMMAR_ITEM_ID)).toBeLessThan(
      markdown.indexOf("household-budget"),
    );
  });

  it("writes grammar once at the top of a full library dump", () => {
    const grammar = {
      id: HELP_PRODUCT_GRAMMAR_ITEM_ID,
      question: "What names and rules should an assistant follow?",
      answer: "Ask Westara never writes books without Confirm.",
    };
    const markdown = helpLibraryToMarkdown({
      sections: [
        {
          id: "start",
          title: "Getting started",
          description: "First steps.",
          items: [
            {
              id: "start-what",
              question: "What is Westara?",
              answer: "Household budget and investments.",
            },
            grammar,
            {
              id: HELP_OWN_CHAT_ITEM_ID,
              question: "How do I use Help with my own AI chat?",
              answer: "Copy as Markdown, then paste.",
            },
          ],
        },
        {
          id: "ai",
          title: "AI help",
          description: "Ask Westara.",
          items: [
            {
              id: "ai-use",
              question: "How do I open the assistant?",
              answer: "Sparkle or ⌘K.",
            },
          ],
        },
      ],
      grammar,
    });
    expect(markdown).toContain(
      "# What names and rules should an assistant follow?",
    );
    expect(
      markdown.split("What names and rules should an assistant follow?").length,
    ).toBe(2);
    const found = findHelpItemById(
      [{ id: "start", title: "s", description: "", items: [grammar] }],
      HELP_PRODUCT_GRAMMAR_ITEM_ID,
    );
    expect(found?.item.id).toBe(HELP_PRODUCT_GRAMMAR_ITEM_ID);
  });
});

describe("help privacy honesty (EN/DE)", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "content");

  function itemAnswer(
    locale:
      | "en"
      | "de"
      | "da"
      | "el"
      | "es"
      | "fr"
      | "it"
      | "nl"
      | "pl"
      | "pt"
      | "ru",
    id: string,
  ): string {
    const payload = JSON.parse(
      readFileSync(join(root, `help-${locale}.json`), "utf8"),
    ) as {
      sections: Array<{ items: Array<{ id: string; answer: string }> }>;
    };
    const item = payload.sections
      .flatMap((section) => section.items)
      .find((entry) => entry.id === id);
    return (item?.answer ?? "").toLowerCase();
  }

  it("keeps the AISP provider-neutral, raw bookings, and file import without AISP", () => {
    for (const locale of ["en", "de"] as const) {
      const openBanking = itemAnswer(locale, "security-open-banking");
      const fileOrLive = itemAnswer(locale, "ais-file-or-live");
      const blob = `${openBanking}\n${fileOrLive}`;
      // Neutral wording (claims fix 18.10): no provider names in Help.
      expect(blob).not.toMatch(/finapi|banksapi/);
      expect(blob).toMatch(/raw bank lines|raw bookings|rohbuchungen/);
      expect(blob).toMatch(/no aisp|kein aisp|keinen aisp|without an aisp/);
      expect(blob).toMatch(/westara-blind|westara-blinder|westara-blinden/);
      expect(blob).not.toMatch(/zero-knowledge/);
      expect(blob).not.toMatch(/cloud act immune/);
      expect(blob).not.toMatch(/never store a full iban/);
    }
  });

  it("keeps every Help locale vendor-neutral (KI/AI only), finAPI-only, and on monthly KI credits", () => {
    const locales = [
      "da",
      "de",
      "el",
      "en",
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "ru",
    ] as const;
    for (const locale of locales) {
      const raw = readFileSync(join(root, `help-${locale}.json`), "utf8");
      const payload = JSON.parse(raw) as {
        sections: Array<{
          title: string;
          items: Array<{
            id: string;
            question: string;
            answer: string;
            keywords?: string;
            links?: Array<{ label: string; href: string }>;
          }>;
        }>;
      };
      const rawVisible = payload.sections
        .flatMap((section) => [
          section.title,
          ...section.items.flatMap((item) => [
            item.question,
            item.answer,
            item.keywords ?? "",
            ...(item.links ?? []).map((link) => link.label),
          ]),
        ])
        .join("\n")
        .toLowerCase();
      const visible = helpVisibleWithoutOwnKey(rawVisible);
      expect(visible, locale).not.toMatch(
        /\bgrok\b|\bxai\b|x\.ai|chatgpt|claude|\bgpt\b|openai|anthropic|gemini/,
      );
      expect(visible, locale).not.toMatch(/banksapi/);
      expect(visible, locale).not.toMatch(/fair use/);
      const ids = payload.sections.flatMap((section) =>
        section.items.map((item) => item.id),
      );
      expect(ids, locale).toContain("security-two-factor");
      // 2FA is on every tarif since 2026-10-01: the lead lists the tarifs and
      // never says it is unavailable; pricing names it as optional on every plan.
      const items = payload.sections.flatMap((section) => section.items);
      const twoFactorLead =
        items
          .find((item) => item.id === "security-two-factor")
          ?.answer.split("\n\n")[0] ?? "";
      expect(twoFactorLead, locale).toMatch(/Solo/);
      // The lead also lists the self-hosted install, worded as "your own server".
      expect(twoFactorLead, locale).toMatch(
        /your own server|deinem eigenen Server|din egen server|δικό σας διακομιστή|su propio servidor|votre propre serveur|suo server|uw eigen server|własnym serwerze|seu próprio servidor|собственном сервере/,
      );
      expect(twoFactorLead, locale).not.toMatch(/Sovereign/);
      expect(twoFactorLead, locale).not.toMatch(
        /not available|nicht verfügbar|ikke tilgængelig|δεν είναι διαθέσιμ|no está disponible|n’est pas disponible|non è disponibile|niet beschikbaar|nie jest dostępne|não está disponível|недоступн/i,
      );
      const pricing =
        items.find((item) => item.id === "pricing-plans")?.answer ?? "";
      expect(pricing, locale).toMatch(
        /two-factor|zwei-faktor|totrins|δύο παραγόντων|dos pasos|deux facteurs|due fattori|tweestaps|dwuskładnik|dois fatores|двухфактор/i,
      );
      expect(ids, locale).toContain("start-app-focus");
      expect(ids, locale).toContain("household-savings-goals");
      const goals = items.find((item) => item.id === "household-savings-goals");
      expect(goals?.answer ?? "", locale).toMatch(/\b20\b/);
      expect(goals?.answer ?? "", locale).toMatch(/100/);
      expect(
        goals?.links?.some((link) => link.href === "/budget/goals"),
        locale,
      ).toBe(true);
      expect(
        `${goals?.answer ?? ""}\n${goals?.keywords ?? ""}`,
        locale,
      ).not.toMatch(
        /coming soon|demnächst|bientôt|próximamente|undervejs|σύντομα|in arrivo|voorbereiding|przygotowaniu|em preparação|скоро|geplant|planned/i,
      );
      expect(goals?.keywords ?? "", locale).not.toMatch(/bausparen/i);
      const aiLimits = payload.sections
        .flatMap((section) => section.items)
        .find((item) => item.id === "ai-limits");
      expect(aiLimits?.answer ?? "", locale).toMatch(/200/);
      expect(aiLimits?.answer ?? "", locale).toMatch(/300/);
      expect(aiLimits?.answer ?? "", locale).not.toMatch(/\b80\b/);
    }
  });

  it("keeps every Help locale free of banned vendor, bank, broker and wallet names", () => {
    // Source of truth: Product's check_help BANNED list, plus IBKR, Stripe and Resend.
    // Bitcoin, Lightning and BTCPay stay allowed on purpose.
    const banned: RegExp[] = [
      /grok/,
      /\bxai\b/,
      /x\.ai/,
      /fair[ -]use/,
      /unbegrenzt/,
      /unlimited/,
      /безлимит/,
      /без лимита/,
      /неограниченн/,
      /2\.000/,
      /2,000/,
      /80 nachrichten/,
      /80 messages/,
      /80 сообщений/,
      /\bneon\b/,
      /vercel/,
      /ibkr/,
      /banksapi/,
      /interactive brokers/,
      /volksbank/,
      /\bn26\b/,
      /revolut/,
      /commerzbank/,
      /sparkasse/,
      /\bwise\b/,
      /comdirect/,
      /trade republic/,
      /consors/,
      /degiro/,
      /wealthapi/,
      /scalable/,
      /flatex/,
      /\bdkb\b/,
      /\bing\b/,
      /coingecko/,
      // Canon v1.4 names Start9 only as "package in progress"; any other
      // Start9 mention (one-click, Marketplace, "on Start9") stays banned.
      /start9(?![^.\n]*?(?:in progress|in arbeit|under udvikling|σε εξέλιξη|en desarrollo|en préparation|in lavorazione|in de maak|w przygotowaniu|em preparação|в разработке))/,
      /seedsigner/,
      /sparrow/,
      /\bbull\b/,
      /openai/,
      /anthropic/,
      /claude/,
      /gemini/,
      /deepseek/,
      /mistral/,
      /\[offen/,
      /34 tage/,
      /34 days/,
      /34 дн/,
      /\b(25|150) (symbole|symbols|positionen|positions|позиц|символ)/,
      /\d+[- ]day (free )?trial/,
      /\d+ tage (kostenlos|testen|gratis)/,
      /пробн\w* период\w* (на|в) \d+/,
      /\d+ дн\w* бесплатно/,
      /stripe/,
      /\bresend\b/,
    ];
    const locales = [
      "da",
      "de",
      "el",
      "en",
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "ru",
    ] as const;
    for (const locale of locales) {
      const payload = JSON.parse(
        readFileSync(join(root, `help-${locale}.json`), "utf8"),
      ) as {
        sections: Array<{
          title: string;
          description?: string;
          items: Array<{
            question: string;
            answer: string;
            keywords?: string;
            links?: Array<{ label: string }>;
          }>;
        }>;
        resources: Array<{ label: string; description?: string }>;
      };
      const rawVisible = [
        ...payload.sections.flatMap((section) => [
          section.title,
          section.description ?? "",
          ...section.items.flatMap((item) => [
            item.question,
            item.answer,
            item.keywords ?? "",
            ...(item.links ?? []).map((link) => link.label),
          ]),
        ]),
        ...payload.resources.flatMap((resource) => [
          resource.label,
          resource.description ?? "",
        ]),
      ]
        .join("\n")
        .toLowerCase();
      const visible = helpVisibleWithoutOwnKey(rawVisible);
      for (const pattern of banned) {
        expect(visible, `${locale} ${pattern}`).not.toMatch(pattern);
      }
      expect(visible, locale).toMatch(/bitcoin/);
    }
  });

  it("does not mention paying plans with Bitcoin in any Help locale", () => {
    const locales = [
      "da",
      "de",
      "el",
      "en",
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "ru",
    ] as const;
    for (const locale of locales) {
      const payload = JSON.parse(
        readFileSync(join(root, `help-${locale}.json`), "utf8"),
      ) as {
        sections: Array<{
          items: Array<{
            id: string;
            question: string;
            answer: string;
            keywords?: string;
            links?: Array<{ label: string; href: string }>;
          }>;
        }>;
        resources: Array<{ label: string; href: string; description?: string }>;
      };
      const items = payload.sections.flatMap((section) => section.items);
      expect(
        items.map((item) => item.id),
        locale,
      ).not.toContain("pricing-bitcoin-pay");
      for (const id of ["pricing-plans", "pricing-plan-changes"] as const) {
        const item = items.find((entry) => entry.id === id);
        expect(item, `${locale} ${id}`).toBeTruthy();
        const blob = [
          item?.question ?? "",
          item?.answer ?? "",
          item?.keywords ?? "",
          ...(item?.links ?? []).map((link) => `${link.label} ${link.href}`),
        ].join("\n");
        expect(blob, `${locale} ${id}`).not.toMatch(/bitcoin|lightning/i);
      }
      const hrefs = [
        ...items.flatMap((item) => (item.links ?? []).map((link) => link.href)),
        ...payload.resources.map((resource) => resource.href),
      ];
      expect(hrefs, locale).not.toContain("/help?item=pricing-bitcoin-pay");
      for (const item of items) {
        if (!item.id.startsWith("pricing-")) continue;
        expect(item.keywords ?? "", `${locale} ${item.id}`).not.toMatch(
          /btcpay/i,
        );
      }
      const plans = itemAnswer(locale, "pricing-plans");
      expect(plans, locale).toMatch(/solo/);
      expect(plans, locale).not.toMatch(/bitcoin|lightning/);
    }
  });

  it("keeps every Help locale off Germany-as-vault and keeps eToro vendor-neutral", () => {
    const locales = [
      "da",
      "el",
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "ru",
    ] as const;
    for (const locale of locales) {
      const encryption = itemAnswer(locale, "security-encryption");
      const etoro = itemAnswer(locale, "etoro-connect");
      const openBanking = itemAnswer(locale, "security-open-banking");
      expect(encryption, locale).not.toMatch(
        /hostet i tyskland|hébergées en allemagne|alojados en alemania|ospitati in germania|gehost in duitsland|hosting w niemczech|alojados na alemanha|φιλοξενούμενα στη γερμανία|в германии \//,
      );
      expect(etoro, locale).not.toMatch(/wealthapi/);
      expect(openBanking, locale).not.toMatch(/finapi|banksapi/);
      expect(openBanking, locale).toMatch(/aisp/);
    }
  });

  it("keeps eToro a broker rail, not AIS, and stores read keys only", () => {
    const en = itemAnswer("en", "etoro-connect");
    const de = itemAnswer("de", "etoro-connect");
    for (const blob of [en, de]) {
      expect(blob).toMatch(
        /not (open banking|psd2)|kein open banking|kein psd2|nicht.*ais/,
      );
      expect(blob).toMatch(/read keys\.|read-schlüssel\./);
      expect(blob).toMatch(/never go to ai|nie an die ki/);
      expect(blob).not.toMatch(/encrypt|verschlüssel/);
      expect(blob).toMatch(/write|schreiben|orders/);
      expect(blob).not.toMatch(/wealthapi/);
    }
  });
});
