import { describe, expect, it } from "vitest";

import {
  buildHealthReadyPayload,
  type HealthReadyChecks,
} from "./health-ready-shared";

const ALL_OK: HealthReadyChecks = {
  env: true,
  db: true,
  migrations: true,
  role: true,
};

describe("buildHealthReadyPayload", () => {
  it("is ready when every check passes", () => {
    expect(buildHealthReadyPayload(ALL_OK)).toEqual({
      ready: true,
      checks: ALL_OK,
    });
  });

  it.each(["env", "db", "migrations", "role"] as const)(
    "is not ready when %s fails, and says which check it was",
    (failed) => {
      const payload = buildHealthReadyPayload({ ...ALL_OK, [failed]: false });
      expect(payload.ready).toBe(false);
      expect(payload.checks[failed]).toBe(false);
    },
  );
});
