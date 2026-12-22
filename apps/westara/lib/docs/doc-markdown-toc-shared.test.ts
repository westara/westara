import { describe, expect, it } from "vitest";

import {
  DocHeadingSlugger,
  extractDocMarkdownToc,
  plainDocHeadingText,
  slugifyDocHeading,
} from "@/lib/docs/doc-markdown-toc-shared";

describe("slugifyDocHeading", () => {
  it("matches GitHub-style anchors used in UI_GUIDELINES", () => {
    expect(slugifyDocHeading("Conversion & retention")).toBe(
      "conversion--retention",
    );
    expect(slugifyDocHeading("How to use this guideline")).toBe(
      "how-to-use-this-guideline",
    );
    expect(slugifyDocHeading("Design tokens & rules")).toBe(
      "design-tokens--rules",
    );
  });

  it("strips markdown emphasis and links", () => {
    expect(plainDocHeadingText("**Bold** and [link](#x)")).toBe(
      "Bold and link",
    );
    expect(slugifyDocHeading("**Bold** title")).toBe("bold-title");
  });
});

describe("DocHeadingSlugger", () => {
  it("suffixes duplicate bases", () => {
    const s = new DocHeadingSlugger();
    expect(s.next("Overview")).toBe("overview");
    expect(s.next("Overview")).toBe("overview-1");
    expect(s.next("Overview")).toBe("overview-2");
  });
});

describe("extractDocMarkdownToc", () => {
  const sample = `# Title

Intro

## How to use this guideline

### Nested skipped at depth 2

## Conversion & retention

\`\`\`
## Fake heading in fence
\`\`\`

## QA checklist before shipping
`;

  it("omits a Contents map heading from the TOC but keeps later ids stable", () => {
    const md = `# Title

## Contents

- [How to use this guideline](#how-to-use-this-guideline)

## How to use this guideline
`;
    const toc = extractDocMarkdownToc(md);
    expect(toc.map((e) => e.id)).toEqual(["how-to-use-this-guideline"]);
    expect(toc.some((e) => e.id === "contents")).toBe(false);
  });

  it("extracts H2 only by default and skips fenced code", () => {
    const toc = extractDocMarkdownToc(sample);
    expect(toc.map((e) => e.id)).toEqual([
      "how-to-use-this-guideline",
      "conversion--retention",
      "qa-checklist-before-shipping",
    ]);
    expect(toc.every((e) => e.level === 2)).toBe(true);
  });

  it("can include H3 when maxDepth is 3", () => {
    const toc = extractDocMarkdownToc(sample, { maxDepth: 3 });
    expect(toc.some((e) => e.text === "Nested skipped at depth 2")).toBe(true);
  });

  it("keeps H2 ids stable when a nested H3 shares a title", () => {
    const md = `# Doc

## Overview

### Overview

## Next
`;
    const toc = extractDocMarkdownToc(md);
    // H1 Overview? no — H1 is "Doc". Sequence: Doc, Overview (H2), Overview (H3), Next
    expect(toc.map((e) => e.id)).toEqual(["overview", "next"]);
    const deep = extractDocMarkdownToc(md, {
      maxDepth: 3,
      skipH1: false,
    });
    expect(deep.map((e) => e.id)).toEqual([
      "doc",
      "overview",
      "overview-1",
      "next",
    ]);
  });
});
