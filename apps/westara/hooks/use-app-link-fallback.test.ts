/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  APP_LINK_WAIT_MS,
  useAppLinkFallback,
} from "@/hooks/use-app-link-fallback";

let root: Root;
const seen = vi.fn<(link: ReturnType<typeof useAppLinkFallback>) => void>();

function Probe() {
  seen(useAppLinkFallback());
  return null;
}

const link = () => {
  const latest = seen.mock.lastCall?.[0];
  if (!latest) throw new Error("not rendered");
  return latest;
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(Probe)));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = () => act(() => vi.advanceTimersByTime(APP_LINK_WAIT_MS));

describe("useAppLinkFallback", () => {
  it("says so when no app took the link", () => {
    act(() => link().onOpen());
    expect(link().unopened).toBe(false);
    wait();
    expect(link().unopened).toBe(true);
  });

  it.each(["blur", "pagehide"])("stays quiet after %s", (event) => {
    act(() => link().onOpen());
    act(() => void window.dispatchEvent(new Event(event)));
    wait();
    expect(link().unopened).toBe(false);
  });

  it("takes it back when a slow app comes up after all", () => {
    act(() => link().onOpen());
    wait();
    expect(link().unopened).toBe(true);
    act(() => void window.dispatchEvent(new Event("blur")));
    expect(link().unopened).toBe(false);
  });

  it("clears on reset and on the next try", () => {
    act(() => link().onOpen());
    wait();
    act(() => link().reset());
    expect(link().unopened).toBe(false);
  });
});
