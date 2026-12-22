/**
 * @vitest-environment happy-dom
 */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlatformRuntimeFlagRow } from "@/components/ops/platform-runtime-settings-fields";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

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

function render(node: ReactNode) {
  act(() => {
    root.render(node);
  });
}

function labelEl(): HTMLElement {
  const label = host.querySelector("p");
  if (!(label instanceof HTMLElement) || !label.id) {
    throw new Error("missing flag label");
  }
  return label;
}

function controlGroup(): HTMLElement {
  const id = labelEl().id;
  const group = [...host.querySelectorAll("fieldset")].find(
    (node) => node.getAttribute("aria-labelledby") === id,
  );
  if (!(group instanceof HTMLElement)) {
    throw new Error("missing control group");
  }
  return group;
}

function buttonNamed(name: string): HTMLButtonElement {
  const button = [...controlGroup().querySelectorAll("button")].find(
    (node) => node.textContent?.trim() === name,
  );
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`missing ${name}`);
  }
  return button;
}

describe("PlatformRuntimeFlagRow", () => {
  it("keeps sibling English labels and names the control group from the visible label", () => {
    const onChange = vi.fn();
    render(
      createElement(PlatformRuntimeFlagRow, {
        label: "Stripe subscriptions",
        title: "STRIPE_SUBSCRIPTIONS_ENABLED hard-off in env",
        value: null,
        effective: false,
        onChange,
      }),
    );

    expect(labelEl().textContent).toBe("Stripe subscriptions");
    expect(labelEl().getAttribute("title")).toBe(
      "STRIPE_SUBSCRIPTIONS_ENABLED hard-off in env",
    );
    expect(host.textContent).toContain("Env / default");
    expect(host.textContent).toContain("Effective off");
    expect(controlGroup().getAttribute("aria-busy")).toBeNull();
    expect(buttonNamed("Default").getAttribute("aria-pressed")).toBe("true");
    expect(buttonNamed("On").getAttribute("aria-pressed")).toBe("false");
    expect(buttonNamed("Off").getAttribute("aria-pressed")).toBe("false");
    expect(buttonNamed("On").disabled).toBe(false);

    act(() => {
      buttonNamed("On").click();
    });
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("shows Default off for a null referral flag without renaming On, Off, or Default", () => {
    render(
      createElement(PlatformRuntimeFlagRow, {
        label: "Referral rewards",
        title: "REFERRAL_REWARDS_ENABLED hard-off in env",
        value: null,
        effective: false,
        choiceLabels: { envDefault: "Default off" },
        onChange: vi.fn(),
      }),
    );

    expect(host.textContent).toContain("Default off");
    expect(host.textContent).not.toContain("Env / default");
    expect(buttonNamed("Default").textContent?.trim()).toBe("Default");
    expect(buttonNamed("On").textContent?.trim()).toBe("On");
    expect(buttonNamed("Off").textContent?.trim()).toBe("Off");
  });

  it("keeps Ops, effective, and env hard-off readable when the controls are busy or locked", () => {
    const { rerender } = {
      rerender: (node: ReactNode) => {
        act(() => {
          root.render(node);
        });
      },
    };

    rerender(
      createElement(PlatformRuntimeFlagRow, {
        label: "Referral rewards",
        title: "REFERRAL_REWARDS_ENABLED hard-off in env",
        value: true,
        effective: false,
        hardOff: true,
        choiceLabels: { envDefault: "Default off" },
        onChange: vi.fn(),
      }),
    );

    const chips = labelEl().parentElement;
    expect(labelEl().getAttribute("title")).toBe(
      "REFERRAL_REWARDS_ENABLED hard-off in env",
    );
    expect(chips?.textContent).toContain("On (Ops)");
    expect(chips?.textContent).toContain("Effective off");
    expect(chips?.textContent).toContain("Env hard-off");
    expect(controlGroup().contains(chips)).toBe(false);
    expect(controlGroup().textContent).not.toContain("Env hard-off");
    expect(buttonNamed("On").disabled).toBe(true);
    expect(buttonNamed("Off").disabled).toBe(true);
    expect(buttonNamed("Default").disabled).toBe(false);
    expect(buttonNamed("On").getAttribute("aria-pressed")).toBe("true");
    expect(controlGroup().getAttribute("aria-busy")).toBeNull();

    rerender(
      createElement(PlatformRuntimeFlagRow, {
        label: "Referral rewards",
        title: "REFERRAL_REWARDS_ENABLED hard-off in env",
        value: true,
        effective: false,
        hardOff: true,
        disabled: true,
        choiceLabels: { envDefault: "Default off" },
        onChange: vi.fn(),
      }),
    );

    expect(host.textContent).toContain("On (Ops)");
    expect(host.textContent).toContain("Effective off");
    expect(host.textContent).toContain("Env hard-off");
    expect(controlGroup().getAttribute("aria-busy")).toBe("true");
    expect(buttonNamed("Default").disabled).toBe(true);
    expect(buttonNamed("On").getAttribute("aria-pressed")).toBe("true");
  });
});
