import { describe, expect, it } from "vitest";

import {
  DISABLED_PASSWORD_HASH_PREFIX,
  disabledPasswordHash,
  enabledPasswordHash,
  isDisabledPasswordHash,
} from "@/lib/auth/account-disabled-shared";
import { hashPassword, verifyPasswordSafe } from "@/lib/auth/password";

const PASSWORD = "Quiet-Harbour-4417";

describe("disabled password hash marker", () => {
  it("round-trips a real hash and a missing one", () => {
    const hash = `$2b$04$${"a".repeat(53)}`;
    const off = disabledPasswordHash(hash);
    expect(off).toBe(`${DISABLED_PASSWORD_HASH_PREFIX}${hash}`);
    expect(isDisabledPasswordHash(off)).toBe(true);
    expect(disabledPasswordHash(off)).toBe(off);
    expect(enabledPasswordHash(off)).toBe(hash);
    expect(enabledPasswordHash(hash)).toBe(hash);
    expect(enabledPasswordHash(disabledPasswordHash(null))).toBeNull();
    expect(isDisabledPasswordHash(null)).toBe(false);
    expect(isDisabledPasswordHash(hash)).toBe(false);
  });

  it("a disabled login never matches; enabling restores the old password", async () => {
    const hash = await hashPassword(PASSWORD);
    await expect(verifyPasswordSafe(PASSWORD, hash)).resolves.toBe(true);
    const off = disabledPasswordHash(hash);
    await expect(verifyPasswordSafe(PASSWORD, off)).resolves.toBe(false);
    await expect(
      verifyPasswordSafe(PASSWORD, enabledPasswordHash(off)),
    ).resolves.toBe(true);
  });
});
