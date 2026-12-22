import { describe, expect, it } from "vitest";

import {
  canShowActionProposalConfirm,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  buildPrepareExportProposal,
  buildPrepareExportProposalFromIntent,
  prepareExportKindFromIntent,
} from "@/lib/captain/ai/ai-prepare-export-proposal-shared";
import { actionProposalPreviewModel } from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { actorAiScope } from "@/lib/captain/ai/ai-scope-shared";

describe("prepareExportKindFromIntent", () => {
  it("emits json on clear export / tax-package asks", () => {
    expect(prepareExportKindFromIntent("Export my data")).toBe("json");
    expect(prepareExportKindFromIntent("Download a JSON export")).toBe("json");
    expect(prepareExportKindFromIntent("Datenexport bitte")).toBe("json");
    expect(
      prepareExportKindFromIntent("Year-end summary for Steuerberater"),
    ).toBe("json");
    expect(prepareExportKindFromIntent("Tax package please")).toBe("json");
  });

  it("stays silent on ordinary books questions", () => {
    expect(prepareExportKindFromIntent("What did we spend this month?")).toBe(
      null,
    );
    expect(prepareExportKindFromIntent("Recategorize REWE")).toBe(null);
    expect(
      prepareExportKindFromIntent("Explain this year's wealth change"),
    ).toBe(null);
  });
});

describe("buildPrepareExportProposal", () => {
  it("builds a Zod-valid json proposal on the existing export path", () => {
    const view = buildPrepareExportProposal({ kind: "json" });
    expect(view).not.toBeNull();
    const parsed = parseActionProposal(view?.proposal);
    expect(parsed?.kind).toBe("prepare_export");
    expect(parsed?.payload).toEqual({ kind: "json" });
    expect(parsed?.applyPath).toBe("/api/settings/export");
    if (!view) return;
    const preview = actionProposalPreviewModel(view, false);
    expect(preview.from).toBe("JSON");
    expect(preview.showConfirm).toBe(true);
  });

  it("hides Confirm for a viewer", () => {
    const view = buildPrepareExportProposalFromIntent("Export my books");
    expect(view).not.toBeNull();
    if (!view) return;
    const viewer = actorAiScope("user-viewer", "en", { isReadOnly: true });
    expect(canShowActionProposalConfirm(view.proposal, viewer.isReadOnly)).toBe(
      false,
    );
  });
});
