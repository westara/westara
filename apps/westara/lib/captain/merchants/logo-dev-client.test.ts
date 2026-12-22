import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchLogoDevBrandImage,
  fetchLogoDevLogo,
  isLogoDevAssetUrl,
  logoDevCryptoImageUrl,
  logoDevDownloadUrl,
  logoDevImageUrl,
  logoDevServerInit,
  parseLogoDevLookup,
  parseLogoDevSearch,
  parseLogoDevTransaction,
} from "@/lib/captain/merchants/logo-dev-client";
import {
  noteLogoDevResponse,
  spendLogoDevCredit,
} from "@/lib/captain/merchants/merchant-logo-budget";
import { logger } from "@/lib/logger";

vi.mock("@/lib/captain/merchants/merchant-logo-budget", () => ({
  noteLogoDevResponse: vi.fn(async () => {}),
  spendLogoDevCredit: vi.fn(async () => true),
}));

describe("parseLogoDevLookup", () => {
  it("accepts a logo.dev download url", () => {
    expect(
      parseLogoDevLookup(200, {
        data: { url: "https://img.logo.dev/rewe.de/logo", etag: "abc" },
      }),
    ).toEqual({
      kind: "download",
      url: "https://img.logo.dev/rewe.de/logo",
      etag: "abc",
    });
  });

  it("treats a missing brand as missing and a key error as retry", () => {
    expect(parseLogoDevLookup(404, {})).toEqual({ kind: "missing" });
    expect(parseLogoDevLookup(401, {})).toEqual({ kind: "later" });
    expect(parseLogoDevLookup(202, {})).toEqual({ kind: "later" });
  });

  it("builds the public image url without dropping the token", () => {
    const url = new URL(logoDevImageUrl("lieferando.de", "pk_test", "light"));
    expect(url.hostname).toBe("img.logo.dev");
    expect(url.pathname).toBe("/lieferando.de");
    expect(url.searchParams.get("token")).toBe("pk_test");
    expect(url.searchParams.get("format")).toBe("webp");
    expect(url.searchParams.get("theme")).toBe("light");
  });

  it("requests a transparent webp in the asked theme", () => {
    const url = new URL(
      logoDevDownloadUrl("https://img.logo.dev/apple.com/logo", "dark"),
    );
    expect(url.hostname).toBe("img.logo.dev");
    expect(url.searchParams.get("format")).toBe("webp");
    expect(url.searchParams.get("size")).toBe("128");
    expect(url.searchParams.get("theme")).toBe("dark");
  });

  it("shows a logo only for a matched brand id", () => {
    expect(
      parseLogoDevTransaction(200, {
        status: "matched",
        domain: "starbucks.com",
        entity_id: "brand_5k2mq8h0000g00400000000017",
      }),
    ).toEqual({ kind: "domain", domain: "starbucks.com" });
    expect(
      parseLogoDevTransaction(200, {
        status: "matched",
        domain: "www.jet.de",
        entity_id: "brand_jet",
      }),
    ).toEqual({ kind: "domain", domain: "jet.de" });
  });

  it("hides a cleaned row and a match Brand has not indexed", () => {
    expect(
      parseLogoDevTransaction(200, {
        status: "cleaned",
        domain: null,
        entity_id: null,
        name: "Helga Lefse Hut",
      }),
    ).toEqual({ kind: "missing" });
    expect(
      parseLogoDevTransaction(200, {
        status: "matched",
        domain: "bluedoorpub.com",
        entity_id: null,
      }),
    ).toEqual({ kind: "untrusted", domain: "bluedoorpub.com" });
    expect(
      parseLogoDevTransaction(200, {
        status: "matched",
        domain: "logo.dev",
        entity_id: "brand_logo",
      }),
    ).toEqual({ kind: "missing" });
  });

  it("accepts a short brand search and rejects a longer lookalike", () => {
    expect(
      parseLogoDevSearch(
        200,
        { data: [{ name: "KFC", domain: "kfc.com" }] },
        "kfc",
      ),
    ).toEqual({ kind: "domain", domain: "kfc.com" });
    expect(
      parseLogoDevSearch(
        200,
        { data: [{ name: "Lime", domain: "li.me" }] },
        "lime prime",
      ),
    ).toEqual({ kind: "domain", domain: "li.me" });
    expect(
      parseLogoDevSearch(
        200,
        { data: [{ name: "DocMorris NV", domain: "docmorris.de" }] },
        "docmorris",
      ),
    ).toEqual({ kind: "domain", domain: "docmorris.de" });
    expect(
      parseLogoDevSearch(
        200,
        { data: [{ name: "Sparkasse", domain: "sparkasse.de" }] },
        "spar",
      ),
    ).toEqual({ kind: "missing" });
    expect(parseLogoDevSearch(200, { data: [] }, "kfc")).toEqual({
      kind: "missing",
    });
    expect(parseLogoDevSearch(429, null, "kfc")).toEqual({ kind: "skip" });
  });

  it("does not cache an auth, rate, or old-status response as a miss", () => {
    expect(parseLogoDevTransaction(401, { error: "Unauthorized" })).toEqual({
      kind: "skip",
    });
    expect(parseLogoDevTransaction(403, null)).toEqual({ kind: "skip" });
    expect(parseLogoDevTransaction(404, null)).toEqual({ kind: "skip" });
    expect(parseLogoDevTransaction(409, null)).toEqual({ kind: "skip" });
    expect(parseLogoDevTransaction(429, null)).toEqual({ kind: "skip" });
    expect(parseLogoDevTransaction(503, null)).toEqual({ kind: "skip" });
    expect(parseLogoDevTransaction(200, { status: "unmatched" })).toEqual({
      kind: "skip",
    });
  });

  it("rejects a download url on another host", () => {
    expect(isLogoDevAssetUrl("https://evil.example/logo")).toBe(false);
    expect(
      isLogoDevAssetUrl("https://user:secret@img.logo.dev/assets/logo"),
    ).toBe(false);
    expect(
      parseLogoDevLookup(200, { data: { url: "https://evil.example/logo" } }),
    ).toEqual({ kind: "later" });
  });
});

