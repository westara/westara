import { describe, expect, it } from "vitest";

import {
  AI_MAX_MESSAGE_CHARS,
  AI_MAX_MESSAGES_PER_REQUEST,
} from "@/lib/captain/ai/ai-assistant-shared";
import {
  latestStoredUserText,
  redactStoredMessagesForModel,
  resolveChatPeriod,
  uiMessagesToStored,
  validateAiChatMessageLimits,
} from "@/lib/captain/ai/ai-chat-messages-shared";

function textMessage(
  role: "user" | "assistant",
  text: string,
): {
  id: string;
  role: "user" | "assistant";
  parts: { type: "text"; text: string }[];
} {
  return {
    id: `m-${role}-${text.slice(0, 8)}`,
    role,
    parts: [{ type: "text", text }],
  };
}

describe("uiMessagesToStored", () => {
  it("extracts text parts and drops empty content", () => {
    const stored = uiMessagesToStored([
      textMessage("user", "hello"),
      textMessage("assistant", "  "),
      { id: "sys", role: "system", parts: [{ type: "text", text: "ignore" }] },
    ] as never);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ role: "user", content: "hello" });
  });

  it("returns the latest user text for Ask tools", () => {
    expect(
      latestStoredUserText([
        { role: "user", content: "first" },
        { role: "assistant", content: "ok" },
        { role: "user", content: "Mark Giro as joint" },
      ]),
    ).toBe("Mark Giro as joint");
  });

  it("tolerates missing parts arrays", () => {
    const stored = uiMessagesToStored([
      { id: "u1", role: "user", parts: undefined },
    ] as never);
    expect(stored).toEqual([]);
  });
});

describe("validateAiChatMessageLimits", () => {
  it("requires a non-empty message array", () => {
    expect(validateAiChatMessageLimits([] as never)?.error).toBe(
      "messages required",
    );
  });

  it("rejects whitespace-only payloads after normalization", () => {
    const err = validateAiChatMessageLimits([
      textMessage("user", "   "),
    ] as never);
    expect(err?.error).toBe("messages required");
  });

  it("enforces max message count", () => {
    const messages = Array.from(
      { length: AI_MAX_MESSAGES_PER_REQUEST + 1 },
      (_, i) => textMessage("user", `m-${i}`),
    );
    expect(validateAiChatMessageLimits(messages as never)?.error).toContain(
      "Too many messages",
    );
  });

  it("enforces per-message char limit", () => {
    const err = validateAiChatMessageLimits([
      textMessage("user", "x".repeat(AI_MAX_MESSAGE_CHARS + 1)),
    ] as never);
    expect(err?.error).toContain("Message too long");
  });

  it("accepts a normal turn", () => {
    expect(
      validateAiChatMessageLimits([textMessage("user", "Hi")] as never),
    ).toBeNull();
  });
});

describe("resolveChatPeriod", () => {
  it("defaults to current calendar year/month", () => {
    const now = new Date();
    expect(resolveChatPeriod(undefined)).toEqual({
      year: now.getFullYear(),
      month: now.getMonth() + 1,
    });
  });

  it("uses request year/month when provided", () => {
    expect(
      resolveChatPeriod({ mode: "equities", year: 2024, month: 6 }),
    ).toEqual({
      year: 2024,
      month: 6,
    });
  });
});

describe("redactStoredMessagesForModel", () => {
  it("strips a bare IBAN from user text bound for Grok", () => {
    const stored = [
      {
        role: "user" as const,
        content: "Why did DE89370400440532013000 get 900?",
        createdAt: "2026-09-01T00:00:00.000Z",
      },
    ];
    const [redacted] = redactStoredMessagesForModel(stored);
    expect(redacted?.content).not.toContain("DE89370400440532013000");
    expect(redacted?.content).toContain("[account]");
    expect(stored[0]?.content).toContain("DE89370400440532013000");
  });
});
