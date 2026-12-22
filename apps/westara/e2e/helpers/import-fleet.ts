import path from "node:path";

import { expect, type Page } from "@playwright/test";

import { captainMain, waitForImportSuccess } from "./pages";

const FIXTURE_JSON = path.join(
  process.cwd(),
  "fixtures",
  "Westara-Import-Template.json",
);

function isImportPreviewResponse(response: {
  request: () => { method: () => string };
  url: () => string;
}): boolean {
  return (
    response.request().method() === "POST" &&
    response.url().includes("/api/import") &&
    response.url().includes("mode=preview")
  );
}

/**
 * Upload a file and wait for the inspect step ("Review mapping").
 * Uses the hidden file input (more reliable than the Choose-file filechooser)
 * and retries when Next soft-navigations remount the wizard after preview.
 */
export async function uploadImportWorkbookPreview(
  page: Page,
  filePath: string = FIXTURE_JSON,
) {
  const main = captainMain(page);
  const mapping = page.getByText("Review mapping");

  await expect(async () => {
    if (await mapping.isVisible().catch(() => false)) return;

    const fileInput = main.getByTestId("fleet-import-file");
    await expect(fileInput).toBeAttached({ timeout: 10_000 });

    // Clear a prior selection so re-setting the same path re-fires change.
    await fileInput.evaluate((el) => {
      if (el instanceof HTMLInputElement) el.value = "";
    });

    const previewDone = page.waitForResponse(isImportPreviewResponse, {
      timeout: 120_000,
    });
    await fileInput.setInputFiles(filePath);
    const previewResponse = await previewDone;
    expect(
      previewResponse.ok(),
      `Import preview failed (${previewResponse.status()}): ${await previewResponse
        .text()
        .catch(() => "")}`,
    ).toBeTruthy();

    await expect(mapping).toBeVisible({ timeout: 20_000 });
  }).toPass({ timeout: 180_000 });
}

/** Imports the Captain fleet workbook when the E2E captain has no valued holdings. */
export async function importFleetFixture(page: Page) {
  await page.goto("/import");
  await expect(page.getByRole("heading", { name: "Import" })).toBeVisible();

  await uploadImportWorkbookPreview(page);

  await page.getByRole("button", { name: /^Continue$/i }).click();
  await expect(page.getByText("Link transactions to accounts")).toBeVisible();

  const txAccountSelect = page.locator('select[id^="import-tx-account-"]');
  await expect(txAccountSelect.first()).toBeVisible();
  const firstSelect = txAccountSelect.first();
  if (!(await firstSelect.inputValue())) {
    const optionValues = await firstSelect
      .locator("option")
      .evaluateAll((options) =>
        options
          .map((option) => option.getAttribute("value") ?? "")
          .filter((value) => value.length > 0),
      );
    expect(optionValues.length).toBeGreaterThan(0);
    await firstSelect.selectOption(optionValues[0] ?? "");
  }

  // Content-driven selection may include Holdings — ack when present.
  const holdingsAck = page.locator("#import-holdings-sync");
  if (await holdingsAck.isVisible().catch(() => false)) {
    await holdingsAck.check();
  }

  const importSubmit = page.getByTestId("import-fleet-submit");
  await expect(importSubmit).toBeEnabled({ timeout: 60_000 });

  const importDone = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes("/api/import") &&
      !response.url().includes("mode=preview"),
    { timeout: 180_000 },
  );
  await importSubmit.click();
  const importResponse = await importDone;
  expect(
    importResponse.status(),
    `Import failed (${importResponse.status()}): ${await importResponse.text()}`,
  ).toBe(202);

  const importBody = (await importResponse.json()) as { jobId?: string };
  expect(importBody.jobId).toBeTruthy();
  await waitForImportSuccess(page, importBody.jobId);
}