const READY_META = {
  request_id: "request_01k6z8m2a4b5c6d7e8f9g0h1j2",
  resolution: {
    type: "domain",
    value: "apple.com",
    method: "direct",
    context: {},
  },
};

/** OpenAPI example for GET /v2/brands/logo, plus a signed query. */
function readyLogo(url: string) {
  return {
    data: {
      object: "image",
      kind: "logo",
      brand_id: "brand_4x0wr3g0000g00400000000004",
      status: "ready",
      url,
      etag: "9f2c1e7a4b8d3f60",
      blurhash: "LKO2?U%2Tw=w]~RBVZRi};RPxuwH",
      source: {
        width: 512,
        height: 512,
        format: "svg",
        has_transparency: true,
        is_vector: true,
      },
      last_updated_at: "2026-08-01T09:00:00Z",
      expires_at: "2026-09-28T13:00:00Z",
    },
    metadata: READY_META,
  };
}

const PREPARING = {
  data: { object: "image", status: "not_indexed" },
  metadata: {
    ...READY_META,
    pending: {
      reason: "indexing",
      message:
        "This brand is being indexed for the first time and is usually ready within a minute.",
      retry_after_seconds: 30,
      expires_in_seconds: 300,
      webhook: false,
      doc_url:
        "https://www.logo.dev/docs/platform/errors#not-found-vs-still-indexing-202",
    },
  },
};

const NOT_FOUND = {
  data: { object: "image", status: "not_found" },
  metadata: READY_META,
  docs_url: "https://www.logo.dev/docs/platform/errors",
};

const UNAUTHORIZED = {
  msg: "invalid api token. make sure to use your secret key.",
  docs_url: "https://www.logo.dev/docs/platform/api-keys",
};

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function imageResponse(): Response {
  return new Response(Uint8Array.from([1, 2, 3, 4]), {
    status: 200,
    headers: { "content-type": "image/webp" },
  });
}

