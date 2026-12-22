import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextApiRequest } from "next";
import { encode, getToken } from "next-auth/jwt";
import { describe, expect, it } from "vitest";

import {
  applySidVerdict,
  CAPTAIN_SECURITY_MAIL_CLEANUP_SQL,
  CAPTAIN_SESSION_CLEANUP_SQL,
  CAPTAIN_SESSION_COLUMNS,
  CAPTAIN_SESSION_LAST_SEEN_TOUCH_SQL,
  CAPTAIN_SESSION_STEPUP_CLEANUP_SQL,
  captainSessionColumnStoresIpOrRawUa,
  captainSessionWritesSkipped,
  classifySessionSid,
  deviceLabelFromUserAgent,
  formatSessionPlace,
  isBrandNewCaptainAccount,
  lastSeenTouchDue,
  looksLikeIp,
  NEW_ACCOUNT_SESSION_MAIL_GRACE_MS,
  parseVercelGeo,
  SESSION_LAST_SEEN_MIN_INTERVAL_MS,
  securityMailEligibleForCleanup,
  sessionCookieJar,
  sessionIdsToRevoke,
  sessionRowEligibleForCleanup,
  sessionsVisibleToViewer,
  shouldSendNewDeviceEmail,
  signInSessionMailFactsFromRow,
  signOutSessionToRevoke,
} from "./captain-session-shared";

const DAY = 24 * 60 * 60 * 1000;

describe("classifySessionSid", () => {
  it("allows a legacy token with no sid", () => {
    expect(classifySessionSid({ sid: undefined, lookup: "row_missing" })).toBe(
      "allow",
    );
    expect(classifySessionSid({ sid: "", lookup: "row_missing" })).toBe(
      "allow",
    );
  });

  it("rejects a revoked, missing, or non-uuid sid", () => {
    const sid = "11111111-1111-4111-8111-111111111111";
    expect(classifySessionSid({ sid, lookup: "row_revoked" })).toBe("reject");
    expect(classifySessionSid({ sid, lookup: "row_missing" })).toBe("reject");
    expect(classifySessionSid({ sid: "not-a-sid", lookup: "row_active" })).toBe(
      "reject",
    );
  });

  it("allows an active row and fails open on a lookup error", () => {
    const sid = "11111111-1111-4111-8111-111111111111";
    expect(classifySessionSid({ sid, lookup: "row_active" })).toBe("allow");
    expect(classifySessionSid({ sid, lookup: "error" })).toBe("fail_open");
  });

  it("clears sub when the verdict is reject", () => {
    const next = applySidVerdict(
      { sub: "user", sid: "bad", sidSeenAt: 1 },
      "reject",
    );
    expect(next.sub).toBeUndefined();
    expect(
      applySidVerdict({ sub: "user", sid: "bad" }, "reject").sidRejected,
    ).toBe(true);
    expect(next.sid).toBe("bad");
  });
});

describe("lastSeenTouchDue", () => {
  const now = 1_700_000_000_000;

  it("writes at most once per 5 minutes", () => {
    expect(SESSION_LAST_SEEN_MIN_INTERVAL_MS).toBe(5 * 60 * 1000);
    expect(lastSeenTouchDue(undefined, now)).toBe(true);
    expect(lastSeenTouchDue(Number.NaN, now)).toBe(true);
    expect(lastSeenTouchDue(now - 4 * 60 * 1000, now)).toBe(false);
    expect(lastSeenTouchDue(now - 5 * 60 * 1000, now)).toBe(true);
  });

  it("documents the SQL throttle predicate", () => {
    expect(CAPTAIN_SESSION_LAST_SEEN_TOUCH_SQL).toContain(
      "last_seen_at < now() - interval '5 minutes'",
    );
    expect(CAPTAIN_SESSION_LAST_SEEN_TOUCH_SQL).toContain("revoked_at IS NULL");
  });
});

