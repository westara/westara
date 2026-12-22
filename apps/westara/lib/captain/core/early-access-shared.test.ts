import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EARLY_ACCESS_FEEDBACK_MAILTO,
  earlyAccessFeedbackHref,
  earlyAccessRequestHref,
} from "@/lib/captain/core/early-access-shared";

describe("earlyAccessFeedbackHref", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to early-access mailto", () => {
    vi.stubEnv("NEXT_PUBLIC_EARLY_ACCESS_FEEDBACK_MAILTO", "");
    expect(earlyAccessFeedbackHref()).toBe(EARLY_ACCESS_FEEDBACK_MAILTO);
  });

  it("honors public override env", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_EARLY_ACCESS_FEEDBACK_MAILTO",
      "mailto:ops@example.com",
    );
    expect(earlyAccessFeedbackHref()).toBe("mailto:ops@example.com");
  });
});

describe("earlyAccessRequestHref", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses request subject on the same mailbox", () => {
    vi.stubEnv("NEXT_PUBLIC_EARLY_ACCESS_FEEDBACK_MAILTO", "");
    expect(earlyAccessRequestHref()).toContain("early-access@westara.io");
    expect(earlyAccessRequestHref()).toContain(
      "subject=Westara%20early%20access%20request",
    );
  });
});
