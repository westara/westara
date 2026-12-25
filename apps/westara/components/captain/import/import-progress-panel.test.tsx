import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-import-copy", () => ({
  useImportCopy: () => ({
    progress: {
      phaseLabel: (phase: string) => `phase:${phase}`,
      step: (step: string) => `step:${step}`,
      rowsProcessed: (a: number, b: number) => `${a} / ${b} rows`,
      largeWorkbookHint: "hint",
    },
  }),
}));

import { ImportProgressPanel } from "./import-progress-panel";

describe("ImportProgressPanel", () => {
  it("shows running state with stale-prone counts while validating", () => {
    const html = renderToStaticMarkup(
      <ImportProgressPanel
        filename="a.csv"
        progress={{
          phase: "validating",
          step: "accounts",
          current: 0,
          total: 1,
        }}
        rowsImported={0}
        rowsTotal={1}
      />,
    );
    expect(html).toContain("phase:validating");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("0 / 1 rows");
  });

  it("shows the final state once completed, even when no rows were inserted", () => {
    const html = renderToStaticMarkup(
      <ImportProgressPanel
        filename="a.csv"
        progress={{ phase: "completed", step: "done", current: 1, total: 1 }}
        rowsImported={0}
        rowsTotal={1}
      />,
    );
    expect(html).toContain("phase:completed");
    expect(html).toContain('aria-busy="false"');
    expect(html).toContain("1 / 1 rows");
    expect(html).not.toContain("0 / 1 rows");
    expect(html).not.toContain("phase:validating");
    expect(html).not.toContain("step:");
  });
});
