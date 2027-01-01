/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { replace, fetchResult, fetchJson, track } = vi.hoisted(() => ({
  replace: vi.fn(),
  fetchResult: vi.fn(),
  fetchJson: vi.fn(),
  track: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/onboarding",
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/captain-fetch-shared", async (original) => ({
  ...(await original<typeof import("@/lib/api/captain-fetch-shared")>()),
  captainFetchResult: fetchResult,
  captainFetchJson: fetchJson,
}));
vi.mock("@/hooks/use-onboarding-funnel-analytics", () => ({
  useOnboardingFunnelAnalytics: () => ({
    syncContext: () => undefined,
    trackStepCompleted: track,
    getTotalDurationMs: () => 1000,
  }),
}));
vi.mock("@/components/onboarding/calm-onboarding-shell", () => ({
  CALM_QUESTION_ID: "calm-question",
  CalmHeading: ({ title }: { title: React.ReactNode }) => (
    <h1 id="calm-question">{title}</h1>
  ),
  CalmOnboardingShell: ({
    children,
    step,
    total,
    onBack,
  }: {
    children: React.ReactNode;
    step: number;
    total: number;
    onBack?: () => void;
  }) => (
    <main data-step={`${step}/${total}`}>
      {onBack ? (
        <button type="button" data-testid="back" onClick={onBack}>
          back
        </button>
      ) : null}
      {children}
    </main>
  ),
}));
vi.mock("@/components/auth/bridge-marketing-preview", () => ({
  BridgeMarketingPreview: () => <div data-testid="sample-figures" />,
}));

import { CalmOnboardingFlow } from "@/components/onboarding/calm-onboarding-flow";
import { PLACEHOLDER_DISPLAY_NAME } from "@/lib/captain/profile/placeholder-name-shared";
import {
  readCalmAssistantChoice,
  saveCalmAssistantChoice,
} from "@/lib/onboarding/calm-assistant-choice-client";
import {
  readCalmDraft,
  writeCalmDraft,
} from "@/lib/onboarding/calm-onboarding-draft-client";
import en from "@/messages/en.json";

const copy = en.calmOnboarding;
/** The words of a headline without the marks for its italic part. */
const plain = (text: string) => text.replace(/<\/?em>/g, "");
const EMAIL = "alex@example.com";
let root: Root;
let host: HTMLDivElement;

function render(props: Partial<Parameters<typeof CalmOnboardingFlow>[0]> = {}) {
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="Europe/Berlin"
      >
        <CalmOnboardingFlow
          userId="user-1"
          sessionEmail={EMAIL}
          displayName=""
          storedFocus="unified"
          screens={["name", "focus", "assistant", "data"]}
          mcpEnabled
          {...props}
        />
      </NextIntlClientProvider>,
    ),
  );
}

const title = () => host.querySelector("h1")?.textContent;
const button = (label: string) =>
  [...host.querySelectorAll("button")].find(
    (node) => node.textContent === label,
  ) as HTMLButtonElement;

async function press(label: string) {
  await act(async () => {
    button(label).click();
    await Promise.resolve();
  });
}

async function choose(value: string) {
  await act(async () =>
    host.querySelector<HTMLInputElement>(`input[value="${value}"]`)?.click(),
  );
}

