import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

const messages: Record<string, string> = {
  "autoInsights.label": "Automatische KI-Einblicke",
  "autoInsights.help":
    "Westara formuliert die Hinweise „Neu für dich“ in der Übersicht automatisch mit KI (Anbieter: xAI, USA).",
  "autoInsights.learnMore": "Mehr erfahren",
  "autoInsights.saveFailed": "Einstellung nicht gespeichert",
};

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => messages[key] ?? key,
}));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: vi.fn() }),
}));

import { AiAutoInsightsSwitch } from "@/components/captain/intelligence/ai-auto-insights-switch";
import {
  AI_AUTO_INSIGHTS_HELP_HREF,
  autoInsightsOffFromResponse,
  toggleAutoInsightsOptimistic,
} from "@/lib/captain/ai/ai-auto-insights-toggle-shared";

function attr(html: string, name: string): string | undefined {
  return new RegExp(`${name}="([^"]*)"`).exec(html)?.[1];
}

describe("AiAutoInsightsSwitch", () => {
  it("renders an on switch by default, linked to its visible label and help", () => {
    const html = renderToStaticMarkup(
      <AiAutoInsightsSwitch initialOff={false} />,
    );
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("Automatische KI-Einblicke");
    const labelledBy = attr(html, "aria-labelledby");
    const describedBy = attr(html, "aria-describedby");
    expect(labelledBy).toBeTruthy();
    expect(describedBy).toBeTruthy();
    expect(html).toContain(`id="${labelledBy}"`);
    expect(html).toContain(`id="${describedBy}"`);
    expect(html).toContain(`href="${AI_AUTO_INSIGHTS_HELP_HREF}"`);
    expect(html).toContain("Mehr erfahren");
  });

  it("shows off when the user objected", () => {
    const html = renderToStaticMarkup(<AiAutoInsightsSwitch initialOff />);
    expect(html).toContain('aria-checked="false"');
  });
});

describe("toggleAutoInsightsOptimistic", () => {
  it("paints the new value at once and keeps it when the server confirms", async () => {
    const painted: boolean[] = [];
    const onError = vi.fn();
    const result = await toggleAutoInsightsOptimistic({
      previousOff: false,
      nextOff: true,
      apply: (off) => painted.push(off),
      persist: async (off) => off,
      onError,
    });
    expect(result).toBe(true);
    expect(painted).toEqual([true]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("rolls back and reports once on a 500", async () => {
    const painted: boolean[] = [];
    const onError = vi.fn();
    const failure = Object.assign(new Error("Server error"), { status: 500 });
    const result = await toggleAutoInsightsOptimistic({
      previousOff: false,
      nextOff: true,
      apply: (off) => painted.push(off),
      persist: async () => {
        throw failure;
      },
      onError,
    });
    expect(result).toBe(false);
    expect(painted).toEqual([true, false]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(failure);
  });

  it("follows the stored value when the server disagrees", async () => {
    const painted: boolean[] = [];
    await toggleAutoInsightsOptimistic({
      previousOff: true,
      nextOff: false,
      apply: (off) => painted.push(off),
      persist: async () => true,
      onError: vi.fn(),
    });
    expect(painted).toEqual([false, true]);
  });
});

describe("autoInsightsOffFromResponse", () => {
  it("reads the boolean or falls back", () => {
    expect(autoInsightsOffFromResponse({ autoInsightsOff: true }, false)).toBe(
      true,
    );
    expect(autoInsightsOffFromResponse({ ok: true }, false)).toBe(false);
    expect(autoInsightsOffFromResponse(null, true)).toBe(true);
  });

  it("says in the help that automatic processing stops and self-started AI still sends data", () => {
    const en = enMessages.grokHub.autoInsights.help;
    const de = deMessages.grokHub.autoInsights.help;
    expect(en.startsWith("When this is off, Westara does not use AI")).toBe(
      true,
    );
    expect(en).toContain("such as Ask Westara, still send the data needed");
    expect(en).not.toContain("only covers these notes");
    expect(de.startsWith("Ist der Schalter aus, nutzt Westara keine KI")).toBe(
      true,
    );
    expect(de).toContain("etwa Westara fragen, senden weiterhin");
    expect(de).not.toContain("gilt nur für diese Hinweise");
  });
});
