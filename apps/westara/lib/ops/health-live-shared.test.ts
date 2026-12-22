import { describe, expect, it } from "vitest";

import {
  buildHealthLivePublicPayload,
  buildHealthPublicPayload,
  healthLiveHttpStatus,
} from "./health-live-shared";

describe("healthLiveHttpStatus", () => {
  it("is 200 when env is ok", () => {
    expect(healthLiveHttpStatus(true)).toBe(200);
  });

  it("is 503 when env is not ok", () => {
    expect(healthLiveHttpStatus(false)).toBe(503);
  });
});

describe("buildHealthLivePublicPayload", () => {
  it("returns only live + ok", () => {
    expect(buildHealthLivePublicPayload(true)).toEqual({
      live: true,
      ok: true,
    });
    expect(buildHealthLivePublicPayload(false)).toEqual({
      live: true,
      ok: false,
    });
  });
});

describe("buildHealthPublicPayload", () => {
  it("is ok only when env and db both succeed", () => {
    expect(buildHealthPublicPayload({ dbOk: true, envOk: true })).toEqual({
      ok: true,
      db: "ok",
    });
    expect(buildHealthPublicPayload({ dbOk: false, envOk: true })).toEqual({
      ok: false,
      db: "error",
    });
  });
});