describe("parseVercelGeo", () => {
  function headers(map: Record<string, string | undefined>) {
    return {
      get(name: string) {
        return map[name] ?? null;
      },
    };
  }

  it("reads only country and city and decodes the city", () => {
    expect(
      parseVercelGeo(
        headers({
          "x-vercel-ip-country": "de",
          "x-vercel-ip-city": "Berlin%20Mitte",
          "x-forwarded-for": "203.0.113.8",
          "x-real-ip": "203.0.113.8",
        }),
      ),
    ).toEqual({ country: "DE", city: "Berlin Mitte" });
  });

  it("turns plus signs into spaces", () => {
    expect(
      parseVercelGeo(
        headers({
          "x-vercel-ip-country": "US",
          "x-vercel-ip-city": "New+York",
        }),
      ).city,
    ).toBe("New York");
  });

  it("drops missing headers, unknown country codes, and IP-shaped cities", () => {
    expect(parseVercelGeo(headers({})).country).toBeNull();
    expect(parseVercelGeo(headers({})).city).toBeNull();
    expect(
      parseVercelGeo(headers({ "x-vercel-ip-country": "XX" })).country,
    ).toBeNull();
    expect(
      parseVercelGeo(headers({ "x-vercel-ip-country": "T1" })).country,
    ).toBeNull();
    expect(
      parseVercelGeo(headers({ "x-vercel-ip-city": "203.0.113.9" })).city,
    ).toBeNull();
    expect(
      parseVercelGeo(headers({ "x-vercel-ip-city": "2001:db8::1" })).city,
    ).toBeNull();
  });

  it("does not treat a city name as an IP", () => {
    expect(looksLikeIp("Berlin")).toBe(false);
    expect(looksLikeIp("203.0.113.9")).toBe(true);
  });
});

describe("deviceLabelFromUserAgent", () => {
  it("parses browser and OS and drops the raw string", () => {
    const secret = "WestaraTokenXYZ999";
    const label = deviceLabelFromUserAgent(
      `Mozilla/5.0 (${secret}) Macintosh Mac OS X 10_15_7 Chrome/120.0`,
    );
    expect(label).toBe("Chrome · macOS");
    expect(label).not.toContain(secret);
  });

  it("prefers Edge, Opera, Samsung, Firefox iOS, and CriOS over generic Chrome", () => {
    expect(deviceLabelFromUserAgent("Mozilla Chrome/120 Edg/120 Windows")).toBe(
      "Edge · Windows",
    );
    expect(deviceLabelFromUserAgent("Mozilla OPR/90 Windows")).toBe(
      "Opera · Windows",
    );
    expect(
      deviceLabelFromUserAgent("Mozilla SamsungBrowser/20 Android Chrome"),
    ).toBe("Samsung Internet · Android");
    expect(deviceLabelFromUserAgent("Mozilla FxiOS/120 iPhone")).toBe(
      "Firefox · iOS",
    );
    expect(deviceLabelFromUserAgent("Mozilla CriOS/120 iPhone")).toBe(
      "Chrome · iOS",
    );
    expect(deviceLabelFromUserAgent("Mozilla Chrome/120 CrOS")).toBe(
      "Chrome · ChromeOS",
    );
    expect(deviceLabelFromUserAgent("Mozilla Safari/605 Macintosh")).toBe(
      "Safari · macOS",
    );
    expect(deviceLabelFromUserAgent("Mozilla Chrome/120 Linux")).toBe(
      "Chrome · Linux",
    );
  });

  it("uses Unknown device when the agent is empty or unrecognized", () => {
    expect(deviceLabelFromUserAgent("")).toBe("Unknown device");
    expect(deviceLabelFromUserAgent(null)).toBe("Unknown device");
    expect(deviceLabelFromUserAgent("curl/8.0")).toBe("Unknown device");
  });
});

describe("formatSessionPlace", () => {
  it("formats city and country, country only, or the unknown label", () => {
    expect(
      formatSessionPlace({
        city: "Berlin",
        country: "DE",
        unknownLabel: "Unbekannter Ort",
      }),
    ).toBe("Berlin, DE");
    expect(
      formatSessionPlace({
        city: null,
        country: "DE",
        unknownLabel: "Unbekannter Ort",
      }),
    ).toBe("DE");
    expect(
      formatSessionPlace({
        city: null,
        country: null,
        unknownLabel: "Unbekannter Ort",
      }),
    ).toBe("Unbekannter Ort");
  });
});

