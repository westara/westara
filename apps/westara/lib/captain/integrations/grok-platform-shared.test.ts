import { afterEach, describe, expect, it } from "vitest";

import { isPlatformGrokEnabled } from "@/lib/captain/integrations/grok-platform-shared";

describe("isPlatformGrokEnabled", () => {
  const previous = process.env.ENABLE_PLATFORM_GROK;

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.ENABLE_PLATFORM_GROK;
    } else {
      process.env.ENABLE_PLATFORM_GROK = previous;
    }
  });

  it("defaults to false when unset", () => {
    delete process.env.ENABLE_PLATFORM_GROK;
    expect(isPlatformGrokEnabled()).toBe(false);
  });

  it("accepts true/1/yes", () => {
    process.env.ENABLE_PLATFORM_GROK = "true";
    expect(isPlatformGrokEnabled()).toBe(true);
    process.env.ENABLE_PLATFORM_GROK = "1";
    expect(isPlatformGrokEnabled()).toBe(true);
  });
});
