import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  buildSplashGateScript,
  SPLASH_BEAT_MS,
  SPLASH_CSS,
  SPLASH_FIRST_LAND_MS,
  SPLASH_FIRST_MIN_MS,
  SPLASH_LAND_MS,
  SPLASH_LOGO_SHARE,
  SPLASH_MARK_SHARE,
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
  function runGate(pathname = "/bridge", search = "") {
    const setAttribute = vi.fn();
    const document = { documentElement: { setAttribute } };
    const run = new Function("document", "location", buildSplashGateScript());
    expect(() => run(document, { pathname, search })).not.toThrow();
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

  it("knows the first opening after sign-up by the address, and only that one", () => {
    const first = ["data-wst-splash-first", "1"];
    expect(
      runGate("/bridge/wealth", "?setup=1&from=onboarding"),
    ).toContainEqual(first);
    // The app drops `from` once it has settled; a reload is an everyday one.
    expect(runGate("/bridge/wealth", "?setup=1")).not.toContainEqual(first);
    expect(runGate("/bridge", "?from=onboardingx")).not.toContainEqual(first);
    expect(runGate("/login", "?from=onboarding")).toEqual([]);
  });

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

describe("first frame", () => {
  it("shows the mark at once instead of an empty page", () => {
    expect(SPLASH_CSS).toMatch(
      /#w-mark\{width:100%;height:100%;object-fit:contain;background:url\(data:image\/webp;base64,[A-Za-z0-9+/=]+\) center\/contain no-repeat\}/,
    );
    expect(SPLASH_CSS).not.toMatch(/(^|\})#w-mark\{[^}]*(opacity|animation)/);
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
  type Rect = Record<"left" | "top" | "width" | "height" | "bottom", number>;
  const rect = (
    left: number,
    top: number,
    width: number,
    height: number,
  ): Rect => ({ left, top, width, height, bottom: top + height });

  function setup({
    wait = false,
    reduce = false,
    first = false,
    logos = [rect(16, 12, 44, 44)],
  } = {}) {
    const attrs: Record<string, string> = { "data-wst-splash": "on" };
    if (wait) attrs["data-wst-splash-wait"] = "data";
    if (first) attrs["data-wst-splash-first"] = "1";
    const nAttrs: Record<string, string> = {};
    const fly = {
      style: {} as Record<string, string>,
      getBoundingClientRect: () => rect(400, 300, 200, 200),
    };
    const cam = { style: {} as Record<string, string>, offsetWidth: 0 };
    const node = {
      style: {} as Record<string, string>,
      querySelector: (q: string) => (q === "#w-fly" ? fly : cam),
      setAttribute: (k: string, v: string) => {
        nAttrs[k] = v;
      },
    };
    const listeners = new Map<string, () => void>();
    const timers: Array<{ cb: () => void; ms: number }> = [];
    const root = {
      getAttribute: (k: string) => attrs[k] ?? null,
      setAttribute: (k: string, v: string) => {
        attrs[k] = v;
      },
    };
    let now = 1000;
    const scope: Record<string, unknown> = {
      window: {},
      document: {
        documentElement: root,
        getElementById: () => node,
        querySelectorAll: () =>
          logos.map((r) => ({ getBoundingClientRect: () => r })),
      },
      matchMedia: () => ({ matches: reduce }),
      innerHeight: 800,
      getComputedStyle: () => ({ transform: "matrix(1.5,0,0,1.5,0,0)" }),
      addEventListener: (k: string, cb: () => void) =>
        void listeners.set(k, cb),
      removeEventListener: (k: string) => void listeners.delete(k),
      dispatchEvent: () => {},
      setTimeout: (cb: () => void, ms: number) => void timers.push({ cb, ms }),
      Date: { now: () => now },
      Event: class {},
    };
    new Function(...Object.keys(scope), SPLASH_TIMELINE_SCRIPT)(
      ...Object.values(scope),
    );
    return {
      attrs,
      nAttrs,
      node,
      fly,
      cam,
      listeners,
      timers,
      pass: (ms: number) => {
        now += ms;
      },
      fire: (k: string) => listeners.get(k)?.(),
      after: (ms: number) => timers.find((t) => t.ms === ms)?.cb(),
    };
  }

  it("does not end on hydration alone when the route waits for data", () => {
    const t = setup({ wait: true });
    t.pass(SPLASH_BEAT_MS);
    expect(t.nAttrs["aria-busy"]).toBe("true");
    t.fire("wst:ready");
    expect(t.attrs["data-wst-splash"]).toBe("on");
    t.fire("wst:data");
    expect(t.attrs["data-wst-splash"]).toBe("land");
    expect(t.nAttrs["aria-busy"]).toBe("false");
    expect(t.listeners.size).toBe(0);
    t.after(SPLASH_LAND_MS);
    expect(t.attrs["data-wst-splash"]).toBe("done");
  });

  it("ends on hydration for routes without a data milestone", () => {
    const t = setup();
    t.pass(SPLASH_BEAT_MS);
    t.fire("wst:ready");
    expect(t.attrs["data-wst-splash"]).toBe("land");
  });

  it("puts the crane exactly on the logo", () => {
    const t = setup();
    t.pass(SPLASH_BEAT_MS);
    t.fire("wst:ready");
    const [, x, y, k] =
      /translate\((.+)px,(.+)px\) scale\((.+)\)/.exec(
        t.fly.style.transform ?? "",
      ) ?? [];
    // Centre of the splash box (500, 400) to the centre of the logo (38, 34).
    expect(Number(x)).toBeCloseTo(-462);
    expect(Number(y)).toBeCloseTo(-366);
    // Same width of crane in both pictures, whatever padding each one has.
    expect(200 * SPLASH_MARK_SHARE * Number(k)).toBeCloseTo(
      44 * SPLASH_LOGO_SHARE,
    );
  });

  it("lands on the logo that is on screen, not on a hidden or scrolled one", () => {
    const t = setup({
      logos: [rect(0, 0, 0, 0), rect(10, -90, 48, 48), rect(100, 0, 48, 48)],
    });
    t.pass(SPLASH_BEAT_MS);
    t.fire("wst:ready");
    expect(t.fly.style.transform).toContain("translate(-376px,-376px)");
  });

  it("takes one pass of light, however fast the page is", () => {
    for (const ready of [0, 300, SPLASH_BEAT_MS - 1]) {
      const t = setup();
      t.pass(ready);
      t.fire("wst:ready");
      expect(t.attrs["data-wst-splash"]).toBe("on");
      t.after(SPLASH_BEAT_MS - ready);
      expect(t.attrs["data-wst-splash"]).toBe("land");
    }
  });

  it("lands smoothly without an extra beat penalty once a slow page finishes past the first pass", () => {
    const t = setup({ wait: true });
    t.fire("wst:ready");
    t.pass(SPLASH_BEAT_MS + 180);
    t.fire("wst:data");
    expect(t.attrs["data-wst-splash"]).toBe("land");
  });

  it("promotes compositor layers while active and starts shimmer early on frame 0", () => {
    expect(SPLASH_CSS).toContain("will-change:transform");
    expect(SPLASH_CSS).toContain("backface-visibility:hidden");
    expect(SPLASH_CSS).toContain("calc(var(--d) - var(--e,.12s))");
  });

  it("does not hold back an error page or reduced motion", () => {
    const failed = setup();
    failed.fire("wst:ready");
    failed.fire("wst:splash-abort");
    expect(failed.attrs["data-wst-splash"]).toBe("fade");
    const still = setup({ reduce: true });
    still.pass(300);
    still.fire("wst:ready");
    expect(still.attrs["data-wst-splash"]).toBe("fade");
  });

  it("only fades without a logo on screen or with reduced motion", () => {
    for (const t of [setup({ logos: [] }), setup({ reduce: true })]) {
      t.pass(SPLASH_BEAT_MS);
      t.fire("wst:ready");
      expect(t.attrs["data-wst-splash"]).toBe("fade");
      expect(t.node.style.opacity).toBe("0");
      expect(t.fly.style.transform).toBeUndefined();
    }
  });

  it("gives the first opening its time, then pulls back", () => {
    const t = setup({ first: true });
    t.pass(400);
    t.fire("wst:ready");
    expect(t.attrs["data-wst-splash"]).toBe("on");
    t.after(SPLASH_FIRST_MIN_MS - 400);
    expect(t.attrs["data-wst-splash"]).toBe("land");
    expect(t.cam.style.transform).toBe("none");
    t.after(SPLASH_FIRST_LAND_MS);
    expect(t.attrs["data-wst-splash"]).toBe("done");
  });

  it("does not hold a first opening that took long enough anyway", () => {
    const t = setup({ first: true });
    t.pass(SPLASH_FIRST_MIN_MS + 1);
    t.fire("wst:ready");
    expect(t.attrs["data-wst-splash"]).toBe("land");
  });

  it("fades at once on wst:splash-abort and at the cap, once", () => {
    const aborted = setup({ wait: true });
    aborted.fire("wst:splash-abort");
    expect(aborted.attrs["data-wst-splash"]).toBe("fade");
    expect(aborted.listeners.size).toBe(0);

    const held = setup({ first: true });
    held.fire("wst:ready");
    held.fire("wst:splash-abort");
    held.after(SPLASH_FIRST_MIN_MS);
    expect(held.attrs["data-wst-splash"]).toBe("fade");

    const capped = setup({ wait: true });
    capped.timers.find((timer) => timer.ms > 5000)?.cb();
    expect(capped.attrs["data-wst-splash"]).toBe("fade");
  });

  it("hides the page underneath only while on", () => {
    expect(SPLASH_CSS).toContain(
      "html[data-wst-splash=on] body>:not(#wst-splash):not(style):not(script){visibility:hidden}",
    );
  });

  it("keeps the mark square and fitted to the viewport", () => {
    expect(SPLASH_CSS).toContain("aspect-ratio:1");
    expect(SPLASH_CSS).toContain("--m:min(220px,48.03vw,34svh)");
    expect(SPLASH_CSS).toContain("prefers-reduced-motion:reduce");
  });

  it("has a marked logo to land on in the sidebar and on phones", () => {
    for (const file of ["sidebar-brand", "captains-bar"]) {
      expect(
        readFileSync(
          path.resolve(process.cwd(), `components/captain/${file}.tsx`),
          "utf8",
        ),
      ).toContain("data-wst-logo");
    }
  });
});
