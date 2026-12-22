/**
 * Tool layer must not export user-facing English sentences — refusals use codes only.
 */
import { describe, expect, it } from "vitest";

import * as aiToolsShared from "@/lib/captain/ai/ai-tools-shared";
import {
  invalidToolInput,
  refuseCantSee,
  refuseUnimplementedTool,
} from "@/lib/captain/ai/ai-tools-shared";

const USER_FACING_SENTENCE = /\b(I can't|can't see that yet|I cannot see)\b/i;

describe("ai-tools-shared user-facing copy", () => {
  it("does not export AI_CANT_SEE_YET or similar sentence constants", () => {
    expect("AI_CANT_SEE_YET" in aiToolsShared).toBe(false);
    for (const value of Object.values(aiToolsShared)) {
      if (typeof value !== "string") continue;
      expect(value).not.toMatch(USER_FACING_SENTENCE);
    }
  });

  it("refusal helpers return machine codes only (no message field)", () => {
    for (const result of [
      refuseUnimplementedTool("query_actuals"),
      refuseCantSee("query_holdings"),
      invalidToolInput("query_cash"),
    ]) {
      expect(result.ok).toBe(false);
      expect(result).not.toHaveProperty("message");
      expect(result.code).toMatch(/^(cant_see|not_implemented|invalid_input)$/);
    }
  });
});
