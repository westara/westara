/**
 * Downgrade lock-in for captain 2FA (spec 2fa-all-plans, 2026-10-01).
 *
 * The `two_factor` entitlement gates ENROLMENT only (setup + confirm). Once
 * `captain_totp.enabled_at` is set, the sign-in code step, recovery codes,
 * step-up, regenerate and disable must keep working on any plan: Family →
 * Solo/Free, trial → Free, an invitee losing a Family seat, or an ops
 * override that turns `two_factor` off.
 *
 * Runs the REAL `lib/auth/two-factor.ts` + `two-factor-recovery.ts` (real
 * TOTP, real AES-GCM sealing, real bcrypt recovery hashes). Only I/O is
 * stubbed: the DB (in-memory fake), the token-version cache, the rate-limit
 * store and the session-grant store. Entitlement resolution returns a
 * downgraded snapshot with `two_factor: false` and is a spy: if any of these
 * paths starts consulting the plan, verification fails or the spy fires.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { generateSecret, generateSync } from "otplib";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.INTEGRATION_SECRETS_KEY = randomBytesBase64();
  function randomBytesBase64() {
    // 32 bytes, base64 — same shape as `openssl rand -base64 32`.
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    return Buffer.from(bytes).toString("base64");
  }
});

// ── In-memory DB (only I/O stub for the lib layer) ──────────────────────────
type Row = Record<string, unknown>;
const store = new Map<unknown, Row[]>();
const getEntitlementsForUser = vi.fn();
const getApiUserId = vi.fn();

function paramValues(node: unknown, out: unknown[] = []): unknown[] {
  if (!node || typeof node !== "object") return out;
  const n = node as Record<string, unknown>;
  if (n.constructor?.name === "Param" && "value" in n) out.push(n.value);
  if (Array.isArray(n.queryChunks)) {
    for (const c of n.queryChunks) paramValues(c, out);
  }
  if (Array.isArray(node)) for (const c of node) paramValues(c, out);
  return out;
}

function project(rows: Row[], fields?: Record<string, unknown>): Row[] {
  if (!fields) return rows.map((r) => ({ ...r }));
  return rows.map((r) =>
    Object.fromEntries(Object.keys(fields).map((k) => [k, r[k]])),
  );
}

function rowsFor(table: unknown): Row[] {
  if (!store.has(table)) store.set(table, []);
  return store.get(table) as Row[];
}

/** Narrow by `id` params when the WHERE names one (recovery-code claim). */
function matching(table: unknown, where: unknown): Row[] {
  const rows = rowsFor(table);
  const params = paramValues(where);
  const byId = rows.filter((r) => r.id !== undefined && params.includes(r.id));
  const base = byId.length > 0 ? byId : rows;
  // Recovery codes: unused-only filters are always paired with isNull(usedAt).
  return base.filter((r) => !("usedAt" in r) || r.usedAt === null);
}

function thenable<T>(run: () => T, extra: Record<string, unknown> = {}) {
  return {
    ...extra,
    // biome-ignore lint/suspicious/noThenProperty: drizzle builders are thenables
    then: (ok: (v: T) => unknown, err?: (e: unknown) => unknown) =>
      Promise.resolve().then(run).then(ok, err),
  };
}