describe("new device email and preview skip", () => {
  it("skips the first sign-in, a known pair, and preview or demo", () => {
    expect(
      shouldSendNewDeviceEmail({
        priorSessionCount: 0,
        knownDeviceCountry: false,
        skip: false,
      }),
    ).toBe(false);
    expect(
      shouldSendNewDeviceEmail({
        priorSessionCount: 0,
        knownDeviceCountry: false,
        skip: false,
        accountIsNew: false,
      }),
    ).toBe(true);
    expect(
      shouldSendNewDeviceEmail({
        priorSessionCount: 0,
        knownDeviceCountry: true,
        skip: false,
        accountIsNew: false,
      }),
    ).toBe(false);
    expect(
      shouldSendNewDeviceEmail({
        priorSessionCount: 2,
        knownDeviceCountry: true,
        skip: false,
      }),
    ).toBe(false);
    expect(
      shouldSendNewDeviceEmail({
        priorSessionCount: 2,
        knownDeviceCountry: false,
        skip: false,
      }),
    ).toBe(true);
    expect(
      shouldSendNewDeviceEmail({
        priorSessionCount: 2,
        knownDeviceCountry: false,
        skip: true,
      }),
    ).toBe(false);
    expect(captainSessionWritesSkipped({ preview: true, demo: false })).toBe(
      true,
    );
    expect(captainSessionWritesSkipped({ preview: false, demo: true })).toBe(
      true,
    );
    const created = new Date("2026-01-02T03:04:05.000Z");
    expect(
      signInSessionMailFactsFromRow({
        created_at: created,
        prior: 4,
        known: true,
      }),
    ).toEqual({
      createdAt: created,
      priorSessionCount: 4,
      knownDeviceCountry: true,
    });
    expect(
      signInSessionMailFactsFromRow({
        created_at: "2026-01-02T03:04:05.000Z",
        prior: "2",
        known: "t",
      }),
    ).toEqual({
      createdAt: new Date("2026-01-02T03:04:05.000Z"),
      priorSessionCount: 2,
      knownDeviceCountry: true,
    });
    expect(
      signInSessionMailFactsFromRow({
        created_at: null,
        prior: null,
        known: "f",
      }),
    ).toEqual({
      createdAt: null,
      priorSessionCount: 0,
      knownDeviceCountry: false,
    });
    const now = new Date("2026-10-04T12:00:00Z");
    expect(isBrandNewCaptainAccount(null, now)).toBe(true);
    expect(
      isBrandNewCaptainAccount(new Date(now.getTime() - 60_000), now),
    ).toBe(true);
    expect(
      isBrandNewCaptainAccount(
        new Date(now.getTime() - NEW_ACCOUNT_SESSION_MAIL_GRACE_MS - 1),
        now,
      ),
    ).toBe(false);
    expect(
      signOutSessionToRevoke({
        sub: "11111111-1111-4111-8111-111111111111",
        sid: "22222222-2222-4222-8222-222222222222",
      }),
    ).toEqual({
      userId: "11111111-1111-4111-8111-111111111111",
      sid: "22222222-2222-4222-8222-222222222222",
    });
    expect(signOutSessionToRevoke({ sub: "not-a-user", sid: "nope" })).toBe(
      null,
    );
    expect(captainSessionWritesSkipped({ preview: false, demo: false })).toBe(
      false,
    );
  });
});

describe("sessionCookieJar", () => {
  it("keeps the session cookie and its chunks for getToken", async () => {
    const secret = "test-secret-test-secret-test-secret-32";
    const name = "next-auth.session-token";
    const sid = "22222222-2222-4222-8222-222222222222";
    const encoded = await encode({
      token: {
        sub: "11111111-1111-4111-8111-111111111111",
        sid,
      },
      secret,
      maxAge: 60,
    });
    const jar = sessionCookieJar(
      [
        { name: "other", value: "nope" },
        { name, value: encoded },
        { name: `${name}.0`, value: "chunk" },
      ],
      name,
    );
    expect(jar).toEqual({ [name]: encoded, [`${name}.0`]: "chunk" });
    const token = await getToken({
      req: {
        cookies: { [name]: encoded },
        headers: {},
      } as unknown as NextApiRequest,
      secret,
      secureCookie: false,
      cookieName: name,
    });
    expect(token?.sid).toBe(sid);
    const headerOnly = await getToken({
      req: {
        headers: { cookie: `${name}=${encoded}` },
      } as unknown as NextApiRequest,
      secret,
      secureCookie: false,
      cookieName: name,
    });
    expect(headerOnly).toBeNull();
  });
});

