import type { UIMessage } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ASK_PANEL_SESSION_STORAGE_KEY,
  ASK_PANEL_SESSION_TTL_MS,
  clearAllAskPanelSessionStorage,
  clearAskPanelSession,
  clearAskPanelSessionUnlessScope,
  isAskPanelSessionExpired,
  readAskPanelSession,
  resetAskPanelSessionMemoryForTests,
  sanitizeAskPanelMessagesForStorage,
  writeAskPanelSession,
} from "@/lib/captain/ai/ai-ask-panel-session-shared";

function createSessionStorageMock(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

const scopeA = { userId: "user-a", conversationKey: "me:hh-1:2" };
const scopeB = { userId: "user-a", conversationKey: "all:hh-1:2" };

const sampleMessage = {
  id: "m1",
  role: "user" as const,
  parts: [{ type: "text" as const, text: "Hallo" }],
};

describe("ai ask panel session storage", () => {
  beforeEach(() => {
    vi.stubGlobal("sessionStorage", createSessionStorageMock());
    resetAskPanelSessionMemoryForTests();
  });

  afterEach(() => {
    clearAskPanelSession();
    vi.unstubAllGlobals();
  });

  it("round-trips messages, surface, draft and scroll via sessionStorage", () => {
    const savedAt = Date.now();
    writeAskPanelSession({
      version: 1,
      savedAt,
      userId: scopeA.userId,
      conversationKey: scopeA.conversationKey,
      surface: "ask",
      draft: "partial ",
      scrollTop: 120,
      messages: [sampleMessage],
    });
    expect(readAskPanelSession(scopeA)).toEqual({
      version: 1,
      savedAt,
      userId: scopeA.userId,
      conversationKey: scopeA.conversationKey,
      surface: "ask",
      draft: "partial ",
      scrollTop: 120,
      messages: [sampleMessage],
    });
  });

  it("expires snapshots older than 12 hours", () => {
    const savedAt = Date.now() - ASK_PANEL_SESSION_TTL_MS - 1;
    expect(isAskPanelSessionExpired(savedAt)).toBe(true);
    writeAskPanelSession({
      version: 1,
      savedAt,
      userId: scopeA.userId,
      conversationKey: scopeA.conversationKey,
      surface: "ask",
      draft: "",
      scrollTop: 0,
      messages: [],
    });
    expect(readAskPanelSession(scopeA)).toBeNull();
  });

  it("clears on view switch (conversation key mismatch)", () => {
    writeAskPanelSession({
      version: 1,
      savedAt: Date.now(),
      userId: scopeA.userId,
      conversationKey: scopeA.conversationKey,
      surface: "ask",
      draft: "x",
      scrollTop: 0,
      messages: [sampleMessage],
    });
    clearAskPanelSessionUnlessScope(scopeB);
    expect(readAskPanelSession(scopeA)).toBeNull();
    expect(sessionStorage.getItem(ASK_PANEL_SESSION_STORAGE_KEY)).toBeNull();
  });

  it("clears stored session on logout-style user change", () => {
    writeAskPanelSession({
      version: 1,
      savedAt: Date.now(),
      userId: scopeA.userId,
      conversationKey: scopeA.conversationKey,
      surface: "recap",
      draft: "",
      scrollTop: 40,
      messages: [],
    });
    clearAskPanelSession();
    expect(readAskPanelSession(scopeA)).toBeNull();
  });

  it("stores text-only messages and drops tool parts", () => {
    writeAskPanelSession({
      version: 1,
      savedAt: Date.now(),
      userId: scopeA.userId,
      conversationKey: scopeA.conversationKey,
      surface: "ask",
      draft: "",
      scrollTop: 0,
      messages: [
        {
          id: "m-tool",
          role: "assistant",
          parts: [
            { type: "text", text: "Summary" },
            {
              type: "tool-invocation",
              toolInvocationId: "t1",
              toolName: "lookup",
              state: "result",
              result: { iban: "DE89370400440532013000" },
            },
          ],
        } as unknown as UIMessage,
      ],
    });
    const stored = readAskPanelSession(scopeA);
    expect(stored?.messages).toEqual([
      {
        id: "m-tool",
        role: "assistant",
        parts: [{ type: "text", text: "Summary" }],
      },
    ]);
    const raw = sessionStorage.getItem(ASK_PANEL_SESSION_STORAGE_KEY);
    expect(raw).not.toContain("iban");
    expect(raw).not.toContain("tool-invocation");
  });

  it("sanitizeAskPanelMessagesForStorage keeps user text only", () => {
    expect(
      sanitizeAskPanelMessagesForStorage([
        sampleMessage,
        {
          id: "m2",
          role: "assistant",
          parts: [{ type: "text", text: "Ok" }],
        },
      ]),
    ).toHaveLength(2);
  });

  it("clearAllAskPanelSessionStorage removes every ask-panel key", () => {
    sessionStorage.setItem(ASK_PANEL_SESSION_STORAGE_KEY, "{}");
    sessionStorage.setItem("westara.ask-panel.other.v1", "{}");
    clearAllAskPanelSessionStorage();
    expect(sessionStorage.getItem(ASK_PANEL_SESSION_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem("westara.ask-panel.other.v1")).toBeNull();
  });

  it("rejects invalid message payloads", () => {
    sessionStorage.setItem(
      ASK_PANEL_SESSION_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        savedAt: Date.now(),
        userId: scopeA.userId,
        conversationKey: scopeA.conversationKey,
        surface: "ask",
        draft: "",
        scrollTop: 0,
        messages: [{ id: "x", role: "system", parts: [] }],
      }),
    );
    expect(readAskPanelSession(scopeA)).toBeNull();
  });
});
