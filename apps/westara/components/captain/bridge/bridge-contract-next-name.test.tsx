/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { BridgeContractNextName } from "@/components/captain/bridge/bridge-contract-next-name";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("span");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function deferred() {
  let resolve: (value: string | null) => void = () => {};
  const promise = new Promise<string | null>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("Nächste Abbuchung streams its name (2026-12-22)", () => {
  it("paints the date with a bone first, then „name · date“", async () => {
    const name = deferred();
    await act(async () => {
      root.render(
        createElement(BridgeContractNextName, {
          name: name.promise,
          due: "23. Dez.",
        }),
      );
    });
    expect(host.querySelector("[data-contract-next-name-bone]")).not.toBeNull();
    expect(host.textContent).toBe(" · 23. Dez.");

    await act(async () => {
      name.resolve("Netflix");
      await name.promise;
    });
    expect(host.querySelector("[data-contract-next-name-bone]")).toBeNull();
    expect(host.textContent).toBe("Netflix · 23. Dez.");
  });

  it("no name: the date stays alone", async () => {
    await act(async () => {
      root.render(
        createElement(BridgeContractNextName, {
          name: Promise.resolve(null),
          due: "23. Dez.",
        }),
      );
    });
    expect(host.textContent).toBe("23. Dez.");
  });

  it("date as the figure (no amount): the name alone, or nothing", async () => {
    await act(async () => {
      root.render(
        createElement(BridgeContractNextName, {
          name: Promise.resolve("Miete"),
          due: null,
        }),
      );
    });
    expect(host.textContent).toBe("Miete");

    await act(async () => {
      root.render(
        createElement(BridgeContractNextName, {
          name: Promise.resolve(null),
          due: null,
        }),
      );
    });
    expect(host.textContent).toBe("");
  });
});
