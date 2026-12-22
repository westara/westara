import { describe, expect, it } from "vitest";

import {
  joinWealthapiUrl,
  parseWealthapiEnv,
  WEALTHAPI_DEFAULT_API_BASE,
  WEALTHAPI_PROD_API_BASE,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-env-shared";

describe("parseWealthapiEnv", () => {
  it("returns null when either secret is missing", () => {
    expect(
      parseWealthapiEnv({ clientId: "id", clientSecret: "", apiBase: null }),
    ).toBeNull();
    expect(
      parseWealthapiEnv({ clientId: "", clientSecret: "sec", apiBase: null }),
    ).toBeNull();
  });

  it("defaults to the sandbox partner API host", () => {
    const env = parseWealthapiEnv({
      clientId: "id",
      clientSecret: "sec",
      apiBase: null,
    });
    expect(env?.apiBase).toBe(WEALTHAPI_DEFAULT_API_BASE);
    expect(env?.clientId).toBe("id");
    expect(env?.mandatorPublicId).toBeUndefined();
  });

  it("strips a trailing slash on a custom base", () => {
    const env = parseWealthapiEnv({
      clientId: "id",
      clientSecret: "sec",
      apiBase: `${WEALTHAPI_PROD_API_BASE}/`,
      mandatorPublicId: "westara-gbr",
    });
    expect(env?.apiBase).toBe(WEALTHAPI_PROD_API_BASE);
    expect(env?.mandatorPublicId).toBe("westara-gbr");
  });
});

describe("joinWealthapiUrl", () => {
  it("keeps /api on the partner host", () => {
    const url = joinWealthapiUrl(WEALTHAPI_DEFAULT_API_BASE, "/v1/banks");
    expect(url.toString()).toBe(`${WEALTHAPI_DEFAULT_API_BASE}/v1/banks`);
  });
});
