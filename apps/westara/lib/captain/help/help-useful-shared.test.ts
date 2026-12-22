import { describe, expect, it } from "vitest";

import {
  helpUsefulSessionStorageKey,
  helpUsefulSubmitSchema,
  isHelpUsefulItemId,
  isHelpUsefulValue,
} from "./help-useful-shared";

describe("isHelpUsefulValue", () => {
  it("accepts yes and no only", () => {
    expect(isHelpUsefulValue("yes")).toBe(true);
    expect(isHelpUsefulValue("no")).toBe(true);
    expect(isHelpUsefulValue("maybe")).toBe(false);
    expect(isHelpUsefulValue("")).toBe(false);
  });
});

describe("isHelpUsefulItemId", () => {
  it("accepts kebab-case FAQ ids", () => {
    expect(isHelpUsefulItemId("start-setup-order")).toBe(true);
    expect(isHelpUsefulItemId("prices-feed-status")).toBe(true);
    expect(isHelpUsefulItemId("a")).toBe(true);
  });

  it("rejects empty, oversized, or unsafe ids", () => {
    expect(isHelpUsefulItemId("")).toBe(false);
    expect(isHelpUsefulItemId("-leading")).toBe(false);
    expect(isHelpUsefulItemId("Has Spaces")).toBe(false);
    expect(isHelpUsefulItemId("UPPER")).toBe(false);
    expect(isHelpUsefulItemId("a".repeat(129))).toBe(false);
  });
});

describe("helpUsefulSubmitSchema", () => {
  it("parses a valid vote", () => {
    const parsed = helpUsefulSubmitSchema.safeParse({
      itemId: "start-setup-order",
      value: "yes",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        itemId: "start-setup-order",
        value: "yes",
      });
    }
  });

  it("trims itemId and rejects invalid payload", () => {
    expect(
      helpUsefulSubmitSchema.safeParse({
        itemId: "  start-setup-order  ",
        value: "no",
      }).success,
    ).toBe(true);
    expect(
      helpUsefulSubmitSchema.safeParse({ itemId: "", value: "yes" }).success,
    ).toBe(false);
    expect(
      helpUsefulSubmitSchema.safeParse({
        itemId: "start-setup-order",
        value: "meh",
      }).success,
    ).toBe(false);
  });
});

describe("helpUsefulSessionStorageKey", () => {
  it("namespaces by item id", () => {
    expect(helpUsefulSessionStorageKey("start-what")).toBe(
      "captain.help.useful.start-what",
    );
  });
});
