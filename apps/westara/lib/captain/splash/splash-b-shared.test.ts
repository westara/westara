import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  buildSplashGateScript,
  SPLASH_BAR_MS,
  SPLASH_CSS,
  SPLASH_HOLD_MS,
  SPLASH_MARKUP,
  SPLASH_TIMELINE_SCRIPT,
  shouldShowSplash,
} from "./splash-b-shared";

describe("shouldShowSplash", () => {
  it("shows on every captain cold start, including /cash", () => {
    expect(shouldShowSplash("/bridge")).toBe(true);
    expect(shouldShowSplash("/bridge")).toBe(true);
    expect(shouldShowSplash("/cash")).toBe(true);
    expect(shouldShowSplash("/cash/x")).toBe(true);
  });

  it("skips non-captain routes", () => {
    expect(shouldShowSplash("/login")).toBe(false);
    expect(shouldShowSplash("/")).toBe(false);
  });
});

describe("buildSplashGateScript", () => {
  function runGate(pathname = "/bridge") {
    const setAttribute = vi.fn();
    const document = { documentElement: { setAttribute } };
    const run = new Function("document", "location", buildSplashGateScript());
    expect(() => run(document, { pathname })).not.toThrow();
    return setAttribute.mock.calls;
  }

  it("sets the attribute on every run, with no storage latch", () => {
    const script = buildSplashGateScript();
    expect(script).not.toContain("localStorage");
    expect(script).not.toContain("wst.splash.v");
    expect(runGate()[0]).toEqual(["data-wst-splash", "on"]);
    expect(runGate()[0]).toEqual(["data-wst-splash", "on"]);
  });

  it("marks /bridge as waiting for the data milestone", () => {
    expect(runGate("/bridge")).toEqual([
      ["data-wst-splash", "on"],
      ["data-wst-splash-wait", "data"],
    ]);
    expect(runGate("/budget")).toEqual([["data-wst-splash", "on"]]);
    expect(runGate("/cash")).toEqual([["data-wst-splash", "on"]]);
  });

  it.each(["/login", "/register", "/kuendigen", "/", "/ops", "/bridgex"])(
    "skips %s",
    (path) => {
      expect(runGate(path)).toEqual([]);
    },
  );

  it("shows on /bridge and on a nested captain path", () => {
    expect(runGate("/login")).toEqual([]);
    expect(runGate("/bridge/x")[0]).toEqual(["data-wst-splash", "on"]);
  });
});

describe("timeline listeners", () => {
  it("removes its window listeners when it ends", () => {
    expect(SPLASH_TIMELINE_SCRIPT).toContain(
      'removeEventListener("wst:data",D)',
    );
    expect(SPLASH_TIMELINE_SCRIPT).toContain(
      'removeEventListener("wst:ready",R)',
    );
  });
});

describe("splash payload", () => {
  it("stays under 15000 bytes inline", () => {
    const total =
      SPLASH_CSS +
      SPLASH_MARKUP +
      SPLASH_TIMELINE_SCRIPT +
      buildSplashGateScript();
    expect(Buffer.byteLength(total, "utf8")).toBeLessThan(15000);
  });

  it("markup uses the official Kranich mark and no script", () => {
    expect(SPLASH_MARKUP).toContain('src="/brand/westara-mark-splash.webp?v=');
    expect(SPLASH_MARKUP).toContain('alt=""');
    expect(SPLASH_MARKUP).not.toContain("<svg");
    expect(SPLASH_MARKUP).not.toContain("<script");
  });

  it("ships a transparent mark so light mode is not a navy plate", () => {
    const file = path.resolve(
      process.cwd(),
      "public/brand/westara-mark-splash.webp",
    );
    const bytes = readFileSync(file);
    const chunk = bytes.indexOf(Buffer.from("VP8L"));
    expect(chunk).toBeGreaterThan(-1);
    const payload = bytes.subarray(chunk + 8);
    expect(payload[0]).toBe(0x2f);
    const bitbuf = payload.readUInt32LE(1);
    const width = (bitbuf & 0x3fff) + 1;
    const height = ((bitbuf >> 14) & 0x3fff) + 1;
    const alpha = (bitbuf >> 28) & 1;
    expect(width).toBe(534);
    expect(height).toBe(534);
    expect(alpha).toBe(1);
  });
});