describe("session visibility", () => {
  const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const member = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const rows = [
    { id: "1", userId: owner },
    { id: "2", userId: member },
    { id: "3", userId: owner },
  ];

  it("shows a family owner only their own sessions", () => {
    expect(sessionsVisibleToViewer(rows, owner).map((row) => row.id)).toEqual([
      "1",
      "3",
    ]);
    expect(sessionsVisibleToViewer(rows, member).map((row) => row.id)).toEqual([
      "2",
    ]);
  });

  it("keeps the current device when revoking others", () => {
    expect(sessionIdsToRevoke(rows, owner, "1")).toEqual(["3"]);
    expect(sessionIdsToRevoke(rows, owner, null)).toEqual(["1", "3"]);
  });
});

describe("cleanup", () => {
  const now = new Date("2026-10-04T00:00:00.000Z");
  const cutoff = new Date(now.getTime() - 30 * DAY);

  it("keeps a recent revoke even when last seen is older than 30 days", () => {
    expect(
      sessionRowEligibleForCleanup(
        {
          revokedAt: new Date(now.getTime() - DAY),
          lastSeenAt: new Date(now.getTime() - 31 * DAY),
        },
        cutoff,
      ),
    ).toBe(false);
    expect(
      sessionRowEligibleForCleanup(
        {
          revokedAt: new Date(now.getTime() - 31 * DAY),
          lastSeenAt: new Date(now.getTime() - 40 * DAY),
        },
        cutoff,
      ),
    ).toBe(true);
    expect(
      sessionRowEligibleForCleanup(
        { revokedAt: null, lastSeenAt: new Date(now.getTime() - 31 * DAY) },
        cutoff,
      ),
    ).toBe(true);
    expect(
      sessionRowEligibleForCleanup(
        { revokedAt: null, lastSeenAt: new Date(now.getTime() - DAY) },
        cutoff,
      ),
    ).toBe(false);
  });

  it("deletes security-mail records after 90 days", () => {
    const mailCutoff = new Date(now.getTime() - 90 * DAY);
    expect(
      securityMailEligibleForCleanup(
        new Date(now.getTime() - 91 * DAY),
        mailCutoff,
      ),
    ).toBe(true);
    expect(
      securityMailEligibleForCleanup(
        new Date(now.getTime() - 10 * DAY),
        mailCutoff,
      ),
    ).toBe(false);
  });

  it("uses the documented delete statements", () => {
    expect(CAPTAIN_SESSION_CLEANUP_SQL).toBe(
      "DELETE FROM captain_sessions WHERE (revoked_at IS NOT NULL AND revoked_at < $1) OR (revoked_at IS NULL AND last_seen_at < $1)",
    );
    expect(CAPTAIN_SECURITY_MAIL_CLEANUP_SQL).toContain("sent_at < $1");
    expect(CAPTAIN_SESSION_STEPUP_CLEANUP_SQL).toContain("expires_at < $1");
    expect(CAPTAIN_SESSION_STEPUP_CLEANUP_SQL).toContain("used_at IS NOT NULL");
  });
});

describe("stored fields", () => {
  it("does not store an IP or a raw user agent", () => {
    for (const column of CAPTAIN_SESSION_COLUMNS) {
      expect(captainSessionColumnStoresIpOrRawUa(column)).toBe(false);
    }
    const migration = readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "../../db/migrations/0142_captain_sessions.sql",
      ),
      "utf8",
    );
    expect(migration.toLowerCase()).not.toContain("ip_hash");
    expect(migration.toLowerCase()).not.toContain("user_agent");
    expect(migration.toLowerCase()).not.toContain("inet");
    expect(migration).toContain("ON DELETE cascade");
    expect(migration).toContain("0140 and 0141");
    expect(migration).not.toContain("household_id");
  });
});
