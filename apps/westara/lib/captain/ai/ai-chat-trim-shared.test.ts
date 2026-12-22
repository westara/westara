import { describe, expect, it } from "vitest";

import {
  AI_CHAT_KEEP_RECENT_MESSAGES,
  trimChatMessagesForModel,
} from "@/lib/captain/ai/ai-chat-trim-shared";

describe("trimChatMessagesForModel", () => {
  it("keeps short histories intact", () => {
    const messages = [
      { role: "user" as const, content: "Hello" },
      { role: "assistant" as const, content: "Hi" },
    ];
    expect(trimChatMessagesForModel(messages)).toEqual(messages);
  });

  it("summarizes older turns and keeps recent messages", () => {
    const messages = Array.from(
      { length: AI_CHAT_KEEP_RECENT_MESSAGES + 4 },
      (_, i) => ({
        role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
        content: `message-${i}`,
      }),
    );

    const trimmed = trimChatMessagesForModel(messages);
    expect(trimmed).toHaveLength(AI_CHAT_KEEP_RECENT_MESSAGES + 1);
    expect(trimmed[0]?.role).toBe("user");
    expect(trimmed[0]?.content).toContain("Earlier conversation summary");
    expect(trimmed.at(-1)?.content).toBe("message-15");
  });
});
