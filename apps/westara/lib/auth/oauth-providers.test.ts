import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("oauth provider registration", () => {
  it("skips Vercel preview even with secrets", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("GOOGLE_CLIENT_ID", "id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    const { resetDeploymentModeCacheForTests } = await import(
      "@/lib/deployment/mode"
    );
    resetDeploymentModeCacheForTests();
    const { shouldRegisterGoogleProvider, isVercelPreviewDeployment } =
      await import("./oauth-providers");
    expect(isVercelPreviewDeployment()).toBe(true);
    expect(shouldRegisterGoogleProvider()).toBe(false);
  });

  it("registers Google on SaaS with secrets outside preview", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("GOOGLE_CLIENT_ID", "id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    const { resetDeploymentModeCacheForTests } = await import(
      "@/lib/deployment/mode"
    );
    resetDeploymentModeCacheForTests();
    const { shouldRegisterGoogleProvider } = await import("./oauth-providers");
    expect(shouldRegisterGoogleProvider()).toBe(true);
  });

  it("registers Apple on SaaS with secrets outside preview", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("APPLE_CLIENT_ID", "com.westara.signin");
    vi.stubEnv("APPLE_TEAM_ID", "TEAMID12");
    vi.stubEnv("APPLE_KEY_ID", "KEYID12345");
    vi.stubEnv("APPLE_PRIVATE_KEY", "not-empty");
    const { resetDeploymentModeCacheForTests } = await import(
      "@/lib/deployment/mode"
    );
    resetDeploymentModeCacheForTests();
    const { shouldRegisterAppleProvider } = await import("./oauth-providers");
    expect(shouldRegisterAppleProvider()).toBe(true);
  });

  it("takes Apple's name from the sign-in form, which the token lacks", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("APPLE_CLIENT_ID", "com.westara.signin");
    vi.stubEnv("APPLE_TEAM_ID", "TEAMID12");
    vi.stubEnv("APPLE_KEY_ID", "KEYID12345");
    vi.stubEnv("APPLE_PRIVATE_KEY", "not-empty");
    const { resetDeploymentModeCacheForTests } = await import(
      "@/lib/deployment/mode"
    );
    resetDeploymentModeCacheForTests();
    const { buildSocialAuthProviders } = await import("./oauth-providers");
    const { runAuthRequestContext } = await import("./auth-request-context");
    const apple = buildSocialAuthProviders().find(
      ({ id }) => id === "apple",
    ) as {
      options?: { profile?: (profile: object) => { name: string | null } };
    };
    const read = () =>
      apple.options?.profile?.({ sub: "s1", email: "mia@example.com" });
    expect(
      runAuthRequestContext(undefined, read, undefined, undefined, "Mia Berg"),
    ).toEqual({
      id: "s1",
      name: "Mia Berg",
      email: "mia@example.com",
      image: null,
    });
    // Apple sends it once. Later sign-ins bring none.
    expect(read()?.name).toBeNull();
  });

  it("does not register Apple on Vercel preview", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("APPLE_CLIENT_ID", "com.westara.signin");
    vi.stubEnv("APPLE_TEAM_ID", "TEAMID12");
    vi.stubEnv("APPLE_KEY_ID", "KEYID12345");
    vi.stubEnv("APPLE_PRIVATE_KEY", "not-empty");
    const { resetDeploymentModeCacheForTests } = await import(
      "@/lib/deployment/mode"
    );
    resetDeploymentModeCacheForTests();
    const { shouldRegisterAppleProvider } = await import("./oauth-providers");
    expect(shouldRegisterAppleProvider()).toBe(false);
  });

  it("does not register Google on sovereign", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "sovereign");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("GOOGLE_CLIENT_ID", "id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    const { resetDeploymentModeCacheForTests } = await import(
      "@/lib/deployment/mode"
    );
    resetDeploymentModeCacheForTests();
    const { shouldRegisterGoogleProvider } = await import("./oauth-providers");
    expect(shouldRegisterGoogleProvider()).toBe(false);
  });
});
