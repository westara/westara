import { describe, expect, it } from "vitest";

import {
  DomainError,
  domainErrorCode,
  isDomainErrorCode,
} from "@/lib/api/domain-error-shared";

describe("DomainError", () => {
  it("exposes code and default 400 status", () => {
    const err = new DomainError("INVALID_CATEGORY");
    expect(err.code).toBe("INVALID_CATEGORY");
    expect(err.httpStatus).toBe(400);
    expect(err.message).toBe("INVALID_CATEGORY");
    expect(isDomainErrorCode(err, "INVALID_CATEGORY")).toBe(true);
    expect(domainErrorCode(err)).toBe("INVALID_CATEGORY");
  });

  it("accepts custom message and status", () => {
    const err = new DomainError("CREATE_FAILED", {
      message: "Could not create",
      httpStatus: 500,
    });
    expect(err.message).toBe("Could not create");
    expect(err.httpStatus).toBe(500);
  });

  it("recognizes legacy Error(code) throws", () => {
    const legacy = new Error("INVALID_AMOUNT");
    expect(isDomainErrorCode(legacy, "INVALID_AMOUNT")).toBe(true);
    expect(domainErrorCode(legacy)).toBe("INVALID_AMOUNT");
    expect(domainErrorCode(new Error("something went wrong"))).toBeNull();
  });
});
