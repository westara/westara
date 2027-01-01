/** The same cases against the real tables. Skips when DATABASE_URL is unset. */
import { describe } from "vitest";

import { passkeyConfirmCases } from "@/test/passkey-confirm-cases";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("Confirm with passkey, in Postgres", () => {
  passkeyConfirmCases();
});
