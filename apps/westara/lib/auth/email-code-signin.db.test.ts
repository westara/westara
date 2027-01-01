/**
 * From the six digits to a signed-in browser: the real code route, the real
 * NextAuth core and the real tables. Skips when DATABASE_URL is unset.
 */
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { eq, inArray, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import type { AuthOptions } from "next-auth";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const state = vi.hoisted(() => ({
  registration: true,
  cookies: new Map<string, string>(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => {
      const value = state.cookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
    getAll: () => [],
    set: () => undefined,
    delete: () => undefined,
  }),
}));
vi.mock("@/lib/deployment/registration", async (original) => ({
  ...(await original<typeof import("@/lib/deployment/registration")>()),
  resolveRegistrationEnabled: async () => state.registration,
}));

// NextAuth's own core, without its Next.js wrapper: that one reads
// next/headers in a way a test cannot stand in for.
vi.mock("next-auth", () => ({
  default: (options: AuthOptions) => async (req: Request) => {
    const url = new URL(req.url);
    // Not in the package's exports, so load the file itself.
    const load = createRequire(import.meta.url);
    const root = path.dirname(load.resolve("next-auth"));
    const { AuthHandler } = load(path.join(root, "core/index.js")) as {
      AuthHandler: (input: unknown) => Promise<{
        status?: number;
        redirect?: string;
        cookies?: { name: string; value: string }[];
      }>;
    };
    const answer = await AuthHandler({
      options,
      req: {
        method: req.method,
        headers: {},
        cookies: {},
        query: Object.fromEntries(url.searchParams),
        action: "callback",
        providerId: "email",
        origin: url.origin,
      },
    });
    const headers = new Headers();
    if (answer.redirect) headers.set("location", answer.redirect);
    for (const cookie of answer.cookies ?? []) {
      headers.append("set-cookie", `${cookie.name}=${cookie.value}`);
    }
    return new Response(null, {
      status: answer.redirect ? 302 : (answer.status ?? 200),
      headers,
    });
  },
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const ORIGIN = "https://app.example.com";
const RUN = `vitest-codeflow-${randomUUID()}`;

describe.skipIf(!hasDb)("signing in with the emailed code", () => {
  const emails: string[] = [];

  beforeAll(() => {
    vi.stubEnv("NEXTAUTH_SECRET", "vitest-email-code-secret");
    vi.stubEnv("NEXTAUTH_URL", ORIGIN);
  });
  beforeEach(() => {
    state.registration = true;
    state.cookies.clear();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    const { withServiceDb } = await import("@/lib/db");
    const { users, verificationTokens } = await import("@/lib/db/auth-schema");
    await withServiceDb((db) =>
      db
        .delete(verificationTokens)
        .where(sql`strpos(${verificationTokens.identifier}, ${RUN}) > 0`),
    );
    const { householdBilling, households } = await import("@/lib/db/schema");
    await withServiceDb(async (db) => {
      const ids = (
        await db
          .select({ id: users.id })
          .from(users)
          .where(inArray(users.email, emails))
      ).map((row) => row.id);
      if (ids.length === 0) return;
      const owned = db
        .select({ id: households.id })
        .from(households)
        .where(inArray(households.ownerId, ids));
      await db
        .delete(householdBilling)
        .where(inArray(householdBilling.householdId, owned));
      await db.delete(users).where(inArray(users.id, ids));
    });
  });

  async function enterCode(email: string) {
    const { EMAIL_CODE_BROWSER_COOKIE, emailCodeBrowserKey, issueEmailCode } =
      await import("@/lib/auth/email-code");
    const { POST } = await import("@/app/api/auth/email-code/route");
    const { GET } = await import("@/app/api/auth/[...nextauth]/route");
    const browserKey = emailCodeBrowserKey(undefined);
    state.cookies.set(EMAIL_CODE_BROWSER_COOKIE, browserKey);
    const code = await issueEmailCode({ email, browserKey });
    const res = await POST(
      new Request(`${ORIGIN}/api/auth/email-code`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, code, callbackUrl: "/onboarding" }),
      }),
    );
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    const open = () =>
      GET(new NextRequest(new URL(url, ORIGIN)), {
        params: Promise.resolve({ nextauth: ["callback", "email"] }),
      } as Parameters<typeof GET>[1]);
    return { first: await open(), open };
  }

  async function account(email: string) {
    const { withServiceDb } = await import("@/lib/db");
    const { users } = await import("@/lib/db/auth-schema");
    const [row] = await withServiceDb((db) =>
      db.select().from(users).where(eq(users.email, email)),
    );
    return row;
  }

  const signedIn = (res: Response) =>
    res.headers
      .getSetCookie()
      .some((value) => /session-token=[^;]{20,}/.test(value));

  it("opens a new account, signs the browser in, and only once", async () => {
    const email = `${RUN}-new@example.com`;
    emails.push(email);
    const { first, open } = await enterCode(email);
    expect(first.headers.get("location")).toBe(`${ORIGIN}/onboarding`);
    expect(signedIn(first)).toBe(true);
    expect((await account(email))?.emailVerified).toBeInstanceOf(Date);

    const again = await open();
    expect(signedIn(again)).toBe(false);
    expect(again.headers.get("location")).toContain("error=Verification");
  });

  it("does not open an account while registration is closed", async () => {
    const email = `${RUN}-closed@example.com`;
    emails.push(email);
    state.registration = false;
    const { first } = await enterCode(email);
    expect(signedIn(first)).toBe(false);
    expect(first.headers.get("location")).toMatch(/\/login\?error=/);
    expect(await account(email)).toBeUndefined();
  });
});
