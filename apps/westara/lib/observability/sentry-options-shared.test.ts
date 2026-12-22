import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isLocalHostname,
  isSentryEnabled,
  resolveSentryDist,
  resolveSentryDsn,
  resolveSentryEnvironment,
  resolveSentryGitShaTag,
  resolveSentryRelease,
  resolveSentryTracesSampleRate,
  withLocalRequestEnvironment,
} from "./sentry-options-shared";

const keys = [
  "SENTRY_DSN",
  "NEXT_PUBLIC_SENTRY_DSN",
  "SENTRY_ENVIRONMENT",
  "NEXT_PUBLIC_SENTRY_ENVIRONMENT",
  "NEXT_PUBLIC_WESTARA_DEPLOY_ENV",
  "VERCEL_ENV",
  "NODE_ENV",
  "CI",
  "E2E_SKIP_RATE_LIMITS",
  "SENTRY_TRACES_SAMPLE_RATE",
  "VERCEL_GIT_COMMIT_SHA",
  "NEXT_PUBLIC_WESTARA_GIT_COMMIT",
] as const;

const snapshot: Partial<Record<(typeof keys)[number], string | undefined>> = {};

// `NODE_ENV` is typed read-only on `process.env`; the tests still need to flip it.
const env = process.env as Record<string, string | undefined>;

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of keys) {
    if (key in snapshot) {
      const v = snapshot[key];
      if (v === undefined) delete env[key];
      else env[key] = v;
      delete snapshot[key];
    }
  }
});

function setEnv(key: (typeof keys)[number], value: string | undefined) {
  if (!(key in snapshot)) snapshot[key] = env[key];
  if (value === undefined) delete env[key];
  else env[key] = value;
}

describe("sentry-options-shared", () => {
  it("prefers SENTRY_DSN over public DSN", () => {
    setEnv("SENTRY_DSN", "https://a@o.ingest.sentry.io/1");
    setEnv("NEXT_PUBLIC_SENTRY_DSN", "https://b@o.ingest.sentry.io/2");
    expect(resolveSentryDsn()).toBe("https://a@o.ingest.sentry.io/1");
    expect(isSentryEnabled()).toBe(true);
  });

  it("falls back to NEXT_PUBLIC_SENTRY_DSN", () => {
    setEnv("SENTRY_DSN", undefined);
    setEnv("NEXT_PUBLIC_SENTRY_DSN", "https://pub@o.ingest.sentry.io/9");
    expect(resolveSentryDsn()).toBe("https://pub@o.ingest.sentry.io/9");
  });

  it("is disabled when no DSN", () => {
    setEnv("SENTRY_DSN", undefined);
    setEnv("NEXT_PUBLIC_SENTRY_DSN", undefined);
    expect(isSentryEnabled()).toBe(false);
  });

  it("resolves environment priority", () => {
    setEnv("SENTRY_ENVIRONMENT", "staging");
    setEnv("VERCEL_ENV", "preview");
    expect(resolveSentryEnvironment()).toBe("staging");
    setEnv("SENTRY_ENVIRONMENT", undefined);
    expect(resolveSentryEnvironment()).toBe("preview");
  });

  it("names the release from the product version and the dist from the commit", () => {
    expect(resolveSentryRelease()).toBe(WESTARA_PRODUCT_VERSION);
    setEnv("VERCEL_GIT_COMMIT_SHA", "ABCDEF1234567890");
    setEnv("NEXT_PUBLIC_WESTARA_GIT_COMMIT", "ffff111");
    expect(resolveSentryDist()).toBe("abcdef1234567890");
    setEnv("VERCEL_GIT_COMMIT_SHA", undefined);
    setEnv("NEXT_PUBLIC_WESTARA_GIT_COMMIT", "abc1234");
    expect(resolveSentryDist()).toBe("abc1234");
    setEnv("NEXT_PUBLIC_WESTARA_GIT_COMMIT", "local");
    expect(resolveSentryDist()).toBeUndefined();
  });

  it("parses traces sample rate override", () => {
    setEnv("SENTRY_TRACES_SAMPLE_RATE", "0.2");
    expect(resolveSentryTracesSampleRate()).toBe(0.2);
    setEnv("SENTRY_TRACES_SAMPLE_RATE", "nope");
    // falls through to env defaults when invalid
    expect(resolveSentryTracesSampleRate()).toBeGreaterThanOrEqual(0);
  });
});

