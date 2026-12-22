/**
 * Bitcoin watch-only UI surface on btc_wallet account hub.
 * Does not call live Esplora or require a real zpub with funds.
 */
import {
  createAccountViaApi,
  deleteAccountViaApi,
  openAccountHubByName,
} from "./helpers/accounts";
import { gotoCaptain } from "./helpers/navigation";
import { waitForAccountsReady } from "./helpers/pages";
import { expect, test } from "./test";

test.describe("Bitcoin watch-only account hub", () => {
  test("shows Connect zpub on btc_wallet and rejects seed client-side", async ({
    page,
    request,
  }) => {
    const name = `E2E BTC Watch ${Date.now()}`;
    const accountId = await createAccountViaApi(request, {
      name,
      accountType: "btc_wallet",
    });

    try {
      await gotoCaptain(page, "/accounts");
      await waitForAccountsReady(page);
      await openAccountHubByName(page, name);

      const hub = page.locator(".accounts-hub-sheet");
      await expect(hub.getByText(/Watch-only/i)).toBeVisible();
      const openConnect = hub.getByRole("button", {
        name: /Connect zpub|zpub verbinden/i,
      });
      await expect(openConnect).toBeVisible();
      await openConnect.click();

      // Nested sheet — target by dialog name (hub also contains "zpub" copy).
      const connectSheet = page.getByRole("dialog", {
        name: /Connect zpub|zpub verbinden/i,
      });
      await expect(connectSheet).toBeVisible();
      const paste = connectSheet.locator("#btc-watch-zpub");
      await expect(paste).toBeVisible();

      await paste.fill(
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
      );

      await connectSheet
        .getByRole("button", { name: /^(Connect|Verbinden)$/i })
        .click();

      // Client-side reject — toast (seed phrase never accepted)
      await expect(
        page
          .getByText(
            /Never enter a seed|Niemals Seed|seed phrase|Seed|private key|privaten Schlüssel/i,
          )
          .first(),
      ).toBeVisible({
        timeout: 5_000,
      });

      // Status section still not connected
      await connectSheet
        .getByRole("button", { name: /Cancel|Abbrechen/i })
        .click();
      await expect(openConnect).toBeVisible();
    } finally {
      await deleteAccountViaApi(request, accountId);
    }
  });

  test("shows Connect zpub on a Bitcoin XBT wallet", async ({
    page,
    request,
  }) => {
    const name = `E2E XBT Watch ${Date.now()}`;
    const accountId = await createAccountViaApi(request, {
      name,
      accountType: "btc_wallet",
      network: "xbt",
    });

    try {
      await gotoCaptain(page, "/accounts");
      await waitForAccountsReady(page);
      await openAccountHubByName(page, name);

      const hub = page.locator(".accounts-hub-sheet");
      await expect(hub.getByText(/Watch-only/i)).toBeVisible();
      await expect(
        hub.getByRole("button", { name: /Connect zpub|zpub verbinden/i }),
      ).toBeVisible();
      await expect(hub.getByText(/zpub only|Nur zpub/i)).toBeVisible();
    } finally {
      await deleteAccountViaApi(request, accountId);
    }
  });

  test("API refuses connect without valid encrypted storage path for garbage key", async ({
    request,
  }) => {
    const name = `E2E BTC API ${Date.now()}`;
    const accountId = await createAccountViaApi(request, {
      name,
      accountType: "btc_wallet",
    });

    try {
      const res = await request.post("/api/btc-watch/connect", {
        data: {
          accountId,
          extendedPublicKey: "not-a-valid-zpub",
        },
      });
      const body = (await res.json()) as { error?: string };
      // 400 invalid key (parse-first), or 503 if encryption missing before parse
      // was reachable — never a generic 500 for garbage input.
      expect(
        [400, 503],
        `unexpected connect status ${res.status()}: ${body.error ?? "(no body)"}`,
      ).toContain(res.status());
      expect(body.error).toBeTruthy();
    } finally {
      await deleteAccountViaApi(request, accountId);
    }
  });

  test("status is null and disconnect is idempotent without a connection", async ({
    request,
  }) => {
    const name = `E2E BTC status ${Date.now()}`;
    const accountId = await createAccountViaApi(request, {
      name,
      accountType: "btc_wallet",
    });

    try {
      const status = await request.get(
        `/api/btc-watch/status?accountId=${encodeURIComponent(accountId)}`,
      );
      expect(status.ok()).toBeTruthy();
      const statusBody = (await status.json()) as {
        connection: unknown;
      };
      expect(statusBody.connection).toBeNull();

      const disc = await request.post("/api/btc-watch/disconnect", {
        data: { accountId, wipeImportedHistory: true },
      });
      expect(disc.ok()).toBeTruthy();
      const discBody = (await disc.json()) as {
        ok?: boolean;
        wipedImports?: number;
      };
      expect(discBody.ok).toBe(true);
      expect(discBody.wipedImports).toBe(0);
    } finally {
      await deleteAccountViaApi(request, accountId);
    }
  });
});
