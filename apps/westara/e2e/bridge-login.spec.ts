import { loginAsCaptain } from "./helpers/auth";
import { gotoCaptain } from "./helpers/navigation";
import {
  BRIDGE_PAGE_HEADING,
  captainMain,
  expectFleetBarReady,
  waitForBridgeShell,
} from "./helpers/pages";
import { expect, test } from "./test";

test.use({ storageState: { cookies: [], origins: [] } });

test("bridge loads after login without server error", {
  tag: "@critical",
}, async ({ page }) => {
  await loginAsCaptain(page);
  const main = captainMain(page);
  await expect(main).toHaveCount(1);
  await expect(
    main.getByRole("heading", { name: BRIDGE_PAGE_HEADING }),
  ).toBeVisible();
  await expect(page.getByText("Runtime Error")).toHaveCount(0);
});

test("sticky bar shows portfolio summary after login", async ({ page }) => {
  await loginAsCaptain(page);
  await waitForBridgeShell(page);
  // Overview owns the portfolio pulse — bar KPIs are intentionally hidden on /bridge.
  await expect(
    page.getByRole("region", { name: "Portfolio summary" }),
  ).toHaveCount(0);
  // KPI strip lives on non-Bridge routes (e.g. Fleet).
  await gotoCaptain(page, "/fleet");
  await expectFleetBarReady(page);
});