describe("fetchLogoDevBrandImage", () => {
  const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});

  beforeEach(() => {
    warn.mockClear();
    vi.stubEnv("LOGO_DEV_SECRET_KEY", "sk_test_holding");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("downloads a 200 data.url and keeps the signature off the log", async () => {
    const asset =
      "https://img.logo.dev/assets/SEALED_TOKEN?signature=not-for-logs";
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, _init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.startsWith("https://api.logo.dev/"))
          return Response.json(readyLogo(asset));
        return imageResponse();
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const image = await fetchLogoDevBrandImage("apple.com", { size: "64" });
    expect(image).toMatchObject({
      contentType: "image/webp",
      etag: "9f2c1e7a4b8d3f60",
    });
    if (typeof image === "string") throw new Error("expected bytes");
    expect(Array.from(image.bytes)).toEqual([1, 2, 3, 4]);

    const lookup = requestUrl(fetchMock.mock.calls[0]?.[0]);
    expect(lookup).toBe("https://api.logo.dev/v2/brands/logo?domain=apple.com");
    expect(lookup).not.toContain("img.logo.dev/apple.com");
    const lookupInit = fetchMock.mock.calls[0]?.[1];
    expect(lookupInit?.redirect).toBe("error");
    expect(new Headers(lookupInit?.headers).get("authorization")).toBe(
      "Bearer sk_test_holding",
    );

    const download = new URL(requestUrl(fetchMock.mock.calls[1]?.[0]));
    expect(download.hostname).toBe("img.logo.dev");
    expect(download.pathname).toBe("/assets/SEALED_TOKEN");
    expect(download.searchParams.get("format")).toBe("webp");
    expect(download.searchParams.get("size")).toBe("64");
    expect(download.searchParams.get("signature")).toBe("not-for-logs");
    expect(download.searchParams.get("token")).toBeNull();
    expect(download.toString()).not.toContain("pk_");
    const fileInit = fetchMock.mock.calls[1]?.[1];
    expect(fileInit?.redirect).toBe("manual");
    expect(new Headers(fileInit?.headers).has("authorization")).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("accepts a logo.dev path that does not start with /assets/", async () => {
    const asset = "https://img.logo.dev/apple.com/logo?signature=not-for-logs";
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.startsWith("https://api.logo.dev/"))
        return Response.json(readyLogo(asset));
      return imageResponse();
    });
    vi.stubGlobal("fetch", fetchMock);

    const image = await fetchLogoDevBrandImage("apple.com");
    expect(typeof image).toBe("object");
    const download = new URL(
      requestUrl(fetchMock.mock.calls[1]?.[0] as RequestInfo),
    );
    expect(download.pathname).toBe("/apple.com/logo");
    expect(download.searchParams.get("size")).toBe("64");
    expect(download.searchParams.get("format")).toBe("webp");
    expect(download.searchParams.get("token")).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("retries a 202 preparing response and then downloads", async () => {
    let lookups = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.startsWith("https://api.logo.dev/")) {
        lookups += 1;
        if (lookups === 1) {
          return Response.json(PREPARING, {
            status: 202,
            headers: { "retry-after": "30" },
          });
        }
        return Response.json(
          readyLogo("https://img.logo.dev/assets/SEALED_TOKEN"),
        );
      }
      return imageResponse();
    });
    vi.stubGlobal("fetch", fetchMock);

    const image = await fetchLogoDevBrandImage("apple.com");
    expect(image).toMatchObject({ contentType: "image/webp" });
    expect(lookups).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(warn).not.toHaveBeenCalled();
  }, 10_000);

  it("returns missing on a 404 lookup and logs the status", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(NOT_FOUND, { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchLogoDevBrandImage("apple.com")).resolves.toBe("missing");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("holding_logo.skip", {
      reason: "lookup_status",
      lookup: "domain",
      key: "apple.com",
      status: 404,
    });
  });

  it("returns skip on 401 and logs the status without the key", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(UNAUTHORIZED, { status: 401 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchLogoDevBrandImage("apple.com")).resolves.toBe("skip");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("holding_logo.skip", {
      reason: "lookup_status",
      lookup: "domain",
      key: "apple.com",
      status: 401,
    });
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain("sk_test_holding");
    expect(logged).not.toContain("pk_");
    expect(logged).not.toContain("signature");
  });

  it("logs a rejected asset host and path prefix, not the token or query", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(
        readyLogo(
          "https://evil.example/assets/SEALED_TOKEN?signature=not-for-logs&token=pk_live_secret",
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchLogoDevBrandImage("apple.com")).resolves.toBe("skip");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("holding_logo.skip", {
      reason: "bad_asset_url",
      lookup: "domain",
      key: "apple.com",
      status: 200,
      host: "evil.example",
      path: "/assets",
    });
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain("SEALED_TOKEN");
    expect(logged).not.toContain("not-for-logs");
    expect(logged).not.toContain("pk_live_secret");
    expect(logged).not.toContain("sk_test_holding");
  });

  it("logs no_key when the secret is unset", async () => {
    vi.stubEnv("LOGO_DEV_SECRET_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchLogoDevBrandImage("apple.com")).resolves.toBe("skip");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith("holding_logo.skip", {
      reason: "no_key",
      lookup: "domain",
      key: "apple.com",
    });
  });

  it("asks Logo.dev by ISIN or listing ticker on the brands API", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      Response.json(NOT_FOUND, { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await fetchLogoDevBrandImage({
      lookup: "isin",
      key: "US0378331005",
    });
    await fetchLogoDevBrandImage({ lookup: "ticker", key: "TL0.F" });

    const urls = fetchMock.mock.calls.map((call) => requestUrl(call[0]));
    expect(urls).toEqual([
      "https://api.logo.dev/v2/brands/logo?isin=US0378331005",
      "https://api.logo.dev/v2/brands/logo?ticker=TL0.F",
    ]);
    for (const url of urls) {
      expect(url).not.toContain("name=");
      expect(url).not.toContain("domain=");
      expect(url).not.toContain("crypto=");
      expect(url).not.toContain("img.logo.dev");
    }
  });

  it("builds a crypto CDN url with fallback 404 and no secret", () => {
    const built = logoDevCryptoImageUrl("btc", "pk_test_public", "64");
    expect(built).not.toBeNull();
    const url = new URL(built ?? "");
    expect(url.origin).toBe("https://img.logo.dev");
    expect(url.pathname).toBe("/crypto/BTC");
    expect(url.searchParams.get("token")).toBe("pk_test_public");
    expect(url.searchParams.get("format")).toBe("png");
    expect(url.searchParams.get("size")).toBe("64");
    expect(url.searchParams.get("fallback")).toBe("404");
    expect(url.toString()).not.toContain("sk_");
    expect(logoDevCryptoImageUrl("BTC", "sk_test_secret", "64")).toBeNull();
    expect(logoDevCryptoImageUrl("ETH-EUR", "pk_test_public", "64")).toBeNull();
  });

  it("downloads a coin from the crypto CDN and does not send the secret", async () => {
    vi.stubEnv("LOGO_DEV_PUBLISHABLE_KEY", "pk_test_public");
    vi.mocked(noteLogoDevResponse).mockClear();
    vi.mocked(spendLogoDevCredit).mockClear();
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(Uint8Array.from([9, 8, 7]), {
          status: 200,
          headers: { "content-type": "image/png", etag: '"coin"' },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const image = await fetchLogoDevBrandImage(
      { lookup: "crypto", key: "BTC" },
      { size: "64" },
    );
    expect(image).toMatchObject({ contentType: "image/png", etag: "coin" });
    if (typeof image === "string") throw new Error("expected bytes");
    expect(Array.from(image.bytes)).toEqual([9, 8, 7]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const requested = new URL(requestUrl(fetchMock.mock.calls[0]?.[0]));
    expect(requested.pathname).toBe("/crypto/BTC");
    expect(requested.searchParams.get("format")).toBe("png");
    expect(requested.searchParams.get("size")).toBe("64");
    expect(requested.searchParams.get("fallback")).toBe("404");
    expect(requested.searchParams.get("token")).toBe("pk_test_public");
    expect(requested.toString()).not.toContain("sk_");
    expect(requested.toString()).not.toContain("api.logo.dev");
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.redirect).toBe("manual");
    expect(init?.referrerPolicy).toBe("no-referrer");
    expect(init?.credentials).toBe("omit");
    expect(new Headers(init?.headers).has("authorization")).toBe(false);
    expect(new Headers(init?.headers).has("cookie")).toBe(false);
    expect(noteLogoDevResponse).toHaveBeenCalledWith(
      "logo",
      expect.any(Response),
    );
    expect(spendLogoDevCredit).not.toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain("pk_test_public");
    expect(JSON.stringify(warn.mock.calls)).not.toContain("sk_test_holding");
  });

  it("returns missing on a crypto 404 and skip on other failures", async () => {
    vi.stubEnv("LOGO_DEV_PUBLISHABLE_KEY", "pk_test_public");
    const fetchMock = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchLogoDevBrandImage({ lookup: "crypto", key: "ETH" }),
    ).resolves.toBe("missing");

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(
      fetchLogoDevBrandImage({ lookup: "crypto", key: "ETH" }),
    ).resolves.toBe("skip");

    fetchMock.mockRejectedValueOnce(
      new Error("https://img.logo.dev/crypto/ETH?token=pk_test_public failed"),
    );
    await expect(
      fetchLogoDevBrandImage({ lookup: "crypto", key: "ETH" }),
    ).resolves.toBe("skip");

    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain("pk_test_public");
    expect(logged).not.toContain("sk_");
    expect(logged).not.toContain("token=");
  });

  it("follows a logo.dev redirect and does not request another host", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.startsWith("https://api.logo.dev/")) {
        return Response.json(
          readyLogo("https://img.logo.dev/assets/SEALED_TOKEN"),
        );
      }
      if (url.startsWith("https://img.logo.dev/")) {
        return new Response(null, {
          status: 302,
          headers: { location: "https://cdn.logo.dev/file.webp" },
        });
      }
      if (url.startsWith("https://cdn.logo.dev/")) return imageResponse();
      return new Response("off-host", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const image = await fetchLogoDevBrandImage("apple.com");
    expect(image).toMatchObject({ contentType: "image/webp" });
    expect(
      fetchMock.mock.calls.map((call) => new URL(requestUrl(call[0])).hostname),
    ).toEqual(["api.logo.dev", "img.logo.dev", "cdn.logo.dev"]);
  });

  it("does not follow a download redirect off logo.dev", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.startsWith("https://api.logo.dev/")) {
        return Response.json(
          readyLogo("https://img.logo.dev/assets/SEALED_TOKEN"),
        );
      }
      return new Response(null, {
        status: 302,
        headers: { location: "https://evil.example/logo.svg" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchLogoDevBrandImage("apple.com")).resolves.toBe("skip");
    expect(
      fetchMock.mock.calls.map((call) => new URL(requestUrl(call[0])).hostname),
    ).toEqual(["api.logo.dev", "img.logo.dev"]);
    expect(warn).toHaveBeenCalledWith(
      "holding_logo.skip",
      expect.objectContaining({
        reason: "redirect",
        lookup: "domain",
        key: "apple.com",
      }),
    );
  });

  it("rejects an svg file", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.startsWith("https://api.logo.dev/")) {
        return Response.json(
          readyLogo("https://img.logo.dev/assets/SEALED_TOKEN"),
        );
      }
      return new Response("<svg></svg>", {
        status: 200,
        headers: { "content-type": "image/svg+xml" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchLogoDevBrandImage("apple.com")).resolves.toBe("missing");
    expect(warn).toHaveBeenCalledWith(
      "holding_logo.skip",
      expect.objectContaining({ reason: "bad_type", lookup: "domain" }),
    );
  });

  it("rejects an svg coin and does not send the secret", async () => {
    vi.stubEnv("LOGO_DEV_PUBLISHABLE_KEY", "pk_test_public");
    const fetchMock = vi.fn(
      async () =>
        new Response("<svg></svg>", {
          status: 200,
          headers: { "content-type": "image/svg+xml" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchLogoDevBrandImage({ lookup: "crypto", key: "ETH" }),
    ).resolves.toBe("missing");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("pk_test_public");
  });

  it("does not follow a merchant download off logo.dev", async () => {
    vi.stubEnv("LOGO_DEV_SECRET_KEY", "");
    vi.stubEnv("LOGO_DEV_PUBLISHABLE_KEY", "pk_test_public");
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL) =>
        new Response(null, {
          status: 302,
          headers: { location: "http://127.0.0.1/latest" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchLogoDevLogo("rewe.de")).resolves.toBe("skip");
    const hosts = fetchMock.mock.calls.map(
      (call) => new URL(requestUrl(call[0])).hostname,
    );
    expect(hosts.length).toBeGreaterThan(0);
    expect(hosts.every((host) => host.endsWith("logo.dev"))).toBe(true);
    expect(hosts).not.toContain("127.0.0.1");
  });

  it("skips a coin when the publishable key is unset", async () => {
    vi.stubEnv("LOGO_DEV_PUBLISHABLE_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchLogoDevBrandImage({ lookup: "crypto", key: "BTC" }),
    ).resolves.toBe("skip");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith("holding_logo.skip", {
      reason: "no_key",
      lookup: "crypto",
      key: "BTC",
    });
  });
});

describe("logoDevServerInit", () => {
  it("builds a real Request for both redirect modes", () => {
    const url = "https://api.logo.dev/v2/brands/logo?domain=apple.com";
    expect(
      () => new Request(url, logoDevServerInit(new Headers())),
    ).not.toThrow();
    expect(
      () => new Request(url, logoDevServerInit(new Headers(), "follow")),
    ).not.toThrow();
    expect(new Request(url, logoDevServerInit(new Headers())).redirect).toBe(
      "error",
    );
    expect(
      new Request(url, logoDevServerInit(new Headers(), "follow")).redirect,
    ).toBe("follow");
  });
});
