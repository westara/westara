import { describe, vi } from "vitest";

import { passkeyConfirmCases } from "@/test/passkey-confirm-cases";

vi.mock("@/lib/db", async () => {
  const { createTableStore } = await import("@/test/table-store");
  const { users, verificationTokens } = await import("@/lib/db/auth-schema");
  const { captainPasskeys } = await import("@/lib/db/passkey-schema");
  const { captainSessions } = await import("@/lib/db/captain-sessions-schema");
  const { db } = createTableStore([
    users,
    verificationTokens,
    captainPasskeys,
    captainSessions,
  ]);
  const run = async (fn: (tx: typeof db) => Promise<unknown>) => fn(db);
  return { withServiceDb: run, withServiceDbTransaction: run };
});

describe("Confirm with passkey", () => {
  passkeyConfirmCases();
});
