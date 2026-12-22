/**
 * @vitest-environment happy-dom
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";

import { captainToastInstallControlGuard } from "@/lib/captain/toast/captain-toast-shared";

const SVG_NS = "http://www.w3.org/2000/svg";

function icon(parent: HTMLElement): Element {
  const svg = document.createElementNS(SVG_NS, "svg");
  const path = document.createElementNS(SVG_NS, "path");
  svg.appendChild(path);
  parent.appendChild(svg);
  return path;
}

describe("captainToastInstallControlGuard", () => {
  let dispose: () => void;
  let li: HTMLLIElement;
  let onLi: Mock<(event: Event) => void>;

  beforeEach(() => {
    li = document.createElement("li");
    li.setAttribute("data-sonner-toast", "");
    onLi = vi.fn<(event: Event) => void>();
    li.addEventListener("pointerdown", onLi);
    document.body.appendChild(li);
    dispose = captainToastInstallControlGuard(document);
  });

  afterEach(() => {
    dispose();
    li.remove();
  });

  const press = (target: Element) =>
    target.dispatchEvent(new Event("pointerdown", { bubbles: true }));

  it("keeps pointerdown on Sonner's close icon away from the toast", () => {
    const btn = document.createElement("button");
    btn.setAttribute("data-close-button", "true");
    li.appendChild(btn);
    press(icon(btn));
    press(btn);
    expect(onLi).not.toHaveBeenCalled();
  });

  it("keeps pointerdown on undo-strip buttons and their icons away", () => {
    for (let i = 0; i < 3; i += 1) {
      const btn = document.createElement("button");
      btn.className = "captain-undo-toast-btn";
      li.appendChild(btn);
      press(icon(btn));
    }
    expect(onLi).not.toHaveBeenCalled();
  });

  it("still lets the toast body reach the toast (swipe works)", () => {
    const body = document.createElement("div");
    li.appendChild(body);
    press(body);
    expect(onLi).toHaveBeenCalledTimes(1);
  });
});
