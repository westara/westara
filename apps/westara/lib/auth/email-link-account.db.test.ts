/**
 * A password set before anyone proved the mailbox must not survive the first
 * emailed link. Skips when DATABASE_URL is unset. Synthetic captain only.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { dropUnprovenPassword } from "@/lib/auth/email-link-account";
import { hashPassword } from "@/lib/auth/password";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";

const mode = vi.hoisted(() => ({ saas: true }));
vi.mock("@/lib/deployment/mode", async (original) => ({
  ...(await original<typeof import("@/lib/deployment/mode")>()),
  isSaaS: () => mode.saas,
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("dropUnprovenPassword", () => {
  const ids: string[] = [];

  async function account(input: { verified: boolean; password: boolean }) {
    const email = `vitest-link-${randomUUID()}@example.com`;
    const passwordHash = input.password
      ? await hashPassword("vitest-pass-1234")
      : null;
    const [row] = await withServiceDb((db) =>
      db
        .insert(users)
        .values({
          email,
          passwordHash,
          emailVerified: input.verified ? new Date() : null,
        })
        .returning({ id: users.id, tokenVersion: users.tokenVersion }),
    );
    if (!row) throw new Error("expected a row");
    ids.push(row.id);
    return { ...row, email };
  }

  async function read(id: string) {
    const [row] = await withServiceDb((db) =>
      db
        .select({
          passwordHash: users.passwordHash,
          tokenVersion: users.tokenVersion,
        })
        .from(users)
        .where(eq(users.id, id)),
    );
    return row;
  }

  afterEach(() => {
    mode.saas = true;
  });
  afterAll(async () => {
    if (ids.length === 0) return;
    await withServiceDb((db) => db.delete(users).where(inArray(users.id, ids)));
  });

  it("drops it and ends sessions that password opened", async () => {
    const user = await account({ verified: false, password: true });
    expect(await dropUnprovenPassword(` ${user.email.toUpperCase()} `)).toBe(
      true,
    );
    const after = await read(user.id);
    expect(after?.passwordHash).toBeNull();
    expect(after?.tokenVersion).toBe((user.tokenVersion ?? 0) + 1);
  });

  it("keeps the password of a proven mailbox", async () => {
    const user = await account({ verified: true, password: true });
    expect(await dropUnprovenPassword(user.email)).toBe(false);
    expect((await read(user.id))?.passwordHash).toBeTruthy();
    expect((await read(user.id))?.tokenVersion).toBe(user.tokenVersion);
  });

  it("does nothing without a password, an account, or an address", async () => {
    const user = await account({ verified: false, password: false });
    expect(await dropUnprovenPassword(user.email)).toBe(false);
    expect(await dropUnprovenPassword("nobody@example.com")).toBe(false);
    expect(await dropUnprovenPassword("  ")).toBe(false);
  });

  it("keeps it when self-hosted, where no address needs proof", async () => {
    mode.saas = false;
    const user = await account({ verified: false, password: true });
    expect(await dropUnprovenPassword(user.email)).toBe(false);
    expect((await read(user.id))?.passwordHash).toBeTruthy();
  });
});
