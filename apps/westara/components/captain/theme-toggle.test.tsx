/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeToggle } from "@/components/captain/theme-toggle";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const copy: Record<string, string> = {
  nightWatch: "Dark",
  nightShort: "Dark",
  dayWatch: "Light",
  dayShort: "Light",
  system: "System",
  autoShort: "Auto",
  displayModeAria: "Display mode",
};

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => copy[key] ?? key,
}));

vi.mock("@/hooks/use-captain-theme", () => ({
  useCaptainTheme: () => ({
    preference: "system",
    resolvedTheme: "dark",
    mounted: true,
    selectTheme: vi.fn(),
  }),
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function render(props: { systemAsText?: boolean } = {}) {
  await act(async () => {
    root.render(createElement(ThemeToggle, { variant: "sidebar", ...props }));
  });
}

function systemButton(): HTMLButtonElement {
  const button = host.querySelector('button[aria-label="System"]');
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error("system segment missing");
  }
  return button;
}

describe("ThemeToggle sidebar", () => {
  it("shows the monitor icon for system when the menu has room for a glyph", async () => {
    await render();
    const system = systemButton();
    expect(system.querySelector("svg")).not.toBeNull();
    expect(system.textContent).toContain("Auto");
  });

  it("replaces the monitor icon with Auto on the phone account sheet", async () => {
    await render({ systemAsText: true });
    const system = systemButton();
    expect(system.querySelector("svg")).toBeNull();
    expect(system.textContent).toBe("Auto");
    expect(host.querySelector('button[aria-label="Dark"] svg')).not.toBeNull();
    expect(host.querySelector('button[aria-label="Light"] svg')).not.toBeNull();
  });
});
