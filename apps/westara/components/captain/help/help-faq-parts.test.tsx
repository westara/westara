import { readFileSync } from "node:fs";
import path from "node:path";
import { HELP_SECTION_ORDER } from "@captain/marketing-shared/help-content-shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { helpSectionArt } from "@/lib/captain/help/help-illustrations-shared";

import { HelpCollectionMark } from "./help-faq-parts";

describe("Help collection marks", () => {
  it("gives every topic the learn frame and switches light and dark", () => {
    for (const id of HELP_SECTION_ORDER) {
      const art = helpSectionArt(id) ?? "placeholder";
      const html = renderToStaticMarkup(<HelpCollectionMark sectionId={id} />);
      expect(html, id).toContain(`data-illustration="${art}"`);
      expect(html, id).toContain("size-16");
      expect(html, id).toContain(`/illustrations/learn/${art}-light.svg`);
      expect(html, id).toContain(`/illustrations/learn/${art}-dark.svg`);
      expect(html, id).toContain("dark:hidden");
      expect(html, id).toContain("dark:block");
      expect(html, id).not.toContain("help-collection-card__icon");
    }
  });

  it("sits the topic title beside the learn tile", () => {
    const source = readFileSync(
      path.join(__dirname, "help-faq-panel.tsx"),
      "utf8",
    );
    expect(source).toContain('className="flex items-center gap-3"');
    expect(source).toContain("<HelpTopicArt sectionId={topicSection.id} />");
    const topicHeader = source.slice(
      source.indexOf("<HelpTopicArt"),
      source.indexOf("help-copy-topic"),
    );
    expect(topicHeader).toContain('t("guidesCount"');
  });

  it("searches from the field and asks from a text action", () => {
    const ask = readFileSync(
      path.join(__dirname, "help-guide-ask.tsx"),
      "utf8",
    );
    expect(ask).toContain('data-testid="help-ask-submit"');
    expect(ask).not.toContain("help-search-only");
    expect(ask).not.toContain("captain-button-gold");
    expect(ask).not.toContain("help-guide-ask-suggestion");
    const answer = ask.slice(
      ask.indexOf('data-testid="help-guide-ask-answer"'),
    );
    expect(answer).toContain("<AiCompactNote");
    expect(answer).toContain('t("disclaimer")');
    expect(ask.indexOf("<AiCompactNote")).toBeGreaterThan(
      ask.indexOf('data-testid="help-guide-ask-answer"'),
    );
  });
});
