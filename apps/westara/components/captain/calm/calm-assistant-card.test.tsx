/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CalmAssistantCard } from "@/components/captain/calm/calm-assistant-card";
import {
  readCalmAssistantChoice,
  saveCalmAssistantChoice,
} from "@/lib/onboarding/calm-assistant-choice-client";
import en from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;

function render(userId = "user-1") {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CalmAssistantCard userId={userId} />
      </NextIntlClientProvider>,
    ),
  );
}

const card = () => host.querySelector('[data-testid="calm-assistant-card"]');

beforeEach(() => {
  window.localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("connect-your-assistant card", () => {
  it("appears only after choosing an own client, and only for that captain", () => {
    render();
    expect(card()).toBeNull();
    act(() => saveCalmAssistantChoice("user-1", "mcp"));
    expect(card()?.textContent).toContain(
      en.calmOnboarding.assistantCard.title,
    );
    render("user-2");
    expect(card()).toBeNull();
  });

  it("stays away for the built-in assistant and for old vendor picks", () => {
    saveCalmAssistantChoice("user-1", "builtin");
    render();
    expect(card()).toBeNull();
    for (const old of ["claude", "chatgpt", "grok"]) {
      window.localStorage.setItem("westara.calm-assistant.user-1", old);
      expect(readCalmAssistantChoice("user-1")).toBeNull();
      render();
      expect(card()).toBeNull();
    }
  });

  it("links to the connected apps page and promises reading only", () => {
    saveCalmAssistantChoice("user-1", "mcp");
    render();
    expect(card()?.querySelector("a")?.getAttribute("href")).toBe(
      "/settings/connected-apps",
    );
    expect(card()?.textContent).toContain(en.calmOnboarding.assistantCard.body);
  });

  it("stays away once dismissed", () => {
    saveCalmAssistantChoice("user-1", "mcp");
    render();
    act(() =>
      host
        .querySelector<HTMLButtonElement>(
          '[data-testid="calm-assistant-card-dismiss"]',
        )
        ?.click(),
    );
    expect(card()).toBeNull();
    expect(readCalmAssistantChoice("user-1")).toBeNull();
  });
});
