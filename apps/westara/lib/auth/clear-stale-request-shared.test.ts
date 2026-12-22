import { describe, expect, it } from "vitest";

import {
  classifyClearStaleRequest,
  clearStaleAutoPostHtml,
} from "./clear-stale-request-shared";

function req(
  headers: Record<string, string>,
  method = "GET",
  url = "https://app.westara.io/auth/clear-stale",
) {
  return {
    url,
    method,
    headers: {
      get(name: string) {
        const key = Object.keys(headers).find(
          (k) => k.toLowerCase() === name.toLowerCase(),
        );
        if (!key) return null;
        const value = headers[key];
        return value === undefined ? null : value;
      },
    },
  };
}

describe("classifyClearStaleRequest", () => {
  it("rejects Sec-Fetch-Site: cross-site", () => {
    expect(
      classifyClearStaleRequest(req({ "sec-fetch-site": "cross-site" })),
    ).toBe("reject");
  });

  it("rejects a mismatched Origin", () => {
    expect(
      classifyClearStaleRequest(
        req({
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
        }),
      ),
    ).toBe("reject");
  });

  it("rejects a mismatched Referer when Origin is absent", () => {
    expect(
      classifyClearStaleRequest(req({ referer: "https://evil.example/page" })),
    ).toBe("reject");
  });

  it("allows a same-origin redirect follow", () => {
    expect(
      classifyClearStaleRequest(
        req({
          "sec-fetch-site": "same-origin",
          referer: "https://app.westara.io/bridge",
        }),
      ),
    ).toBe("allow");
  });

  it("allows a same-origin POST", () => {
    expect(
      classifyClearStaleRequest(
        req(
          {
            origin: "https://app.westara.io",
            "sec-fetch-site": "same-origin",
          },
          "POST",
        ),
      ),
    ).toBe("allow");
  });

  it("allows a typed URL with Sec-Fetch-Site: none", () => {
    expect(classifyClearStaleRequest(req({ "sec-fetch-site": "none" }))).toBe(
      "allow",
    );
  });

  it("rejects a headerless POST (no Sec-Fetch-Site, Origin, or Referer)", () => {
    expect(classifyClearStaleRequest(req({}, "POST"))).toBe("reject");
  });

  it("still allows a headerless GET (typed URL / bookmark)", () => {
    expect(classifyClearStaleRequest(req({}))).toBe("allow");
  });

  it("rejects a same-site GET that has no Origin or Referer", () => {
    expect(
      classifyClearStaleRequest(req({ "sec-fetch-site": "same-site" })),
    ).toBe("reject");
  });

  it("allows a same-site GET when the Referer is this origin", () => {
    expect(
      classifyClearStaleRequest(
        req({
          "sec-fetch-site": "same-site",
          referer: "https://app.westara.io/bridge",
        }),
      ),
    ).toBe("allow");
  });
});

describe("clearStaleAutoPostHtml", () => {
  it("posts back to the clear-stale path", () => {
    const html = clearStaleAutoPostHtml("/auth/clear-stale");
    expect(html).toContain('method="POST"');
    expect(html).toContain('action="/auth/clear-stale"');
    expect(html).toContain(".submit()");
  });
});
