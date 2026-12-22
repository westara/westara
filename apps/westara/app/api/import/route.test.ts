import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: vi.fn(async () => "user-1"),
}));

vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: vi.fn(async () => "en"),
}));

vi.mock("@/lib/captain/import/import-copy-server", () => ({
  formatImportApiErrorForLocale: (_locale: string, key: string) => key,
  formatImportApiMessageForLocale: () => "",
  formatImportGateReasonForLocale: () => "",
  formatImportRateLimitErrorForLocale: () => "",
  formatImportValidationErrorForLocale: () => "",
  formatImportValidationFailedForLocale: () => "",
}));

vi.mock("@/lib/captain/import/import-workbook-service", () => ({
  buildWorkbookImportPreview: vi.fn(),
  enqueueImportWorkbookJob: vi.fn(),
  getImportJobStatusForUser: vi.fn(),
  loadImportPreviewDedupOptions: vi.fn(),
}));

vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: vi.fn(),
  mapHouseholdWriteError: vi.fn(() => null),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { MAX_IMPORT_BYTES } from "@/lib/captain/import/import-limits";
import { enqueueImportWorkbookJob } from "@/lib/captain/import/import-workbook-service";
import { EntitlementError } from "@/lib/entitlements/access";

import { POST } from "./route";

describe("POST /api/import size guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects an oversized Content-Length before buffering the form", async () => {
    const request = new Request("http://localhost/api/import", {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=x",
        "content-length": String(MAX_IMPORT_BYTES + 128 * 1024),
      },
    });
    const formData = vi.spyOn(request, "formData");

    const response = await POST(request);

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({
      code: "FILE_TOO_LARGE",
      error: "fileTooLarge",
    });
    expect(formData).not.toHaveBeenCalled();
  });

  it("still parses the form when the declared size is within the margin", async () => {
    const form = new FormData();
    const request = new Request("http://localhost/api/import", {
      method: "POST",
      body: form,
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("returns the holdings cap instead of queueing the import", async () => {
    vi.mocked(enqueueImportWorkbookJob).mockRejectedValue(
      new EntitlementError(
        "QUOTA_EXCEEDED",
        "Plan limit reached for max_symbols (25/25)",
        { quota: "max_symbols" },
      ),
    );
    const form = new FormData();
    form.set(
      "file",
      new File(["Symbol,Quantity\nAAA,1\n"], "book.csv", { type: "text/csv" }),
    );
    const request = new Request("http://localhost/api/import", {
      method: "POST",
      body: form,
    });

    const response = await POST(request);

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({
      code: "QUOTA_EXCEEDED",
      quota: "max_symbols",
    });
  });
});