async function typeName(value: string) {
  const input = host.querySelector("#calm-name") as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const saved = () => JSON.parse(fetchResult.mock.calls[0]?.[1].body as string);

/** Skips to the last screen. */
async function toData() {
  await press(copy.skip);
  await press(copy.skip);
  await press(copy.assistant.none);
}

beforeEach(() => {
  window.localStorage.clear();
  writeCalmDraft("");
  replace.mockReset();
  track.mockReset();
  fetchResult.mockReset().mockResolvedValue({ ok: true, data: {} });
  fetchJson.mockReset().mockResolvedValue({});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("calm first screens", () => {
  it("asks four questions, saves once, and opens the chosen place", async () => {
    render();
    expect(title()).toBe(plain(copy.name.title));
    expect(button(copy.continue).disabled).toBe(true);
    await typeName("Alex");
    await press(copy.continue);

    expect(title()).toBe(plain(copy.focus.title));
    expect(button(copy.continue).disabled).toBe(true);
    await choose("household");
    await press(copy.continue);

    expect(title()).toBe(plain(copy.assistant.title));
    // The question names its group of answers.
    expect(
      host.querySelector("fieldset")?.getAttribute("aria-labelledby"),
    ).toBe(host.querySelector("h1")?.id);
    // Built-in is selected by default; MCP is opt-in alongside it.
    expect(
      host.querySelector<HTMLInputElement>('input[value="builtin"]')?.checked,
    ).toBe(true);
    expect(
      host.querySelector<HTMLInputElement>('input[value="mcp"]')?.checked,
    ).toBe(false);
    await choose("mcp");
    await press(copy.continue);

    expect(title()).toBe(plain(copy.data.title));
    expect(fetchResult).not.toHaveBeenCalled();
    await choose("account");
    await press(copy.continue);

    expect(fetchResult).toHaveBeenCalledTimes(1);
    expect(fetchResult.mock.calls[0]?.[0]).toBe("/api/onboarding/complete");
    expect(saved()).toMatchObject({
      profile: { displayName: "Alex" },
      captainFocus: "household",
      portfolioChoice: "fresh",
    });
    expect(replace).toHaveBeenCalledWith(
      "/bridge?setup=1&from=onboarding&add=account",
    );
    expect(readCalmAssistantChoice("user-1")).toBe("mcp");
    expect(fetchJson).not.toHaveBeenCalled();
  });

  it("shows the crane until there is a name, then its first letter", async () => {
    render();
    const disc = () =>
      host.querySelector('[data-testid="calm-avatar"]') as HTMLElement;
    // Decorative: the field already says who this is about.
    expect(disc().getAttribute("aria-hidden")).toBe("true");
    expect(disc().querySelector("img")).not.toBeNull();
    await typeName("marie");
    expect(disc().textContent).toBe("M");
    expect(disc().querySelector("img")).toBeNull();
    await typeName("  ");
    expect(disc().textContent).toBe("");
    expect(disc().querySelector("img")).not.toBeNull();
  });

  it("shows the picture only at the end", async () => {
    render();
    await press(copy.skip);
    expect(host.querySelector('[data-testid="calm-sources"]')).toBeNull();
    await press(copy.skip);
    await press(copy.assistant.none);
    const picture = host.querySelector('[data-testid="calm-sources"]');
    expect(picture?.getAttribute("aria-hidden")).toBe("true");
    // No figures: nothing here may be read as somebody's data.
    expect(picture?.textContent).toBe("");
    expect(picture?.querySelectorAll("circle")).toHaveLength(
      picture?.querySelectorAll("[data-source]").length ?? 0,
    );
  });

  it("saves the choice of what Westara is for", async () => {
    render({ storedFocus: "unified", screens: ["focus", "data"] });
    await choose("portfolio");
    await press(copy.continue);
    await choose("import");
    await press(copy.continue);
    expect(saved()).toMatchObject({
      captainFocus: "portfolio",
      portfolioChoice: "import",
    });
    expect(replace.mock.calls[0]?.[0]).toMatch(/import/);
  });

  it("keeps the stored focus and asks nothing twice when all is skipped", async () => {
    render({ storedFocus: "household" });
    await toData();
    await press(copy.data.later);
    expect(saved()).toMatchObject({
      captainFocus: "household",
      portfolioChoice: "fresh",
      analytics: { exploreFirst: true, skippedAtStep: "portfolio" },
    });
    // The stored marker for "no name given"; the app never shows it.
    expect(saved().profile.displayName).toBe(PLACEHOLDER_DISPLAY_NAME);
    expect(fetchJson).toHaveBeenCalledWith("/api/settings/name-prompt", {
      method: "DELETE",
    });
    expect(replace).toHaveBeenCalledWith("/bridge?setup=1&from=onboarding");
  });

  it("offers the own-client answer only while the connector is on", async () => {
    render({ screens: ["assistant"] });
    expect(host.textContent).toContain(copy.assistant.builtin);
    expect(host.textContent).toContain(copy.assistant.mcp);
    expect(host.textContent).not.toMatch(/Claude|ChatGPT|Grok/);
    expect(host.querySelector('input[value="mcp"]')).not.toBeNull();

    act(() => root.unmount());
    root = createRoot(host);
    render({ screens: ["assistant"], mcpEnabled: false });
    expect(host.querySelector('input[value="builtin"]')).not.toBeNull();
    expect(host.querySelector('input[value="mcp"]')).toBeNull();
    expect(host.textContent).not.toContain(copy.assistant.mcp);
    expect(button(copy.assistant.none)).toBeDefined();
  });

  it("explains both assistant options on the cards and keeps the AI data-sharing note", () => {
    render({ screens: ["assistant"] });
    expect(host.textContent).toContain(copy.assistant.builtinHint);
    expect(host.textContent).toContain(copy.assistant.mcpHint);
    const none = button(copy.assistant.none);
    const hint = host.querySelector(
      `#${none.getAttribute("aria-describedby")}`,
    );
    expect(hint?.id).toBe("calm-none-hint");
    expect(hint?.textContent).toBe(copy.assistant.noneHint);
    expect(copy.assistant.noneHint).toContain("Ask Westara");
  });

  it("clears an earlier AI pick on 'no'", async () => {
    saveCalmAssistantChoice("user-1", "mcp");
    render({ screens: ["assistant"] });
    await press(copy.assistant.none);
    expect(readCalmAssistantChoice("user-1")).toBeNull();
  });

  it("offers real data paths plus a disabled Open Banking preview card on the final step", async () => {
    render();
    await toData();
    expect(host.querySelector('input[value="import"]')).not.toBeNull();
    expect(host.querySelector('input[value="account"]')).not.toBeNull();
    expect(host.querySelector('input[value="sample"]')).toBeNull();
    const openBanking = host.querySelector<HTMLInputElement>(
      'input[value="openBanking"]',
    );
    expect(openBanking?.disabled).toBe(true);
    expect(host.textContent).toContain(copy.data.openBanking);
    expect(host.textContent).toContain(copy.data.openBankingSoonBadge);
  });

  it("keeps every answer when saving fails", async () => {
    fetchResult.mockResolvedValue({ ok: false, status: 500 });
    render();
    await typeName("Alex");
    await press(copy.continue);
    await press(copy.skip);
    await press(copy.assistant.none);
    await choose("import");
    await press(copy.continue);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(copy.failed);
    expect(replace).not.toHaveBeenCalled();
    expect(
      host.querySelector<HTMLInputElement>('input[value="import"]')?.checked,
    ).toBe(true);

    fetchResult.mockClear().mockResolvedValue({ ok: true, data: {} });
    await press(copy.continue);
    expect(saved().profile.displayName).toBe("Alex");
  });

  it("goes back without losing the answer", async () => {
    render();
    expect(host.querySelector('[data-testid="back"]')).toBeNull();
    await typeName("Alex");
    await press(copy.continue);
    await press("back");
    expect(host.querySelector<HTMLInputElement>("#calm-name")?.value).toBe(
      "Alex",
    );
  });

  it("reports steps without a name or an email address", async () => {
    render();
    await typeName("Alex");
    await press(copy.continue);
    await press(copy.skip);
    expect(track.mock.calls.map(([step]) => step)).toEqual([
      "profile",
      "focus",
    ]);
    expect(JSON.stringify(track.mock.calls)).not.toMatch(/Alex|example\.com/);
  });

  it("stays on the last question while the dashboard loads", async () => {
    render();
    await typeName("Alex");
    await press(copy.continue);
    await press(copy.skip);
    await press(copy.assistant.none);
    await press(copy.data.later);
    await vi.waitFor(() => expect(replace).toHaveBeenCalled());
    // Not back to "What should we call you?" for the seconds this takes.
    expect(title()).toBe(plain(copy.data.title));
    expect(readCalmDraft()).not.toBe("");

    act(() => root.unmount());
    expect(readCalmDraft()).toBe("");
    root = createRoot(host);
  });

  it("stores a skipped name before it opens the dashboard", async () => {
    let settle: () => void = () => undefined;
    fetchJson.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        settle = resolve;
      }),
    );
    render();
    await press(copy.skip);
    await press(copy.skip);
    await press(copy.assistant.none);
    await press(copy.data.later);
    await vi.waitFor(() => expect(fetchJson).toHaveBeenCalled());
    expect(replace).not.toHaveBeenCalled();
    await act(async () => settle());
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("asks an invited partner with a known name nothing", async () => {
    await act(async () => render({ displayName: "Kim", screens: [] }));
    await act(async () => Promise.resolve());
    expect(fetchResult).toHaveBeenCalledTimes(1);
    expect(saved().profile.displayName).toBe("Kim");
    expect(replace).toHaveBeenCalledWith("/bridge?setup=1&from=onboarding");
  });
});

describe("calm assistant answer reaches the server", () => {
  it('sends assistant "none" when the person picks no AI', async () => {
    render();
    await toData();
    await choose("account");
    await press(copy.continue);

    expect(fetchResult.mock.calls[0]?.[0]).toBe("/api/onboarding/complete");
    expect(saved().assistant).toBe("none");
  });

  it('sends assistant "builtin" by default when MCP is not toggled', async () => {
    render();
    await press(copy.skip);
    await press(copy.skip);
    await press(copy.continue);
    await choose("account");
    await press(copy.continue);

    expect(saved().assistant).toBe("builtin");
  });

  it("allows selecting MCP alongside default built-in, saving MCP card + keeping built-in on", async () => {
    render({ screens: ["assistant", "data"] });
    expect(
      host.querySelector<HTMLInputElement>('input[value="builtin"]')?.checked,
    ).toBe(true);
    expect(
      host.querySelector<HTMLInputElement>('input[value="mcp"]')?.checked,
    ).toBe(false);

    await choose("mcp");
    expect(
      host.querySelector<HTMLInputElement>('input[value="builtin"]')?.checked,
    ).toBe(true);
    expect(
      host.querySelector<HTMLInputElement>('input[value="mcp"]')?.checked,
    ).toBe(true);

    await press(copy.continue);
    await choose("account");
    await press(copy.continue);

    expect(saved().assistant).toBe("mcp");
    expect(readCalmAssistantChoice("user-1")).toBe("mcp");
  });

  it("leaves the field out when the question was not asked", async () => {
    render({ screens: ["data"] });
    await choose("account");
    await press(copy.continue);

    expect(saved()).not.toHaveProperty("assistant");
  });
});
