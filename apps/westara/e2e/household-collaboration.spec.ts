import { ensureE2eCashAccountId } from "./helpers/budget-fixtures";
import {
  deleteUserByEmailForE2e,
  E2E_DEPLOYMENT_PASSWORD,
  fetchDeploymentRuntime,
  markOnboardingCompleteForE2e,
  provisionOnboardingCaptainForE2e,
  signInEphemeralCaptainForE2e,
} from "./helpers/deployment";
import {
  createE2eHouseholdInvite,
  grantE2eHouseholdFamilyPlan,
  householdIdFromOverview,
} from "./helpers/household-invite";
import { gotoCaptain } from "./helpers/navigation";
import { dismissHouseholdWelcomeIfPresent } from "./helpers/pages";
import { expect, test } from "./test";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("household collaboration Phase 1b", () => {
  test("invited member sees owner actuals and Me / All chip", {
    tag: "@critical",
  }, async ({ page }) => {
    test.setTimeout(120_000);
    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for ephemeral E2E users",
    );

    const stamp = Date.now();
    const ownerEmail = `e2e-hh-owner-${stamp}@example.com`;
    const partnerEmail = `e2e-hh-partner-${stamp}@example.com`;
    const payee = `E2E Collab Grocery ${stamp}`;
    const ownerName = "E2E Household Owner";

    try {
      await provisionOnboardingCaptainForE2e(
        ownerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        ownerName,
      );
      await signInEphemeralCaptainForE2e(
        page,
        ownerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        "/onboarding",
      );

      const onboardRes = await page.request.post("/api/onboarding/complete", {
        data: {
          profile: {
            displayName: ownerName,
            baseCurrency: "EUR",
            timezone: "Europe/Berlin",
          },
          portfolioChoice: "fresh",
          captainFocus: "household",
        },
      });
      expect(onboardRes.ok()).toBeTruthy();

      const householdRes = await page.request.get("/api/settings/household");
      expect(householdRes.ok()).toBeTruthy();
      const householdBody = (await householdRes.json()) as {
        overview?: { id: string; ownerId: string };
      };
      const ids = householdIdFromOverview(householdBody);
      if (!ids) {
        throw new Error("Expected household overview for owner");
      }

      const accountId = await ensureE2eCashAccountId(page.request);
      const txRes = await page.request.post("/api/budget/transactions", {
        data: {
          date: "2026-07-09",
          payee,
          amount: 55.25,
          category: "Groceries",
          flow: "expense",
          accountId,
        },
      });
      expect(txRes.ok()).toBeTruthy();

      await grantE2eHouseholdFamilyPlan(ids.householdId);

      const { token } = await createE2eHouseholdInvite({
        householdId: ids.householdId,
        ownerUserId: ids.ownerId,
        email: partnerEmail,
        role: "viewer",
      });

      await provisionOnboardingCaptainForE2e(
        partnerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        "E2E Household Partner",
      );

      const browser = page.context().browser();
      if (!browser) {
        throw new Error("Playwright browser not available");
      }
      const partnerContext = await browser.newContext();
      const partnerPage = await partnerContext.newPage();
      try {
        await signInEphemeralCaptainForE2e(
          partnerPage,
          partnerEmail,
          E2E_DEPLOYMENT_PASSWORD,
          "/onboarding",
        );

        const acceptRes = await partnerPage.request.post(
          "/api/household/invites/accept",
          { data: { token } },
        );
        expect(acceptRes.ok()).toBeTruthy();

        await markOnboardingCompleteForE2e(partnerEmail);

        const actualsRes = await partnerPage.request.get(
          "/api/budget/transactions?year=2026&month=7",
        );
        expect(actualsRes.ok()).toBeTruthy();
        const actualsBody = (await actualsRes.json()) as {
          rows: Array<{ payee: string }>;
        };
        const partnerSeesOwnerTx = actualsBody.rows.some(
          (row) => row.payee === payee,
        );
        if (!partnerSeesOwnerTx) {
          const payees = actualsBody.rows.map((row) => row.payee).join(", ");
          throw new Error(
            `Partner should see owner payee "${payee}" but got ${actualsBody.rows.length} row(s) [${payees}]. ` +
              "Likely stale .next — run pnpm test:e2e (not bare playwright test) or E2E_FORCE_BUILD=1.",
          );
        }

        await gotoCaptain(partnerPage, "/bridge");
        await dismissHouseholdWelcomeIfPresent(partnerPage);
        await expect(
          partnerPage
            .getByTestId("household-person-filter")
            .filter({ visible: true }),
        ).toBeVisible({ timeout: 15_000 });

        // Soft client navigations can abort full page loads — use resilient goto.
        // The page rewrites `search` in lower case; ask for that form, so the
        // URL check does not race the rewrite.
        await gotoCaptain(
          partnerPage,
          `/budget/spend?year=2026&month=7&search=${encodeURIComponent(payee.toLowerCase())}`,
        );
        // Inbox clips trailing digit stamps from the row name; full payee stays on title.
        await expect(partnerPage.getByTitle(payee).first()).toBeVisible({
          timeout: 15_000,
        });

        const viewerWrite = await partnerPage.request.post(
          "/api/budget/transactions",
          {
            data: {
              date: "2026-07-10",
              payee: "Viewer blocked",
              amount: 1,
              category: "Groceries",
              flow: "expense",
            },
          },
        );
        expect(viewerWrite.status()).toBe(403);
      } finally {
        await partnerPage.close();
        await partnerContext.close();
      }
    } finally {
      await deleteUserByEmailForE2e(ownerEmail);
      await deleteUserByEmailForE2e(partnerEmail);
    }
  });

  test("partner completes onboarding then accepts invite and sees owner data", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for ephemeral E2E users",
    );

    const stamp = Date.now();
    const ownerEmail = `e2e-hh2-owner-${stamp}@example.com`;
    const partnerEmail = `e2e-hh2-partner-${stamp}@example.com`;
    const payee = `E2E Onboard First ${stamp}`;
    const ownerName = "E2E Owner Onboard First";

    try {
      await provisionOnboardingCaptainForE2e(
        ownerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        ownerName,
      );
      await signInEphemeralCaptainForE2e(
        page,
        ownerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        "/onboarding",
      );

      const ownerOnboardRes = await page.request.post(
        "/api/onboarding/complete",
        {
          data: {
            profile: {
              displayName: ownerName,
              baseCurrency: "EUR",
              timezone: "Europe/Berlin",
            },
            portfolioChoice: "fresh",
            captainFocus: "household",
          },
        },
      );
      expect(ownerOnboardRes.ok()).toBeTruthy();

      const householdRes = await page.request.get("/api/settings/household");
      expect(householdRes.ok()).toBeTruthy();
      const householdBody = (await householdRes.json()) as {
        overview?: { id: string; ownerId: string };
      };
      const ids = householdIdFromOverview(householdBody);
      if (!ids) {
        throw new Error("Expected household overview for owner");
      }

      const accountId = await ensureE2eCashAccountId(page.request);
      const txRes = await page.request.post("/api/budget/transactions", {
        data: {
          date: "2026-07-09",
          payee,
          amount: 42.5,
          category: "Groceries",
          flow: "expense",
          accountId,
        },
      });
      expect(txRes.ok()).toBeTruthy();

      await grantE2eHouseholdFamilyPlan(ids.householdId);

      const { token } = await createE2eHouseholdInvite({
        householdId: ids.householdId,
        ownerUserId: ids.ownerId,
        email: partnerEmail,
        role: "viewer",
      });

      await provisionOnboardingCaptainForE2e(
        partnerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        "E2E Partner Onboard First",
      );

      const browser = page.context().browser();
      if (!browser) {
        throw new Error("Playwright browser not available");
      }
      const partnerContext = await browser.newContext();
      const partnerPage = await partnerContext.newPage();
      try {
        await signInEphemeralCaptainForE2e(
          partnerPage,
          partnerEmail,
          E2E_DEPLOYMENT_PASSWORD,
          "/onboarding",
        );

        const partnerOnboardRes = await partnerPage.request.post(
          "/api/onboarding/complete",
          {
            data: {
              profile: {
                displayName: "E2E Partner Onboard First",
                baseCurrency: "EUR",
                timezone: "Europe/Berlin",
              },
              portfolioChoice: "fresh",
              captainFocus: "household",
            },
          },
        );
        expect(partnerOnboardRes.ok()).toBeTruthy();

        const acceptRes = await partnerPage.request.post(
          "/api/household/invites/accept",
          { data: { token } },
        );
        expect(acceptRes.ok()).toBeTruthy();

        const actualsRes = await partnerPage.request.get(
          "/api/budget/transactions?year=2026&month=7",
        );
        expect(actualsRes.ok()).toBeTruthy();
        const actualsBody = (await actualsRes.json()) as {
          rows: Array<{ payee: string }>;
        };
        expect(
          actualsBody.rows.some((row) => row.payee === payee),
        ).toBeTruthy();

        await gotoCaptain(partnerPage, "/bridge");
        await dismissHouseholdWelcomeIfPresent(partnerPage);
        await expect(
          partnerPage
            .getByTestId("household-person-filter")
            .filter({ visible: true }),
        ).toBeVisible({ timeout: 15_000 });

        const sharedOverviewRes = await partnerPage.request.get(
          "/api/settings/household",
        );
        expect(sharedOverviewRes.ok()).toBeTruthy();
        const sharedOverview = (await sharedOverviewRes.json()) as {
          overview?: { id: string; ownerId: string; actorRole: string };
        };
        expect(sharedOverview.overview?.id).toBe(ids.householdId);
        expect(sharedOverview.overview?.ownerId).toBe(ids.ownerId);
        expect(sharedOverview.overview?.actorRole).toBe("viewer");

        await gotoCaptain(partnerPage, "/settings/household");
        await expect(partnerPage.getByTestId("household-leave")).toBeVisible();
        await partnerPage.getByTestId("household-leave").click();
        await partnerPage.getByTestId("household-leave-confirm").click();

        await gotoCaptain(partnerPage, "/bridge");
        await expect(
          partnerPage.getByTestId("household-person-filter"),
        ).toHaveCount(0, { timeout: 15_000 });

        const soloOverviewRes = await partnerPage.request.get(
          "/api/settings/household",
        );
        expect(soloOverviewRes.ok()).toBeTruthy();
        const soloOverview = (await soloOverviewRes.json()) as {
          overview?: { id: string; ownerId: string; actorRole: string };
        };
        expect(soloOverview.overview?.id).not.toBe(ids.householdId);
        expect(soloOverview.overview?.actorRole).toBe("owner");

        const actualsAfterLeave = await partnerPage.request.get(
          "/api/budget/transactions?year=2026&month=7",
        );
        expect(actualsAfterLeave.ok()).toBeTruthy();
        const afterLeaveBody = (await actualsAfterLeave.json()) as {
          rows: Array<{ payee: string }>;
        };
        expect(
          afterLeaveBody.rows.some((row) => row.payee === payee),
        ).toBeFalsy();
      } finally {
        await partnerPage.close();
        await partnerContext.close();
      }
    } finally {
      await deleteUserByEmailForE2e(ownerEmail);
      await deleteUserByEmailForE2e(partnerEmail);
    }
  });

  test("owner can remove an onboarded partner from the shared household", async ({
    page,
  }) => {
    const runtime = await fetchDeploymentRuntime(page.request);
    test.skip(runtime.mode !== "saas", "Requires DEPLOYMENT_MODE=saas");
    test.skip(
      !runtime.registrationEnabled,
      "Requires registration enabled for ephemeral E2E users",
    );

    const stamp = Date.now();
    const ownerEmail = `e2e-hh3-owner-${stamp}@example.com`;
    const partnerEmail = `e2e-hh3-partner-${stamp}@example.com`;
    const payee = `E2E Owner Remove ${stamp}`;
    const ownerName = "E2E Owner Remove";

    try {
      await provisionOnboardingCaptainForE2e(
        ownerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        ownerName,
      );
      await signInEphemeralCaptainForE2e(
        page,
        ownerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        "/onboarding",
      );

      const ownerOnboardRes = await page.request.post(
        "/api/onboarding/complete",
        {
          data: {
            profile: {
              displayName: ownerName,
              baseCurrency: "EUR",
              timezone: "Europe/Berlin",
            },
            portfolioChoice: "fresh",
            captainFocus: "household",
          },
        },
      );
      expect(ownerOnboardRes.ok()).toBeTruthy();

      const householdRes = await page.request.get("/api/settings/household");
      expect(householdRes.ok()).toBeTruthy();
      const householdBody = (await householdRes.json()) as {
        overview?: { id: string; ownerId: string };
      };
      const ids = householdIdFromOverview(householdBody);
      if (!ids) {
        throw new Error("Expected household overview for owner");
      }

      const accountId = await ensureE2eCashAccountId(page.request);
      const txRes = await page.request.post("/api/budget/transactions", {
        data: {
          date: "2026-07-09",
          payee,
          amount: 18.4,
          category: "Groceries",
          flow: "expense",
          accountId,
        },
      });
      expect(txRes.ok()).toBeTruthy();

      await grantE2eHouseholdFamilyPlan(ids.householdId);

      const { token } = await createE2eHouseholdInvite({
        householdId: ids.householdId,
        ownerUserId: ids.ownerId,
        email: partnerEmail,
        role: "member",
      });

      await provisionOnboardingCaptainForE2e(
        partnerEmail,
        E2E_DEPLOYMENT_PASSWORD,
        "E2E Partner Remove",
      );

      const browser = page.context().browser();
      if (!browser) {
        throw new Error("Playwright browser not available");
      }
      const partnerContext = await browser.newContext();
      const partnerPage = await partnerContext.newPage();
      try {
        await signInEphemeralCaptainForE2e(
          partnerPage,
          partnerEmail,
          E2E_DEPLOYMENT_PASSWORD,
          "/onboarding",
        );

        const partnerOnboardRes = await partnerPage.request.post(
          "/api/onboarding/complete",
          {
            data: {
              profile: {
                displayName: "E2E Partner Remove",
                baseCurrency: "EUR",
                timezone: "Europe/Berlin",
              },
              portfolioChoice: "fresh",
              captainFocus: "household",
            },
          },
        );
        expect(partnerOnboardRes.ok()).toBeTruthy();

        const acceptRes = await partnerPage.request.post(
          "/api/household/invites/accept",
          { data: { token } },
        );
        expect(acceptRes.ok()).toBeTruthy();

        const membersRes = await page.request.get(
          "/api/settings/household/members",
        );
        expect(membersRes.ok()).toBeTruthy();
        const membersBody = (await membersRes.json()) as {
          members: Array<{ userId: string; isOwner: boolean }>;
        };
        const partnerMember = membersBody.members.find((row) => !row.isOwner);
        if (!partnerMember) {
          throw new Error("Expected invited member on owner's household");
        }

        const removeRes = await page.request.delete(
          `/api/settings/household/members/${partnerMember.userId}`,
        );
        expect(removeRes.ok()).toBeTruthy();

        const partnerOverviewRes = await partnerPage.request.get(
          "/api/settings/household",
        );
        expect(partnerOverviewRes.ok()).toBeTruthy();
        const partnerOverview = (await partnerOverviewRes.json()) as {
          overview?: { id: string; actorRole: string };
        };
        expect(partnerOverview.overview?.id).not.toBe(ids.householdId);
        expect(partnerOverview.overview?.actorRole).toBe("owner");

        const actualsAfterRemove = await partnerPage.request.get(
          "/api/budget/transactions?year=2026&month=7",
        );
        expect(actualsAfterRemove.ok()).toBeTruthy();
        const afterRemoveBody = (await actualsAfterRemove.json()) as {
          rows: Array<{ payee: string }>;
        };
        expect(
          afterRemoveBody.rows.some((row) => row.payee === payee),
        ).toBeFalsy();
      } finally {
        await partnerPage.close();
        await partnerContext.close();
      }
    } finally {
      await deleteUserByEmailForE2e(ownerEmail);
      await deleteUserByEmailForE2e(partnerEmail);
    }
  });
});
