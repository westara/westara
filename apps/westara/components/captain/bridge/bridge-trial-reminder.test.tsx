/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BridgeTrialReminder } from "@/components/captain/bridge/bridge-trial-reminder";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

let host: HTMLDivElement;
let root: Root;

async function show(locale: "de" | "en", endsOn: string) {
  await act(async () => {
    root.render(
      <NextIntlClientProvider
        locale={locale}
        messages={{ notices: (locale === "de" ? de : en).notices }}
        timeZone="Europe/Berlin"
      >
        <BridgeTrialReminder endsOn={endsOn} />
      </NextIntlClientProvider>,
    );
  });
}

describe("BridgeTrialReminder", () => {
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}")),
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    push.mockClear();
  });

  it("names the end date and the Free plan, with one link to billing", async () => {
    await show("en", "2026-02-04");
    expect(host.textContent).toContain("Solo trial ends on");
    expect(host.textContent).toContain("2026");
    expect(host.textContent).toContain("continues on the Free plan");
    expect(host.querySelector('[role="alert"]')).toBeNull();
    const buttons = [...host.querySelectorAll("button")];
    expect(buttons).toHaveLength(2);
    act(() => buttons[0]?.click());
    expect(push).toHaveBeenCalledWith("/settings/billing");
  });

  it("closes at once, stores it on the server and stays closed", async () => {
    await show("de", "2026-02-05");
    expect(host.textContent).toContain("Kostenlos-Tarif");
    await act(async () => {
      [...host.querySelectorAll("button")].at(-1)?.click();
    });
    expect(host.textContent).toBe("");
    expect(fetch).toHaveBeenCalledWith(
      "/api/billing/signup-trial/reminder-dismiss",
      expect.objectContaining({ method: "POST" }),
    );
    // Remount from a cached page.
    await act(async () => root.render(null));
    await show("de", "2026-02-05");
    expect(host.textContent).toBe("");
  });
});
