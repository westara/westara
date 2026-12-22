import { describe, expect, it } from "vitest";

import { positionEventOwnerPositionKey } from "@/lib/captain/reports/logbook-position-events-shared";

describe("positionEventOwnerPositionKey", () => {
  it("keeps two members with the same ticker in separate FIFO streams", () => {
    const a = positionEventOwnerPositionKey("user-a", "acct-1", "AAPL");
    const b = positionEventOwnerPositionKey("user-b", "acct-2", "AAPL");
    expect(a).not.toBe(b);
    expect(a).toBe("user-a:acct-1:AAPL");
    expect(b).toBe("user-b:acct-2:AAPL");
  });

  it("normalizes ticker case so lots still group per owner", () => {
    expect(positionEventOwnerPositionKey("u1", "acct", "aapl")).toBe(
      positionEventOwnerPositionKey("u1", "acct", "AAPL"),
    );
  });
});
