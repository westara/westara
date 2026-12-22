/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { IntroSceneStage } from "@/components/captain/intro-scene/intro-scene-stage";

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

describe("IntroSceneStage plain", () => {
  it("keeps the decorative circle by default", async () => {
    await act(async () => {
      root.render(
        <IntroSceneStage>
          <span>card</span>
        </IntroSceneStage>,
      );
    });
    expect(host.querySelector(".intro-scene-circle")).not.toBeNull();
    expect(
      host
        .querySelector(".intro-scene-stage")
        ?.className.includes("intro-scene-stage--plain"),
    ).toBe(false);
  });

  it("drops circle, swooshes, and dots when plain", async () => {
    await act(async () => {
      root.render(
        <IntroSceneStage plain>
          <span>card</span>
        </IntroSceneStage>,
      );
    });
    const stage = host.querySelector(".intro-scene-stage");
    expect(stage?.className.includes("intro-scene-stage--plain")).toBe(true);
    expect(host.querySelector(".intro-scene-circle")).toBeNull();
    expect(host.querySelector(".intro-scene-swoosh")).toBeNull();
    expect(host.querySelector(".intro-scene-dot")).toBeNull();
    expect(host.textContent).toContain("card");
  });
});

describe("IntroSceneStage compact", () => {
  it("stays undecorated-size by default", async () => {
    await act(async () => {
      root.render(
        <IntroSceneStage>
          <span>card</span>
        </IntroSceneStage>,
      );
    });
    expect(
      host
        .querySelector(".intro-scene-stage")
        ?.className.includes("intro-scene-stage--compact"),
    ).toBe(false);
  });

  it("adds the compact class when compact is true", async () => {
    await act(async () => {
      root.render(
        <IntroSceneStage compact>
          <span>card</span>
        </IntroSceneStage>,
      );
    });
    expect(
      host
        .querySelector(".intro-scene-stage")
        ?.className.includes("intro-scene-stage--compact"),
    ).toBe(true);
    expect(host.querySelector(".intro-scene-circle")).not.toBeNull();
  });
});
