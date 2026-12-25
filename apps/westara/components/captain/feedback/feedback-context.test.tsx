import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/captain/feedback/feedback-sheet-switch", () => ({
  FeedbackSheet: ({ open, draft }: { open: boolean; draft?: unknown }) =>
    createElement("div", {
      "data-testid": "feedback-sheet-stub",
      "data-open": String(open),
      "data-draft": draft == null ? "none" : "set",
    }),
}));

import {
  useFeedbackSheet,
  useOptionalFeedbackSheet,
} from "@/components/captain/feedback/feedback-context";
import {
  FeedbackProvider,
  useFeedbackSheet as useFeedbackSheetFromProvider,
  useOptionalFeedbackSheet as useOptionalFeedbackSheetFromProvider,
} from "@/components/captain/feedback/feedback-provider";

function OptionalProbe() {
  const feedback = useOptionalFeedbackSheet();
  return createElement("span", null, feedback == null ? "absent" : "present");
}

function RequiredProbe() {
  useFeedbackSheet();
  return createElement("span", null, "present");
}

function InsideProbe() {
  const optional = useOptionalFeedbackSheet();
  const required = useFeedbackSheet();
  const fromProviderHook = useFeedbackSheetFromProvider();
  const optionalFromProvider = useOptionalFeedbackSheetFromProvider();
  const same =
    optional === required &&
    required === fromProviderHook &&
    optional === optionalFromProvider;
  return createElement(
    "span",
    null,
    `${same ? "same" : "diff"}:${required.isOpen ? "open" : "closed"}:${typeof required.openFeedback}:${typeof required.closeFeedback}`,
  );
}

describe("feedback context", () => {
  it("returns null outside the provider", () => {
    const html = renderToStaticMarkup(createElement(OptionalProbe));
    expect(html).toContain("absent");
  });

  it("throws outside the provider when the sheet is required", () => {
    expect(() => renderToStaticMarkup(createElement(RequiredProbe))).toThrow(
      "useFeedbackSheet must be used within FeedbackProvider",
    );
  });

  it("shares one closed value inside the provider and still mounts the sheet", () => {
    const html = renderToStaticMarkup(
      createElement(FeedbackProvider, null, createElement(InsideProbe)),
    );
    expect(html).toContain("same:closed:function:function");
    expect(html).toContain('data-testid="feedback-sheet-stub"');
    expect(html).toContain('data-open="false"');
    expect(html).toContain('data-draft="none"');
  });

  it("re-exports the same hook functions from the provider", () => {
    expect(useFeedbackSheet).toBe(useFeedbackSheetFromProvider);
    expect(useOptionalFeedbackSheet).toBe(useOptionalFeedbackSheetFromProvider);
  });

  it("keeps the toast on the context module and off the provider", () => {
    const appRoot = process.cwd();
    const context = readFileSync(
      path.join(appRoot, "components/captain/feedback/feedback-context.tsx"),
      "utf8",
    );
    const provider = readFileSync(
      path.join(appRoot, "components/captain/feedback/feedback-provider.tsx"),
      "utf8",
    );
    const toast = readFileSync(
      path.join(appRoot, "hooks/use-captain-error-toast.ts"),
      "utf8",
    );

    expect(context).not.toContain("feedback-sheet");
    expect(context).not.toContain("feedback-provider");
    expect(context).not.toContain("use-captain-error-toast");
    expect(provider).toContain("FeedbackSheet");
    expect(provider).toContain(
      'from "@/components/captain/feedback/feedback-context"',
    );
    expect(provider).not.toContain("createContext");
    expect(toast).toContain(
      'import { useOptionalFeedbackSheet } from "@/components/captain/feedback/feedback-context"',
    );
    expect(toast).not.toContain("feedback-provider");
  });
});
