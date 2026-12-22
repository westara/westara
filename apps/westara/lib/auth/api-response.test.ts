import { describe, expect, it } from "vitest";

import {
  jsonError,
  jsonOk,
  unauthorizedJson,
  unauthorizedResponse,
} from "@/lib/auth/api-response";

describe("api-response helpers", () => {
  it("unauthorizedJson returns 401 with code", async () => {
    const res = unauthorizedJson();
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({
      error: "Unauthorized",
      code: "UNAUTHORIZED",
    });
  });

  it("unauthorizedJson includes requestId when provided", async () => {
    const res = unauthorizedJson("req_abc");
    expect(res.headers.get("x-request-id")).toBe("req_abc");
    await expect(res.json()).resolves.toMatchObject({
      code: "UNAUTHORIZED",
      requestId: "req_abc",
    });
  });

  it("unauthorizedResponse returns 401 Response", async () => {
    const res = unauthorizedResponse();
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({
      error: "Unauthorized",
      code: "UNAUTHORIZED",
    });
  });

  it("jsonError returns custom status", async () => {
    const res = jsonError("Rate limit", 429, { code: "RATE_LIMIT" });
    expect(res.status).toBe(429);
    await expect(res.json()).resolves.toEqual({
      error: "Rate limit",
      code: "RATE_LIMIT",
    });
  });

  it("jsonOk attaches requestId header when provided", async () => {
    const res = jsonOk({ ok: true }, "req_ok_1");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe("req_ok_1");
    await expect(res.json()).resolves.toEqual({ ok: true });
  });
});