describe("timeline stages", () => {
  type L = () => void;
  function setup(wait: boolean, reduce = true) {
    const attrs: Record<string, string> = { "data-wst-splash": "on" };
    if (wait) attrs["data-wst-splash-wait"] = "data";
    const nAttrs: Record<string, string> = {};
    const bar = { style: { width: "", transition: "" } };
    const node = {
      style: {} as Record<string, string>,
      querySelector: () => bar,
      setAttribute: (k: string, v: string) => {
        nAttrs[k] = v;
      },
    };
    const listeners = new Map<string, L>();
    const frames: Array<(t: number) => void> = [];
    const timers: Array<{ cb: L; ms: number }> = [];
    const win = {
      document: {
        documentElement: {
          getAttribute: (k: string) => attrs[k] ?? null,
          setAttribute: (k: string, v: string) => {
            attrs[k] = v;
          },
        },
        getElementById: () => node,
      },
      matchMedia: () => ({ matches: reduce }),
      requestAnimationFrame: (cb: (t: number) => void) => {
        if (reduce) {
          cb(0);
          return 0;
        }
        frames.push(cb);
        return frames.length;
      },
      addEventListener: (k: string, cb: L) => void listeners.set(k, cb),
      removeEventListener: (k: string) => void listeners.delete(k),
      dispatchEvent: () => {},
      setTimeout: (cb: L, ms?: number) => {
        timers.push({ cb, ms: ms ?? 0 });
        return timers.length;
      },
    };
    new Function(
      "window",
      "document",
      "matchMedia",
      "requestAnimationFrame",
      "addEventListener",
      "removeEventListener",
      "dispatchEvent",
      "setTimeout",
      "Event",
      SPLASH_TIMELINE_SCRIPT,
    )(
      win,
      win.document,
      win.matchMedia,
      win.requestAnimationFrame,
      win.addEventListener,
      win.removeEventListener,
      win.dispatchEvent,
      win.setTimeout,
      class {},
    );
    const fire = (k: string) => listeners.get(k)?.();
    const flush = (time: number) => {
      const batch = frames.splice(0, frames.length);
      for (const cb of batch) cb(time);
    };
    return { node, nAttrs, bar, fire, listeners, flush, timers };
  }

  it("does not end on hydration alone when the route waits for data", () => {
    const t = setup(true);
    expect(t.nAttrs["aria-busy"]).toBe("true");
    t.fire("wst:shell");
    expect(t.bar.style.width).toBe("35%");
    t.fire("wst:ready");
    expect(t.node.style.opacity).toBeUndefined();
    t.fire("wst:data");
    expect(t.bar.style.width).toBe("100%");
    expect(t.node.style.opacity).toBe("0");
    expect(t.nAttrs["aria-busy"]).toBe("false");
  });

  it("ends at once on wst:splash-abort (error boundary)", () => {
    const t = setup(true);
    t.fire("wst:splash-abort");
    expect(t.node.style.opacity).toBe("0");
    expect(t.listeners.size).toBe(0);
  });

  it("hides the page underneath only while on", () => {
    expect(SPLASH_CSS).toContain(
      "html[data-wst-splash=on] body>:not(#wst-splash):not(style):not(script){visibility:hidden}",
    );
  });

  it("keeps the mark square and fitted to the viewport", () => {
    expect(SPLASH_CSS).toContain("aspect-ratio:1");
    expect(SPLASH_CSS).toContain("object-fit:contain");
    expect(SPLASH_CSS).toContain("--splash-mark:min(220px,52vw,34svh)");
    expect(SPLASH_CSS).toContain("env(safe-area-inset-top)");
    expect(SPLASH_CSS).toContain("html.dark #wst-splash>b{display:none}");
    expect(SPLASH_CSS).not.toContain("width:178px;height:178px");
    expect(SPLASH_CSS).toContain("height:2px");
    expect(SPLASH_CSS).not.toContain("height:3px");
    expect(SPLASH_CSS).toContain("var(--font-inter)");
    expect(SPLASH_CSS).not.toContain("Source Serif");
    expect(SPLASH_CSS).toContain("calc(100% - 12px)");
  });

  it("ends on hydration for routes without a data milestone", () => {
    const t = setup(false);
    t.fire("wst:ready");
    expect(t.node.style.opacity).toBe("0");
  });

  it("eases under the ceiling while Übersicht is loading, then holds full", () => {
    const t = setup(true, false);
    let time = 0;
    t.flush(time);
    expect(Number.parseFloat(t.bar.style.width)).toBe(15);
    for (let i = 0; i < 180; i++) {
      time += 16;
      t.flush(time);
    }
    const mid = Number.parseFloat(t.bar.style.width);
    expect(mid).toBeGreaterThan(40);
    expect(mid).toBeLessThan(90);
    t.fire("wst:ready");
    expect(t.node.style.opacity).toBeUndefined();
    for (let i = 0; i < 60; i++) {
      time += 16;
      t.flush(time);
    }
    const later = Number.parseFloat(t.bar.style.width);
    expect(later).toBeGreaterThan(mid);
    expect(later).toBeLessThan(90);
    t.fire("wst:data");
    expect(t.bar.style.width).toBe("100%");
    expect(t.node.style.opacity).toBeUndefined();
    const hold = t.timers.find(
      (timer) => timer.ms === SPLASH_BAR_MS + SPLASH_HOLD_MS,
    );
    expect(hold).toBeDefined();
    hold?.cb();
    expect(t.node.style.opacity).toBe("0");
    expect(t.nAttrs["aria-busy"]).toBe("false");
  });

  it("fades at once on abort or the cap while the bar is still easing", () => {
    const aborted = setup(true, false);
    aborted.flush(0);
    aborted.fire("wst:splash-abort");
    expect(aborted.node.style.opacity).toBe("0");
    expect(aborted.listeners.size).toBe(0);

    const capped = setup(true, false);
    capped.flush(0);
    const cap = capped.timers.find((timer) => timer.ms > 1000);
    expect(cap).toBeDefined();
    cap?.cb();
    expect(capped.node.style.opacity).toBe("0");
    expect(capped.bar.style.width).not.toBe("100%");
  });
});
