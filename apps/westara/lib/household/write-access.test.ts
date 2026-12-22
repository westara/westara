import { describe, expect, it } from "vitest";

import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";
import { HouseholdAccessError } from "@/lib/household/access";

import {
  HouseholdWriteAccessError,
  householdWriteForbiddenJson,
  mapHouseholdWriteError,
} from "./write-access";

describe("householdWriteForbiddenJson", () => {
  it("includes requestId in body and header when provided", async () => {
    const res = householdWriteForbiddenJson("req_viewer_1");
    expect(res.status).toBe(403);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_viewer_1");
    await expect(res.json()).resolves.toMatchObject({
      code: "VIEWER_READ_ONLY",
      requestId: "req_viewer_1",
    });
  });

  it("works without requestId", async () => {
    const res = householdWriteForbiddenJson();
    expect(res.status).toBe(403);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBeNull();
    const body = await res.json();
    expect(body.requestId).toBeUndefined();
    expect(body.code).toBe("VIEWER_READ_ONLY");
  });
});

describe("mapHouseholdWriteError", () => {
  it("maps viewer write errors", async () => {
    const res = mapHouseholdWriteError(
      new HouseholdWriteAccessError(),
      "req_v",
    );
    expect(res?.status).toBe(403);
    await expect(res?.json()).resolves.toMatchObject({
      requestId: "req_v",
      code: "VIEWER_READ_ONLY",
    });
  });

  it("maps HouseholdAccessError FORBIDDEN", () => {
    const res = mapHouseholdWriteError(
      new HouseholdAccessError("FORBIDDEN", "nope"),
      "req_f",
    );
    expect(res?.status).toBe(403);
  });

  it("returns null for unrelated errors", () => {
    expect(mapHouseholdWriteError(new Error("boom"))).toBeNull();
  });
});
