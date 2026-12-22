import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import {
  answerHelpGuideQuestion,
  buildHelpGuidePrompt,
  helpGuideVisibleAnswer,
  helpQueryLooksLikeQuestion,
  normalizeHelpGuideQuestion,
  pickHelpGuideSuggestionIds,
  selectHelpGuideArticles,
} from "@/lib/captain/help/help-guide-ask-shared";

const BANK = {
  id: "ais-troubleshoot",
  question: "The bank link did not finish — what now?",
  keywords: "renew expired bank access",
  answer: "Consent lasted about 90 days. Choose Renew access.",
};

const BUDGET = {
  id: "household-budget",
  question: "How do I plan a budget?",
  keywords: "budget plan category",
  answer: "Set a monthly amount for each category.",
};

const DE_BANK = {
  id: "ais-troubleshoot",
  question: "Die Bankverbindung wurde nicht fertig — was nun?",
  keywords: "erneuern bankverbindung abgelaufen",
  answer: "Die Zustimmung galt etwa 90 Tage. Zugang erneuern unter Konten.",
};

describe("selectHelpGuideArticles", () => {
  it("prefers the guide whose title and keywords share the question", () => {
    const selected = selectHelpGuideArticles(
      [BUDGET, BANK],
      "how do I renew bank access when it expired",
    );
    expect(selected.map((article) => article.id)).toEqual(["ais-troubleshoot"]);
  });

  it("matches a German compound against separate guide words", () => {
    const selected = selectHelpGuideArticles(
      [DE_BANK],
      "Wie erneuere ich den Bankzugriff?",
    );
    expect(selected).toHaveLength(1);
  });

  it("ignores a greeting and a body-only mention", () => {
    const mention = {
      id: "aside",
      question: "Something else",
      keywords: "notes",
      answer: "A bank is mentioned once in passing.",
    };
    expect(selectHelpGuideArticles([mention, BUDGET], "hello there")).toEqual(
      [],
    );
    expect(
      selectHelpGuideArticles([mention], "how do I renew bank access"),
    ).toEqual([]);
  });

  it("ranks the German savings guide first for sparen and a Sparziel question", () => {
    const helpDe = JSON.parse(
      readFileSync(
        join(
          dirname(fileURLToPath(import.meta.url)),
          "../../../../../packages/marketing-shared/content/help-de.json",
        ),
        "utf8",
      ),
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
    const articles = helpDe.sections.flatMap((section) =>
      section.items.map((item) => ({
        id: item.id,
        question: item.question,
        answer: item.answer,
        keywords: `${item.keywords ?? ""} ${section.title}`,
      })),
    );
    expect(selectHelpGuideArticles(articles, "sparen")[0]?.id).toBe(
      "household-savings-goals",
    );
    expect(
      selectHelpGuideArticles(articles, "Wie lege ich ein Sparziel an?")[0]?.id,
    ).toBe("household-savings-goals");
  });

  it("treats a question mark or a question word as an ask", () => {
    expect(helpQueryLooksLikeQuestion("Wie lege ich ein Sparziel an?")).toBe(
      true,
    );
    expect(helpQueryLooksLikeQuestion("how do I renew access")).toBe(true);
    expect(helpQueryLooksLikeQuestion("sparen")).toBe(false);
  });

  it("does not let one shared word pull in every guide", () => {
    const other = {
      id: "security-open-banking",
      question: "Is the bank connection read only?",
      keywords: "bank read",
      answer: "The connection reads transactions.",
    };
    const selected = selectHelpGuideArticles(
      [other, BANK],
      "renew expired bank access",
    );
    expect(selected.map((article) => article.id)).toEqual(["ais-troubleshoot"]);
  });
});

describe("help guide answer shaping", () => {
  it("redacts an IBAN before the prompt", () => {
    const question = normalizeHelpGuideQuestion(
      "renew access DE89370400440532013000 please",
    );
    expect(question).not.toContain("DE89");
    expect(question).toContain("[account]");
    const prompt = buildHelpGuidePrompt({
      question,
      articles: [BANK],
      locale: "en",
    });
    expect(prompt.prompt).not.toContain("DE89");
    expect(prompt.prompt).not.toContain("query_holdings");
    expect(prompt.system).toContain("no access to books");
  });

  it("keeps a tagged answer and drops everything else", () => {
    expect(
      helpGuideVisibleAnswer("ANSWER\nChoose **Renew access** on Accounts."),
    ).toContain("Renew access");
    expect(
      helpGuideVisibleAnswer("UNKNOWN\nI would invent a step here."),
    ).toBeNull();
    expect(
      helpGuideVisibleAnswer(
        "Sure, sell the position and use https://evil.example",
      ),
    ).toBeNull();
    expect(
      helpGuideVisibleAnswer(
        "ANSWER\nSee [Renew](https://evil.example/phish) today.",
      ),
    ).toBe("See Renew today.");
  });

  it("skips the model when nothing matches", async () => {
    const complete = vi.fn(async () => "ANSWER\nThis should not run at all.");
    const result = await answerHelpGuideQuestion({
      question: "zzzz-not-in-any-guide",
      articles: [BANK, BUDGET],
      locale: "en",
      complete,
    });
    expect(result).toEqual({ status: "no_match" });
    expect(complete).not.toHaveBeenCalled();
  });

  it("returns the guides without prose when the model is off", async () => {
    const result = await answerHelpGuideQuestion({
      question: "renew expired bank access",
      articles: [BANK, BUDGET],
      locale: "de",
      complete: async () => null,
    });
    expect(result.status).toBe("articles");
    if (result.status !== "articles") return;
    expect(result.sources[0]?.id).toBe("ais-troubleshoot");
  });

  it("hides an untagged model reply and keeps the guides", async () => {
    const result = await answerHelpGuideQuestion({
      question: "renew expired bank access",
      articles: [BANK],
      locale: "en",
      complete: async () => "You should buy more of this.",
    });
    expect(result).toEqual({
      status: "unknown",
      sources: [
        {
          id: "ais-troubleshoot",
          question: BANK.question,
        },
      ],
    });
  });
});

describe("pickHelpGuideSuggestionIds", () => {
  const known = new Set([
    "household-open-banking",
    "household-budget",
    "ai-use",
    "ais-troubleshoot",
  ]);

  it("uses related guides on an article", () => {
    expect(
      pickHelpGuideSuggestionIds({
        mode: "article",
        knownIds: known,
        topicItemIds: ["household-budget"],
        relatedIds: ["ais-troubleshoot", "missing-id"],
      }),
    ).toEqual(["ais-troubleshoot"]);
  });

  it("uses the home ids when the page has no article", () => {
    expect(
      pickHelpGuideSuggestionIds({
        mode: "home",
        knownIds: known,
        topicItemIds: [],
        relatedIds: [],
      }),
    ).toEqual(["household-open-banking", "household-budget", "ai-use"]);
  });
});
