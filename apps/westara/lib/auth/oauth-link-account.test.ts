import type { AdapterAccount } from "next-auth/adapters";
import { describe, expect, it, vi } from "vitest";

import { wrapAuthAdapterLinkAccount } from "./oauth-link-account";

describe("wrapAuthAdapterLinkAccount", () => {
  it("nulls token fields before the inner linkAccount", async () => {
    const linkAccount = vi.fn(async (account: AdapterAccount) => {
      expect(account.access_token).toBeNull();
      expect(account.refresh_token).toBeNull();
      expect(account.id_token).toBeNull();
      expect(account.provider).toBe("google");
      expect(account.providerAccountId).toBe("sub-1");
    });
    const adapter = wrapAuthAdapterLinkAccount({ linkAccount });
    await adapter.linkAccount?.({
      userId: "user-1",
      provider: "google",
      providerAccountId: "sub-1",
      type: "oauth",
      access_token: "secret-access",
      refresh_token: "secret-refresh",
      id_token: "secret-id",
    });
    expect(linkAccount).toHaveBeenCalledOnce();
  });
});