const fakeDb = {
  select: (fields?: Record<string, unknown>) => ({
    from: (table: unknown) => ({
      where: (where: unknown) =>
        thenable(() => project(matching(table, where), fields), {
          limit: (n: number) =>
            Promise.resolve(
              project(matching(table, where), fields).slice(0, n),
            ),
        }),
    }),
  }),
  insert: (table: unknown) => ({
    values: (values: Row) =>
      thenable(() => {
        rowsFor(table).push({ id: randomUUID(), usedAt: null, ...values });
      }),
  }),
  update: (table: unknown) => ({
    set: (values: Row) => ({
      where: (where: unknown) => {
        const apply = () => {
          const hit = matching(table, where);
          for (const r of hit) {
            for (const [k, v] of Object.entries(values)) {
              if (v && typeof v === "object" && "queryChunks" in v) continue;
              r[k] = v;
            }
          }
          return hit;
        };
        return thenable(apply, {
          returning: (fields?: Record<string, unknown>) =>
            Promise.resolve(project(apply(), fields)),
        });
      },
    }),
  }),
  delete: (table: unknown) => ({
    where: (_where: unknown) =>
      thenable(() => {
        store.set(table, []);
      }),
  }),
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: typeof fakeDb) => unknown) => fn(fakeDb),
  withServiceDbTransaction: async (fn: (db: typeof fakeDb) => unknown) =>
    fn(fakeDb),
}));
vi.mock("@/lib/auth/token-version", () => ({
  invalidateUserTokenVersionCache: () => {},
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForUser: (userId: string) => getEntitlementsForUser(userId),
  getEntitlementsForHousehold: (householdId: string) =>
    getEntitlementsForUser(householdId),
}));
// Route-level I/O (rate-limit store, session-grant store, session cookie).
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: (opts?: unknown) => getApiUserId(opts),
}));
vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: () =>
    Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/auth/two-factor-throttle", () => ({
  assertWithinCaptainTwoFactorRateLimit: async () => {},
  CaptainTwoFactorRateLimitError: class extends Error {},
  captainTwoFactorRetryAfterMinutes: () => 1,
  clearCaptainTwoFactorAttempts: async () => {},
  recordCaptainTwoFactorAttempt: async () => {},
}));
vi.mock("@/lib/auth/two-factor-session-grant-server", () => ({
  mintCaptainTwoFactorSessionGrant: async () => "grant-token",
}));

import { POST as disablePost } from "@/app/api/settings/two-factor/disable/route";
import { POST as verifyPost } from "@/app/api/two-factor/verify/route";
import {
  assertCaptainTwoFactorProof,
  disableCaptainTwoFactor,
  getCaptainTwoFactorStatus,
  regenerateCaptainRecoveryCodes,
  verifyCaptainTwoFactorLogin,
  verifyCaptainTwoFactorLoginRecovery,
} from "@/lib/auth/two-factor";
import { createCaptainRecoveryCodesForUser } from "@/lib/auth/two-factor-recovery";
import { captainTwoFactorJwtClaimsFromStatus } from "@/lib/auth/two-factor-shared";
import { encryptIntegrationSecret } from "@/lib/crypto/integration-secrets-core";
import {
  captainTotp,
  captainTotpRecoveryCodes,
} from "@/lib/db/two-factor-schema";
import { mergeEntitlements } from "@/lib/entitlements/merge-shared";

const USER = "downgraded-captain";
const appRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

let secret = "";
let recoveryCodes: string[] = [];

function totp(): string {
  return generateSync({ secret });
}

function jsonPost(url: string, body: unknown) {
  return new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(async () => {
  vi.clearAllMocks();
  store.clear();
  getApiUserId.mockResolvedValue(USER);
  // Enrolled on Family, now on Free with an ops override on top.
  getEntitlementsForUser.mockResolvedValue(
    mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
      overrides: { two_factor: false },
    }),
  );
  secret = generateSecret();
  rowsFor(captainTotp).push({
    userId: USER,
    secretEnc: encryptIntegrationSecret(secret),
    enabledAt: new Date("2026-09-20T08:00:00Z"),
  });
  recoveryCodes = await createCaptainRecoveryCodesForUser(USER);
  expect(rowsFor(captainTotpRecoveryCodes)).toHaveLength(recoveryCodes.length);
  expect(String(rowsFor(captainTotp)[0]?.secretEnc)).toMatch(/^enc:v1:/);
});

