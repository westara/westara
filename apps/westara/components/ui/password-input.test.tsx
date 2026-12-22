/**
 * @vitest-environment happy-dom
 */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PasswordInput } from "@/components/ui/password-input";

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

function Controlled() {
  const [value, setValue] = useState("geheim-passwort-123");
  return createElement(
    "form",
    { onSubmit: onSubmitSpy },
    createElement(PasswordInput, {
      id: "pw",
      value,
      onChange: (e: { target: { value: string } }) => setValue(e.target.value),
      autoComplete: "new-password",
      showLabel: "Passwort anzeigen",
      hideLabel: "Passwort verbergen",
    }),
  );
}

const onSubmitSpy = vi.fn((e: Event) => e.preventDefault());

function getInput() {
  return host.querySelector("input#pw") as HTMLInputElement;
}
function getToggle() {
  return host.querySelector(
    "button[data-slot='password-toggle']",
  ) as HTMLButtonElement;
}

describe("PasswordInput show/hide toggle", () => {
  it("is a non-submitting, labelled toggle button", () => {
    act(() => root.render(createElement(Controlled)));
    const btn = getToggle();
    expect(btn.getAttribute("type")).toBe("button");
    expect(btn.getAttribute("aria-label")).toBe("Passwort anzeigen");
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(btn.getAttribute("aria-controls")).toBe("pw");
    expect(btn.className).toContain("size-11");
    expect(btn.disabled).toBe(false);
  });

  it("flips type password <-> text without submitting the form", () => {
    act(() => root.render(createElement(Controlled)));
    expect(getInput().type).toBe("password");
    act(() => getToggle().click());
    expect(getInput().type).toBe("text");
    expect(getToggle().getAttribute("aria-pressed")).toBe("true");
    expect(getToggle().getAttribute("title")).toBe("Passwort verbergen");
    act(() => getToggle().click());
    expect(getInput().type).toBe("password");
    expect(getToggle().getAttribute("aria-pressed")).toBe("false");
    expect(onSubmitSpy).not.toHaveBeenCalled();
    expect(getInput().value).toBe("geheim-passwort-123");
  });

  it("re-writes the value on reveal so WebKit drops autofilled-and-obscured masking", () => {
    act(() => root.render(createElement(Controlled)));
    const input = getInput();
    const proto = Object.getPrototypeOf(input) as HTMLInputElement;
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (!desc?.set || !desc.get) throw new Error("no value descriptor");
    const writes: string[] = [];
    const getter = desc.get;
    const setter = desc.set;
    Object.defineProperty(input, "value", {
      configurable: true,
      get() {
        return getter.call(this);
      },
      set(v: string) {
        writes.push(v);
        setter.call(this, v);
      },
    });
    act(() => getToggle().click());
    expect(writes).toContain("geheim-passwort-123");
    expect(input.value).toBe("geheim-passwort-123");
  });

  it("keeps focus and caret in the field when the eye is pressed", () => {
    act(() => root.render(createElement(Controlled)));
    const input = getInput();
    input.focus();
    input.setSelectionRange(3, 3);
    const down = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      getToggle().dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(true);
    act(() => getToggle().click());
    expect(document.activeElement).toBe(input);
    expect(input.type).toBe("text");
    expect(input.selectionStart).toBe(3);
    expect(input.selectionEnd).toBe(3);
  });

  it("supports controlled visibility (login forms)", () => {
    const onVisibleChange = vi.fn();
    act(() =>
      root.render(
        createElement(PasswordInput, {
          id: "pw",
          value: "x",
          onChange: () => {},
          visible: false,
          onVisibleChange,
          showLabel: "Show password",
          hideLabel: "Hide password",
        }),
      ),
    );
    act(() => getToggle().click());
    expect(onVisibleChange).toHaveBeenCalledWith(true);
  });
});
