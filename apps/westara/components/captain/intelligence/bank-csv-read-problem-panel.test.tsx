/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FeedbackContext } from "@/components/captain/feedback/feedback-context";
import { BankCsvReadProblemPanel } from "@/components/captain/intelligence/bank-csv-read-problem-panel";
import type { BankCsvReadProblem } from "@/lib/captain/ai/bank-csv-read-problem-shared";
import de from "@/messages/de.json";

const texts = de.bankCsv.readProblem;
const guide = de.bankCsv.fileGuide;
const copy = {
  readProblem: {
    problem: (code: BankCsvReadProblem["code"]) => texts[code],
    chooseOther: texts.chooseOther,
    reportTitle: texts.reportTitle,
    reportHint: texts.reportHint,
    reportBody: (columns: string) =>
      texts.reportBody.replace("{columns}", columns),
  },
  fileGuide: {
    title: guide.title,
    hint: guide.hint,
    steps: [guide.step1, guide.step2, guide.step3],
    banks: guide.banks,
    other: guide.other,
  },
};

let root: Root;
let host: HTMLDivElement;
const openFeedback = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  openFeedback.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function show(
  problems: BankCsvReadProblem[],
  props: { onChooseOther?: () => void } = {},
) {
  act(() =>
    root.render(
      <FeedbackContext.Provider
        value={{ openFeedback, closeFeedback: vi.fn(), isOpen: false }}
      >
        <BankCsvReadProblemPanel
          problems={problems}
          copy={copy}
          onDropFiles={vi.fn()}
          {...props}
        />
      </FeedbackContext.Provider>,
    ),
  );
}

const byTestId = (id: string) =>
  host.querySelector<HTMLButtonElement>(`[data-testid='${id}']`);

describe("BankCsvReadProblemPanel", () => {
  it("says what is missing and announces it", () => {
    show([{ code: "no_amount", fileName: "a.csv", columns: [] }]);
    const alert = host.querySelector("[role='alert']");
    expect(alert?.textContent).toContain(texts.no_amount.title);
    expect(alert?.textContent).toContain(texts.no_amount.body);
  });

  it("opens the guide in place", () => {
    show([{ code: "no_table", fileName: "a.csv", columns: [] }]);
    const toggle = byTestId("bank-import-file-guide-toggle");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    act(() => toggle?.click());
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    const panel = document.getElementById(
      toggle?.getAttribute("aria-controls") ?? "",
    );
    expect(panel?.hidden).toBe(false);
    expect(panel?.textContent).toContain(guide.step2);
  });

  it("puts only the column names into a format report", () => {
    show([
      {
        code: "no_amount",
        fileName: "umsaetze-alex.csv",
        columns: ["Buchungstag", "Empfänger"],
      },
    ]);
    act(() => byTestId("bank-import-report-format")?.click());
    expect(openFeedback).toHaveBeenCalledTimes(1);
    const draft = openFeedback.mock.calls[0]?.[0];
    expect(draft.body).toContain("Buchungstag; Empfänger");
    expect(draft.body).not.toContain("umsaetze-alex");
  });

  it("offers no report when there are no column names to send", () => {
    show([{ code: "no_table", fileName: "a.csv", columns: [] }]);
    expect(byTestId("bank-import-report-format")).toBeNull();
  });

  it("names each file when several fail", () => {
    show([
      { code: "no_amount", fileName: "januar.csv", columns: [] },
      { code: "corrupted", fileName: "februar.zip", columns: [] },
    ]);
    expect(host.textContent).toContain("januar.csv");
    expect(host.textContent).toContain("februar.zip");
    expect(host.textContent).toContain(texts.corrupted.title);
  });
});

describe("read problem texts", () => {
  it.each(["da", "de", "el", "en", "es", "fr", "it", "nl", "pl", "pt", "ru"])(
    "%s keeps its placeholders and names no fixed row limit",
    async (locale) => {
      const messages = (await import(`@/messages/${locale}.json`)).default
        .bankCsv;
      expect(messages.readProblem.reportBody).toContain("{columns}");
      expect(messages.fileGuide.banks).toContain("{banks}");
      for (const text of Object.values<string>(messages.leftOut)) {
        expect(text).toContain("{count}");
      }
      expect(messages.dropzoneFormatLine).toContain("{max}");
      expect(messages.dragDropHint).not.toMatch(/\d/);
    },
  );
});
