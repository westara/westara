import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { planProductNotesOptIn } from "@/lib/captain/comms/email-notes-consent-shared";

import {
  buildEmailVerificationUrl,
  buildLoginAfterVerifyPath,
  buildLoginWithEmailPath,
  buildLoginWithEmailUrl,
  buildVerifyEmailPath,
  clearEmailVerifiedAck,
  consumedEmailVerificationIdentifier,
  isSafeDevVerifyPath,
  matchesEmailVerifiedAck,
  normalizeAuthEmailParam,
  normalizeSignInEmail,
  readDevVerifyPathFromStorage,
  readEmailVerifiedAck,
  shouldBackfillEmailVerifiedByLink,
  shouldExposeDevVerifyPath,
  VERIFY_TOKEN_TTL_MS,
  writeDevVerifyPathToStorage,
  writeEmailVerifiedAck,
} from "./email-verification-shared";

/** Minimal sessionStorage for node Vitest (storage helpers are browser-only). */
function installMemorySessionStorage() {
  const map = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, String(value));
    },
  };
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("window", { sessionStorage: storage });
}

describe("shouldBackfillEmailVerifiedByLink", () => {
  it("backfills only a consumed verification token for that address", () => {
    expect(consumedEmailVerificationIdentifier("  Ada@Example.com ")).toBe(
      "verified:ada@example.com",
    );
    expect(
      shouldBackfillEmailVerifiedByLink({
        emailVerifiedByLink: null,
        email: "Ada@Example.com",
        verificationTokenIdentifiers: ["verified:ada@example.com"],
      }),
    ).toBe(true);
    expect(
      shouldBackfillEmailVerifiedByLink({
        emailVerifiedByLink: false,
        email: "ada@example.com",
        verificationTokenIdentifiers: ["verified:ada@example.com"],
      }),
    ).toBe(true);
    expect(
      shouldBackfillEmailVerifiedByLink({
        emailVerifiedByLink: true,
        email: "ada@example.com",
        verificationTokenIdentifiers: ["verified:ada@example.com"],
      }),
    ).toBe(false);
  });

  it("does not treat another verification as a link click, so notes stay on DOI", () => {
    const email = "ada@example.com";
    expect(
      shouldBackfillEmailVerifiedByLink({
        emailVerifiedByLink: null,
        email,
        verificationTokenIdentifiers: [
          email,
          "google",
          "verified:someone-else@example.com",
        ],
      }),
    ).toBe(false);
    expect(
      planProductNotesOptIn({
        status: "none",
        account: { emailVerified: true, verifiedByLink: false },
      }),
    ).toEqual({
      action: "pending",
      method: null,
      sendConfirmMail: true,
      sendWelcome: false,
    });
  });

  it("matches the migration predicate", () => {
    const sql = readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "../../db/migrations/0143_email_verified_by_link_backfill.sql",
      ),
      "utf8",
    );
    expect(sql).toContain('u."email" = lower(u."email")');
    expect(sql).toContain("interval '24 hours'");
    expect(sql).toContain("IS DISTINCT FROM true");
    expect(sql).not.toMatch(/SET\s+"email_verified"/i);
    expect(sql).not.toContain("'verified:' || lower(u.\"email\")");

    const scope = readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "../../db/migrations/0148_email_verified_by_link_scope.sql",
      ),
      "utf8",
    );
    expect(scope).toContain('SET "email_verified_by_link" = NULL');
    expect(scope).toContain("interval '24 hours'");
    expect(scope).toContain('u."email" <> lower(u."email")');
  });
});

