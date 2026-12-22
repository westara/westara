import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearAskPanelSession,
  readAskPanelSession,
  resetAskPanelSessionMemoryForTests,
  writeAskPanelSession,
} from "@/lib/captain/ai/ai-ask-panel-session-shared";

function createSessionStorageMock() {
  const store = new Map<string, string>();
  return {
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

const scope = { userId: "captain-1", conversationKey: "me:solo:1" };

function AskPanelReopenPreview() {
  const snapshot = readAskPanelSession(scope);
  return (
    <div data-testid="ask-panel-reopen-preview">
      <span data-testid="draft">{snapshot?.draft ?? ""}</span>
      <span data-testid="message-count">{snapshot?.messages.length ?? 0}</span>
    </div>
  );
}

describe("Ask panel session reopen preview", () => {
  beforeEach(() => {
    vi.stubGlobal("sessionStorage", createSessionStorageMock());
    resetAskPanelSessionMemoryForTests();
  });

  afterEach(() => {
    clearAskPanelSession();
    vi.unstubAllGlobals();
  });

  it("shows the same draft and messages after a simulated close and reopen", () => {
    writeAskPanelSession({
      version: 1,
      savedAt: Date.now(),
      userId: scope.userId,
      conversationKey: scope.conversationKey,
      surface: "ask",
      draft: "Wie war ",
      scrollTop: 88,
      messages: [
        {
          id: "u1",
          role: "user",
          parts: [{ type: "text", text: "Wie war der Monat?" }],
        },
      ],
    });

    const firstOpen = renderToStaticMarkup(
      createElement(AskPanelReopenPreview),
    );
    expect(firstOpen).toContain('data-testid="draft"');
    expect(firstOpen).toContain("Wie war ");
    expect(firstOpen).toContain('data-testid="message-count"');
    expect(firstOpen).toContain(">1<");

    resetAskPanelSessionMemoryForTests();

    const secondOpen = renderToStaticMarkup(
      createElement(AskPanelReopenPreview),
    );
    expect(secondOpen).toContain("Wie war ");
    expect(secondOpen).toContain(">1<");
  });
});
