import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

function read(relative: string): string {
  return readFileSync(path.join(root, relative), "utf8");
}

const FEATURE_FILES = [
  "lib/auth/captain-session-shared.ts",
  "lib/auth/captain-session-status.ts",
  "lib/auth/captain-sessions.ts",
  "lib/auth/captain-session-cleanup.ts",
  "lib/auth/captain-session-cookie.ts",
  "app/api/settings/sessions/route.ts",
  "app/api/settings/sessions/[id]/revoke/route.ts",
  "app/api/settings/sessions/revoke-others/route.ts",
];

describe("active session wiring", () => {
  const joined = FEATURE_FILES.map((file) => read(file)).join("\n");

  it("does not read an IP or store a raw user agent", () => {
    const stripped = joined
      .replaceAll("x-vercel-ip-country", "")
      .replaceAll("x-vercel-ip-city", "");
    expect(stripped).not.toMatch(/x-vercel-ip\b/);
    expect(joined).not.toMatch(/x-forwarded-for|x-real-ip|getClientIp/);
    expect(joined).not.toMatch(/addBreadcrumb/);
    const schema = read("lib/db/captain-sessions-schema.ts");
    expect(schema).not.toMatch(/userAgent|ipHash|rawUserAgent|ip_hash/);
    expect(joined).toContain('get("user-agent")');
    expect(joined).toContain("x-vercel-ip-country");
    expect(joined).toContain("x-vercel-ip-city");
  });

  it("lists sessions for the token subject only", () => {
    const list = read("app/api/settings/sessions/route.ts");
    expect(list).toContain("getApiUserId");
    expect(list).not.toContain("searchParams");
    expect(list).not.toMatch(/userId\s*=\s*url/);
    const sessions = read("lib/auth/captain-sessions.ts");
    expect(sessions).toContain("sessionsVisibleToViewer");
    expect(sessions).toContain("eq(captainSessions.userId, userId)");
    expect(sessions).toContain("ne(captainSessions.id, input.keepSid)");
  });

  it("puts sid on the existing JWT and checks it in the proxy", () => {
    const config = read("lib/auth/config.ts");
    expect(config).toContain("attachCaptainSessionOnSignIn");
    expect(config).toContain("revokeCaptainSessionOnSignOut");
    expect(config).toContain("async signOut");
    expect(config).toContain("enforceCaptainSessionJwt");
    const proxy = read("proxy.ts");
    expect(proxy).toContain("readCaptainSessionSidStatus");
    expect(proxy).toContain("classifySessionSid");
    const cookie = read("lib/auth/captain-session-cookie.ts");
    expect(cookie).toContain("__Secure-next-auth.session-token");
    expect(cookie).toContain("next-auth.session-token");
    expect(cookie).not.toContain("captain_sid");
  });

  it("reissues the current cookie before the token version bump", () => {
    const route = read("app/api/settings/sessions/revoke-others/route.ts");
    const body = route.slice(route.indexOf("export async function POST"));
    expect(body).toContain("readCurrentSessionToken");
    const reissue = body.indexOf("writeReissuedSessionCookie");
    const bump = body.indexOf("revokeOtherCaptainSessions");
    expect(reissue).toBeGreaterThan(-1);
    expect(bump).toBeGreaterThan(reissue);
    const sessions = read("lib/auth/captain-sessions.ts");
    expect(sessions).toContain("reissueUntil: revokeOthersReissueUntil(now)");
  });

  it("exports session rows and runs the cleanup cron", () => {
    const dataExport = read("lib/captain/core/data-export.ts");
    expect(dataExport).toContain("deviceLabel: captainSessions.deviceLabel");
    expect(dataExport).toContain("sessions: sessionRows");
    expect(dataExport).not.toContain("userAgent");
    const cron = read("lib/cron-auth.ts");
    expect(cron).toContain("/api/auth/sessions-cleanup-cron");
    const vercel = read("vercel.json");
    expect(vercel).toContain('"schedule": "30 4 * * *"');
    const cleanup = read("lib/auth/captain-session-cleanup.ts");
    expect(cleanup).toContain("CAPTAIN_SESSION_CLEANUP_SQL");
    expect(cleanup).toContain("CAPTAIN_SECURITY_MAIL_CLEANUP_SQL");
    expect(cleanup).toContain("isNull(captainSessions.revokedAt)");
    expect(cleanup).toContain("isNotNull(captainSessions.revokedAt)");
  });

  it("throttles sign-out of other devices per user, without an IP key", () => {
    const throttle = read("lib/auth/throttle.ts");
    expect(throttle).toContain(
      "session_revoke_others: { max: 10, windowMs: 15 * 60_000 }",
    );
    const route = read("app/api/settings/sessions/revoke-others/route.ts");
    expect(route).toContain(
      'assertWithinAuthRateLimit("session_revoke_others", userId)',
    );
    expect(route).not.toContain("getClientIp");
  });

  it("signs out other devices with the session alone, like one device", () => {
    const route = read("app/api/settings/sessions/revoke-others/route.ts");
    expect(route).toContain("getApiUserId");
    expect(route).not.toMatch(/password|totp|StepUp|request\.json/i);
    const ui = read("components/captain/settings/active-sessions-settings.tsx");
    expect(ui).toContain("CaptainConfirmDialog");
    expect(ui).not.toMatch(
      /type="password"|one-time-code|revoke-others\/email/,
    );
    for (const gone of [
      "lib/auth/captain-session-stepup.ts",
      "app/api/settings/sessions/revoke-others/email/route.ts",
      "app/api/settings/sessions/revoke-others/confirm/route.ts",
      "app/(captain)/settings/sessions/confirm/page.tsx",
    ]) {
      expect(() => read(gone)).toThrow();
    }
  });
});