describe("VERIFY_TOKEN_TTL_MS", () => {
  it("is 24 hours", () => {
    expect(VERIFY_TOKEN_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });
});

describe("buildVerifyEmailPath", () => {
  it("includes normalized email", () => {
    expect(buildVerifyEmailPath("  Captain@Example.COM ")).toBe(
      "/verify-email?email=captain%40example.com",
    );
  });

  it("includes token when provided", () => {
    expect(buildVerifyEmailPath("a@b.co", { token: "abc123" })).toBe(
      "/verify-email?email=a%40b.co&token=abc123",
    );
  });

  it("returns bare path when email empty", () => {
    expect(buildVerifyEmailPath("")).toBe("/verify-email");
    expect(buildVerifyEmailPath("   ")).toBe("/verify-email");
  });
});

describe("buildLoginAfterVerifyPath", () => {
  it("prefills email and verified banner flag", () => {
    expect(buildLoginAfterVerifyPath("  User@Example.com ")).toBe(
      "/login?verified=1&email=user%40example.com",
    );
  });

  it("still sets verified when email empty", () => {
    expect(buildLoginAfterVerifyPath("")).toBe("/login?verified=1");
  });
});

describe("buildLoginWithEmailPath", () => {
  it("prefills a normalized email", () => {
    expect(buildLoginWithEmailPath("  User@Example.com ")).toBe(
      "/login?email=user%40example.com",
    );
  });

  it("returns bare login when email is empty", () => {
    expect(buildLoginWithEmailPath("")).toBe("/login");
    expect(buildLoginWithEmailPath("   ")).toBe("/login");
  });
});

describe("buildLoginWithEmailUrl", () => {
  it("builds an absolute sign-in URL", () => {
    expect(
      buildLoginWithEmailUrl("https://app.westara.io", "User@Westara.io"),
    ).toBe("https://app.westara.io/login?email=user%40westara.io");
  });
});

describe("buildEmailVerificationUrl", () => {
  it("builds absolute URL with email and token", () => {
    const url = buildEmailVerificationUrl(
      "https://app.westara.io",
      "User@Westara.io",
      "tok_raw",
    );
    expect(url).toBe(
      "https://app.westara.io/verify-email?email=user%40westara.io&token=tok_raw",
    );
  });
});

describe("shouldExposeDevVerifyPath", () => {
  it("is true only in development", () => {
    expect(shouldExposeDevVerifyPath("development")).toBe(true);
    expect(shouldExposeDevVerifyPath("production")).toBe(false);
    expect(shouldExposeDevVerifyPath("test")).toBe(false);
    expect(shouldExposeDevVerifyPath(undefined)).toBe(false);
  });
});

describe("isSafeDevVerifyPath", () => {
  const token = "a".repeat(64);

  it("accepts a well-formed relative verify path", () => {
    expect(
      isSafeDevVerifyPath(
        `/verify-email?email=user%40example.com&token=${token}`,
      ),
    ).toBe(true);
  });

  it("rejects open redirects and non-verify paths", () => {
    expect(isSafeDevVerifyPath("https://evil.test/verify-email")).toBe(false);
    expect(isSafeDevVerifyPath("//evil.test/verify-email")).toBe(false);
    expect(isSafeDevVerifyPath("/verify-email-evil")).toBe(false);
    expect(isSafeDevVerifyPath("/login?token=x")).toBe(false);
  });

  it("rejects missing or short tokens", () => {
    expect(isSafeDevVerifyPath("/verify-email?email=a%40b.co")).toBe(false);
    expect(
      isSafeDevVerifyPath("/verify-email?email=a%40b.co&token=tooshort"),
    ).toBe(false);
  });
});

describe("normalizeAuthEmailParam", () => {
  it("normalizes valid emails and drops junk", () => {
    expect(normalizeAuthEmailParam("  A@B.Co ")).toBe("a@b.co");
    expect(normalizeAuthEmailParam("not-an-email")).toBe("");
    expect(normalizeAuthEmailParam(null)).toBe("");
    expect(normalizeAuthEmailParam(`${"a".repeat(400)}@x.com`)).toBe("");
  });
});

describe("normalizeSignInEmail", () => {
  it("keeps what NextAuth accepts", () => {
    expect(normalizeSignInEmail("  Mia+Bank@Example.COM ")).toBe(
      "mia+bank@example.com",
    );
    expect(normalizeSignInEmail("mia@example.com,eve")).toBe("mia@example.com");
  });

  it.each([
    "email-change:11111111-1111-4111-8111-111111111111:eve@example.com",
    "code:mia@example.com:browser.x",
    "verified:mia@example.com",
    // Becomes a normal colon once it is stored.
    "verified\uFF1Amia@example.com",
    "mia@example.com:25",
    '"mia"@example.com',
    "mia@example",
    "mia@@example.com",
    "@example.com",
    "mia@",
    "",
    undefined,
  ])("refuses %j", (raw) => {
    expect(() => normalizeSignInEmail(raw)).toThrow();
  });
});

describe("sessionStorage helpers", () => {
  beforeEach(() => {
    installMemorySessionStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stores only safe dev verify paths", () => {
    const token = "b".repeat(64);
    const good = `/verify-email?email=dev%40example.com&token=${token}`;
    writeDevVerifyPathToStorage(good);
    expect(readDevVerifyPathFromStorage()).toBe(good);

    writeDevVerifyPathToStorage("/login?hack=1");
    expect(readDevVerifyPathFromStorage()).toBeNull();
  });

  it("acks verified email for same-tab pending revisit", () => {
    writeEmailVerifiedAck("Captain@Example.com");
    expect(readEmailVerifiedAck()).toBe("captain@example.com");
    expect(matchesEmailVerifiedAck("captain@example.com")).toBe(true);
    expect(matchesEmailVerifiedAck("other@example.com")).toBe(false);
  });

  it("clears verified ack so re-signup does not skip confirmation", () => {
    writeEmailVerifiedAck("captain@example.com");
    clearEmailVerifiedAck();
    expect(readEmailVerifiedAck()).toBeNull();
    expect(matchesEmailVerifiedAck("captain@example.com")).toBe(false);
  });
});