describe("resolveSentryEnvironment", () => {
  function clearEnvironmentSignals() {
    setEnv("SENTRY_ENVIRONMENT", undefined);
    setEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", undefined);
    setEnv("NEXT_PUBLIC_WESTARA_DEPLOY_ENV", undefined);
    setEnv("VERCEL_ENV", undefined);
    setEnv("CI", undefined);
    setEnv("E2E_SKIP_RATE_LIMITS", undefined);
  }

  it.each(["production", "preview", "development"] as const)(
    "uses the Vercel deploy environment %s",
    (deploy) => {
      clearEnvironmentSignals();
      setEnv("NODE_ENV", "production");
      setEnv("VERCEL_ENV", deploy);
      expect(resolveSentryEnvironment()).toBe(deploy);
    },
  );

  it("uses the build-time copy when the browser has no VERCEL_ENV", () => {
    clearEnvironmentSignals();
    setEnv("NODE_ENV", "production");
    setEnv("NEXT_PUBLIC_WESTARA_DEPLOY_ENV", "preview");
    expect(resolveSentryEnvironment()).toBe("preview");
  });

  it("lets the explicit names win, server first", () => {
    clearEnvironmentSignals();
    setEnv("NODE_ENV", "production");
    setEnv("VERCEL_ENV", "production");
    setEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "staging-browser");
    expect(resolveSentryEnvironment()).toBe("staging-browser");
    setEnv("SENTRY_ENVIRONMENT", "staging");
    expect(resolveSentryEnvironment()).toBe("staging");
  });

  it("ignores an unknown VERCEL_ENV value", () => {
    clearEnvironmentSignals();
    setEnv("NODE_ENV", "production");
    setEnv("VERCEL_ENV", "weird");
    setEnv("CI", "true");
    expect(resolveSentryEnvironment()).toBe("development");
  });

  it("tags next dev as development", () => {
    clearEnvironmentSignals();
    setEnv("NODE_ENV", "development");
    expect(resolveSentryEnvironment()).toBe("development");
  });

  it("does not tag a CI or E2E production build as production", () => {
    clearEnvironmentSignals();
    setEnv("NODE_ENV", "production");
    setEnv("CI", "true");
    expect(resolveSentryEnvironment()).toBe("development");
    setEnv("CI", undefined);
    setEnv("E2E_SKIP_RATE_LIMITS", "true");
    expect(resolveSentryEnvironment()).toBe("development");
    setEnv("CI", "false");
    setEnv("E2E_SKIP_RATE_LIMITS", undefined);
    expect(resolveSentryEnvironment()).toBe("production");
  });

  it("tags a browser on localhost as development even in a production build", () => {
    clearEnvironmentSignals();
    setEnv("NODE_ENV", "production");
    vi.stubGlobal("window", { location: { hostname: "localhost" } });
    expect(resolveSentryEnvironment()).toBe("development");
    vi.stubGlobal("window", { location: { hostname: "app.westara.io" } });
    expect(resolveSentryEnvironment()).toBe("production");
  });

  it("keeps a self-hosted production build as production", () => {
    clearEnvironmentSignals();
    setEnv("NODE_ENV", "production");
    expect(resolveSentryEnvironment()).toBe("production");
  });
});

describe("local request guard", () => {
  it.each([
    "localhost",
    "LOCALHOST",
    "127.0.0.1",
    "0.0.0.0",
    "[::1]",
    "app.localhost",
    "devs-mac-mini.local",
  ])("treats %s as local", (host) => {
    expect(isLocalHostname(host)).toBe(true);
  });

  it.each([
    "app.westara.io",
    "www.westara.io",
    "westara-git-x.vercel.app",
    "localhost.evil.io",
    "",
    undefined,
  ])("does not treat %s as local", (host) => {
    expect(isLocalHostname(host)).toBe(false);
  });

  it("re-tags a localhost event that the build called production", () => {
    const event = {
      environment: "production",
      request: { url: "http://localhost:3003/api/onboarding/complete" },
    };
    expect(withLocalRequestEnvironment(event)).toEqual({
      environment: "development",
      request: { url: "http://localhost:3003/api/onboarding/complete" },
    });
    expect(event.environment).toBe("production");
  });

  it("re-tags a url-less event from a local server name", () => {
    const event = {
      environment: "production",
      server_name: "devs-mac.local",
    };
    expect(withLocalRequestEnvironment(event)).toEqual({
      environment: "development",
      server_name: "devs-mac.local",
    });
    expect(event.environment).toBe("production");
  });

  it("leaves a url-less event from a real server name alone", () => {
    const lambda = { environment: "production", server_name: "ip-10-0-0-1" };
    expect(withLocalRequestEnvironment(lambda)).toBe(lambda);
  });

  it("leaves real hosts and relative urls alone, and bare url-less events", () => {
    const prod = {
      environment: "production",
      request: { url: "https://app.westara.io/bridge" },
    };
    expect(withLocalRequestEnvironment(prod)).toBe(prod);
    const relative = { environment: "production", request: { url: "/bridge" } };
    expect(withLocalRequestEnvironment(relative)).toBe(relative);
    const bare = { environment: "production" };
    expect(withLocalRequestEnvironment(bare)).toBe(bare);
  });
});

describe("git sha tag", () => {
  it("mirrors the dist, and is empty when the build has no sha", () => {
    setEnv("VERCEL_GIT_COMMIT_SHA", "ABCDEF1234567890");
    expect(resolveSentryGitShaTag()).toEqual({ git_sha: "abcdef1234567890" });
    setEnv("VERCEL_GIT_COMMIT_SHA", undefined);
    setEnv("NEXT_PUBLIC_WESTARA_GIT_COMMIT", "");
    expect(resolveSentryGitShaTag()).toEqual({});
  });
});
