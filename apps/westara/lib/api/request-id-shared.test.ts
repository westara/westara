import { describe, expect, it } from "vitest";

import {
  createRequestId,
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/api/request-id-shared";

describe("request-id", () => {
  it("creates a non-empty opaque id", () => {
    const id = createRequestId();
    expect(id.length).toBeGreaterThanOrEqual(8);
  });

  it("prefers valid inbound header", () => {
    const req = new Request("https://example.com", {
      headers: { [REQUEST_ID_HEADER]: "abc12345xyz" },
    });
    expect(resolveRequestId(req)).toBe("abc12345xyz");
  });

  it("mints when header missing or invalid", () => {
    const bare = new Request("https://example.com");
    expect(resolveRequestId(bare).length).toBeGreaterThanOrEqual(8);
    const bad = new Request("https://example.com", {
      headers: { [REQUEST_ID_HEADER]: "!!" },
    });
    expect(resolveRequestId(bad)).not.toBe("!!");
  });
});