describe("captain 2FA after a downgrade (real lib, plan no longer entitled)", () => {
  it("still challenges at sign-in: enrolled → JWT not satisfied", async () => {
    expect(await getCaptainTwoFactorStatus(USER)).toBe("enabled");
    expect(captainTwoFactorJwtClaimsFromStatus(true)).toEqual({
      twoFactorEnabled: true,
      twoFactorSatisfied: false,
    });
  });

  it("verifies the authenticator code at sign-in", async () => {
    expect(
      await verifyCaptainTwoFactorLogin({ userId: USER, code: totp() }),
    ).toBe(true);
    const wrong = String((Number(totp()) + 500_000) % 1_000_000).padStart(
      6,
      "0",
    );
    expect(
      await verifyCaptainTwoFactorLogin({ userId: USER, code: wrong }),
    ).toBe(false);
    expect(getEntitlementsForUser).not.toHaveBeenCalled();
  });

  it("accepts each recovery code once at sign-in", async () => {
    const code = recoveryCodes[0] as string;
    expect(
      await verifyCaptainTwoFactorLoginRecovery({ userId: USER, code }),
    ).toBe(true);
    expect(
      await verifyCaptainTwoFactorLoginRecovery({ userId: USER, code }),
    ).toBe(false);
    expect(getEntitlementsForUser).not.toHaveBeenCalled();
  });

  it("allows step-up with TOTP or a recovery code", async () => {
    await expect(
      assertCaptainTwoFactorProof({ userId: USER, code: totp() }),
    ).resolves.toBeUndefined();
    await expect(
      assertCaptainTwoFactorProof({
        userId: USER,
        code: recoveryCodes[1] as string,
        recovery: true,
      }),
    ).resolves.toBeUndefined();
    expect(getEntitlementsForUser).not.toHaveBeenCalled();
  });

  it("regenerates recovery codes with a live TOTP", async () => {
    const result = await regenerateCaptainRecoveryCodes({
      userId: USER,
      code: totp(),
    });
    expect(result.ok).toBe(true);
    expect(getEntitlementsForUser).not.toHaveBeenCalled();
  });

  it("disables 2FA with a TOTP", async () => {
    expect(await disableCaptainTwoFactor({ userId: USER, code: totp() })).toBe(
      true,
    );
    expect(await getCaptainTwoFactorStatus(USER)).toBe("disabled");
    expect(rowsFor(captainTotpRecoveryCodes)).toHaveLength(0);
    expect(getEntitlementsForUser).not.toHaveBeenCalled();
  });

  it("disables 2FA with a recovery code", async () => {
    expect(
      await disableCaptainTwoFactor({
        userId: USER,
        code: recoveryCodes[2] as string,
        recovery: true,
      }),
    ).toBe(true);
    expect(await getCaptainTwoFactorStatus(USER)).toBe("disabled");
    expect(getEntitlementsForUser).not.toHaveBeenCalled();
  });

  it("routes: verify (TOTP + recovery) and disable work end-to-end", async () => {
    const verify = await verifyPost(
      jsonPost("/api/two-factor/verify", { code: totp() }),
    );
    expect(verify.status).toBe(200);
    const recovery = await verifyPost(
      jsonPost("/api/two-factor/verify", {
        code: recoveryCodes[3],
        recovery: true,
      }),
    );
    expect(recovery.status).toBe(200);
    const disable = await disablePost(
      jsonPost("/api/settings/two-factor/disable", { code: totp() }),
    );
    expect(disable.status).toBe(200);
    expect(getEntitlementsForUser).not.toHaveBeenCalled();
  });

  it("keeps the sign-in challenge and proxy free of entitlement checks", () => {
    for (const rel of [
      "lib/auth/config.ts",
      "proxy.ts",
      "app/api/two-factor/verify/route.ts",
      "app/api/settings/two-factor/disable/route.ts",
      "app/api/settings/two-factor/recovery/regenerate/route.ts",
    ]) {
      const src = readFileSync(path.join(appRoot, rel), "utf8");
      expect(src, rel).not.toMatch(
        /userHasCaptainTwoFactorEntitlement|userHasFeature|lib\/entitlements/,
      );
    }
  });
});
