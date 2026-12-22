import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchBlobMock = vi.fn();
const downloadMock = vi.fn();

vi.mock("@/lib/captain/profile/data-export-client", () => ({
  fetchCaptainDataExportBlob: (...args: unknown[]) => fetchBlobMock(...args),
  triggerCaptainBlobDownload: (...args: unknown[]) => downloadMock(...args),
}));

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  applyPrepareExportProposal,
  PREPARE_EXPORT_CONFIRM_ONLY_ERROR,
} from "@/lib/captain/ai/ai-prepare-export-apply-client";

const prepareExport = parseActionProposal({
  id: "pe:json",
  kind: "prepare_export",
  title: "Prepare JSON export",
  preview: { count: 1, from: "JSON", sampleIds: [] },
  applyPath: "/api/settings/export",
  payload: { kind: "json" },
});

describe("applyPrepareExportProposal", () => {
  beforeEach(() => {
    fetchBlobMock.mockReset();
    downloadMock.mockReset();
    fetchBlobMock.mockResolvedValue({
      blob: new Blob(["{}"], { type: "application/json" }),
      filename: "westara-export-2026-08-20.json",
    });
  });

  it("Confirm triggers the existing JSON export download", async () => {
    expect(prepareExport).not.toBeNull();
    if (!prepareExport) return;
    const result = await applyPrepareExportProposal(prepareExport);
    expect(result.applied).toBe(1);
    expect(fetchBlobMock).toHaveBeenCalledTimes(1);
    expect(downloadMock).toHaveBeenCalledTimes(1);
  });

  it("refuses to Apply mark_attribution", async () => {
    const attribution = parseActionProposal({
      id: "p-attr",
      kind: "mark_attribution",
      title: "Attribution",
      preview: { count: 1, sampleIds: ["a1"] },
      applyPath: "/api/settings/accounts",
      payload: { accountId: "acc-1", attribution: "mine" },
    });
    expect(attribution).not.toBeNull();
    if (!attribution) return;
    await expect(applyPrepareExportProposal(attribution)).rejects.toThrow(
      PREPARE_EXPORT_CONFIRM_ONLY_ERROR,
    );
    expect(fetchBlobMock).not.toHaveBeenCalled();
  });
});
