import { afterEach, describe, expect, it } from "vitest";

import {
  CAPTAIN_PWA_BIP_BOOTSTRAP_SCRIPT,
  clearDeferredBeforeInstallPrompt,
  coachVariantForPlatform,
  consumeDeferredBeforeInstallPrompt,
  decidePwaInstallPrompt,
  detectPwaInstallPlatform,
  EMPTY_PWA_INSTALL_DISMISS,
  getPwaBipAvailable,
  getPwaBipAvailableServerSnapshot,
  getPwaInstallDismissClientSnapshot,
  getPwaInstallDismissServerSnapshot,
  isPwaInstallEngaged,
  isPwaInstallMaxDismissed,
  isPwaInstallPreferredPath,
  isPwaInstallSnoozed,
  localDayKey,
  nextDismissState,
  openCaptainPwaInstall,
  PWA_DEFERRED_BIP_WINDOW_KEY,
  PWA_INSTALL_DISMISS_KEY,
  PWA_INSTALL_ENGAGEMENT_DELAY_MS,
  PWA_INSTALL_MAX_DISMISSES,
  PWA_INSTALL_SNOOZE_MS,
  pwaInstallEngagementDelayRemainingMs,
  resolvePwaInstallSurface,
  setPwaBipAvailable,
  setPwaBipManagedByProvider,
  shouldCaptureBeforeInstallPrompt,
  touchEngagementState,
  writePwaInstallDismissState,
} from "./pwa-install-shared";

describe("detectPwaInstallPlatform", () => {
  it("returns standalone when already installed", () => {
    expect(
      detectPwaInstallPlatform({
        userAgent: "Mozilla/5.0 (iPhone)",
        standalone: true,
      }),
    ).toBe("standalone");
  });

  it("detects iPhone Safari", () => {
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        standalone: false,
      }),
    ).toBe("ios");
  });

  it("detects iPhone and iPad desktop-mode Chrome (CriOS)", () => {
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.6367.88 Mobile/15E148 Safari/604.1",
        standalone: false,
      }),
    ).toBe("ios-chrome");
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
        standalone: false,
        platform: "MacIntel",
        maxTouchPoints: 0,
      }),
    ).toBe("ios-chrome");
  });

  it("detects iPadOS desktop UA with touch", () => {
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
        standalone: false,
        platform: "MacIntel",
        maxTouchPoints: 5,
      }),
    ).toBe("ios");
  });

  it("detects mac Safari", () => {
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
        standalone: false,
        platform: "MacIntel",
        maxTouchPoints: 0,
      }),
    ).toBe("mac-safari");
  });

  it("detects desktop Chrome on macOS and Windows", () => {
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        standalone: false,
        platform: "MacIntel",
        maxTouchPoints: 0,
      }),
    ).toBe("chrome-desktop");
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        standalone: false,
      }),
    ).toBe("chrome-desktop");
  });

  it("detects Android Chrome", () => {
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
        standalone: false,
      }),
    ).toBe("chrome-android");
  });

  it("detects desktop Edge and Opera separately from Chrome", () => {
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
        standalone: false,
      }),
    ).toBe("edge-desktop");
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0",
        standalone: false,
      }),
    ).toBe("chromium");
  });

  it("detects desktop and Android Firefox", () => {
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
        standalone: false,
      }),
    ).toBe("firefox");
    expect(
      detectPwaInstallPlatform({
        userAgent:
          "Mozilla/5.0 (Android 14; Mobile; rv:121.0) Gecko/121.0 Firefox/121.0",
        standalone: false,
      }),
    ).toBe("firefox-android");
  });
});

describe("resolvePwaInstallSurface", () => {
  it("prefers BIP when available", () => {
    expect(
      resolvePwaInstallSurface({ platform: "chrome-desktop", hasBip: true }),
    ).toBe("bip");
    expect(
      resolvePwaInstallSurface({ platform: "chrome-android", hasBip: true }),
    ).toBe("bip");
    expect(resolvePwaInstallSurface({ platform: "ios", hasBip: true })).toBe(
      "bip",
    );
  });

  it("falls back to platform-appropriate manual surfaces without BIP", () => {
    expect(
      resolvePwaInstallSurface({ platform: "chrome-desktop", hasBip: false }),
    ).toBe("desktop-manual");
    expect(
      resolvePwaInstallSurface({ platform: "edge-desktop", hasBip: false }),
    ).toBe("desktop-manual");
    expect(
      resolvePwaInstallSurface({ platform: "chromium", hasBip: false }),
    ).toBe("desktop-manual");
    expect(
      resolvePwaInstallSurface({ platform: "chrome-android", hasBip: false }),
    ).toBe("android-manual");
    expect(
      resolvePwaInstallSurface({ platform: "firefox-android", hasBip: false }),
    ).toBe("android-manual");
  });

  it("maps iOS, Safari, and Firefox to manual surfaces", () => {
    expect(resolvePwaInstallSurface({ platform: "ios", hasBip: false })).toBe(
      "ios-manual",
    );
    expect(
      resolvePwaInstallSurface({ platform: "ios-chrome", hasBip: false }),
    ).toBe("ios-manual");
    expect(
      resolvePwaInstallSurface({ platform: "mac-safari", hasBip: false }),
    ).toBe("desktop-manual");
    expect(
      resolvePwaInstallSurface({ platform: "firefox", hasBip: false }),
    ).toBe("desktop-manual");
  });
});

describe("shouldCaptureBeforeInstallPrompt", () => {
  it("captures when we still own the prompt", () => {
    expect(
      shouldCaptureBeforeInstallPrompt({
        standalone: false,
        dismiss: EMPTY_PWA_INSTALL_DISMISS,
      }),
    ).toBe(true);
  });

  it("leaves native UI to the browser when already installed or max-dismissed", () => {
    expect(
      shouldCaptureBeforeInstallPrompt({
        standalone: true,
        dismiss: EMPTY_PWA_INSTALL_DISMISS,
      }),
    ).toBe(false);
    expect(
      shouldCaptureBeforeInstallPrompt({
        standalone: false,
        dismiss: { dismissedAt: 1, dismissCount: PWA_INSTALL_MAX_DISMISSES },
      }),
    ).toBe(false);
  });
});

describe("dismiss / snooze", () => {
  it("snoozes within window", () => {
    const now = 1_000_000;
    expect(
      isPwaInstallSnoozed(
        { dismissedAt: now - 1000, dismissCount: 1 },
        now,
        PWA_INSTALL_SNOOZE_MS,
      ),
    ).toBe(true);
    expect(
      isPwaInstallSnoozed(
        {
          dismissedAt: now - PWA_INSTALL_SNOOZE_MS - 1,
          dismissCount: 1,
        },
        now,
      ),
    ).toBe(false);
  });

  it("treats max dismisses as permanent for auto-show", () => {
    expect(
      isPwaInstallMaxDismissed({
        dismissedAt: 1,
        dismissCount: PWA_INSTALL_MAX_DISMISSES,
      }),
    ).toBe(true);
    expect(
      isPwaInstallSnoozed(
        {
          dismissedAt: null,
          dismissCount: PWA_INSTALL_MAX_DISMISSES,
        },
        Date.now(),
      ),
    ).toBe(true);
  });

  it("increments dismiss count", () => {
    expect(
      nextDismissState({ dismissedAt: null, dismissCount: 0 }, 50),
    ).toEqual({
      dismissedAt: 50,
      dismissCount: 1,
    });
    expect(
      nextDismissState(
        { dismissedAt: 1, dismissCount: PWA_INSTALL_MAX_DISMISSES },
        99,
      ).dismissCount,
    ).toBe(PWA_INSTALL_MAX_DISMISSES);
  });
});

describe("engagement", () => {
  it("requires wait + signal on first day", () => {
    const first = 1000;
    expect(
      isPwaInstallEngaged({
        nowMs: first + PWA_INSTALL_ENGAGEMENT_DELAY_MS - 1,
        firstSeenAt: first,
        onboardingComplete: true,
        sessionDays: 1,
        bridgeVisits: 0,
      }),
    ).toBe(false);
    expect(
      isPwaInstallEngaged({
        nowMs: first + PWA_INSTALL_ENGAGEMENT_DELAY_MS,
        firstSeenAt: first,
        onboardingComplete: true,
        sessionDays: 1,
        bridgeVisits: 0,
      }),
    ).toBe(true);
  });

  it("allows day-2 visitors with signal without full delay", () => {
    expect(
      isPwaInstallEngaged({
        nowMs: 5000,
        firstSeenAt: 1000,
        onboardingComplete: false,
        sessionDays: 2,
        bridgeVisits: 1,
      }),
    ).toBe(true);
  });

  it("tracks session days and bridge visits", () => {
    const day1 = Date.parse("2026-03-01T12:00:00");
    const day2 = Date.parse("2026-03-02T12:00:00");
    const a = touchEngagementState(null, day1, { bridgeVisit: true });
    expect(a.sessionDays).toBe(1);
    expect(a.bridgeVisits).toBe(1);
    expect(a.lastSessionDay).toBe(localDayKey(day1));

    const b = touchEngagementState(a, day2);
    expect(b.sessionDays).toBe(2);
    expect(b.bridgeVisits).toBe(1);
    expect(b.firstSeenAt).toBe(a.firstSeenAt);
  });

  it("computes engagement delay remaining for one-shot timers", () => {
    const first = 1_000_000;
    expect(
      pwaInstallEngagementDelayRemainingMs(
        first,
        first + PWA_INSTALL_ENGAGEMENT_DELAY_MS - 1_000,
      ),
    ).toBe(1_000);
    expect(
      pwaInstallEngagementDelayRemainingMs(
        first,
        first + PWA_INSTALL_ENGAGEMENT_DELAY_MS + 5,
      ),
    ).toBe(0);
    expect(pwaInstallEngagementDelayRemainingMs(0, Date.now())).toBe(
      PWA_INSTALL_ENGAGEMENT_DELAY_MS,
    );
  });
});

describe("decidePwaInstallPrompt", () => {
  const baseEngagement = {
    firstSeenAt: 0,
    sessionDays: 2,
    lastSessionDay: "2026-03-02",
    bridgeVisits: 1,
  };

  const readyArgs = {
    nowMs: 100_000,
    standalone: false,
    cookieConsentResolved: true,
    onboardingComplete: true,
    pathname: "/bridge",
    dismiss: { dismissedAt: null, dismissCount: 0 },
    engagement: baseEngagement,
    surface: "bip" as const,
    sessionAlreadyShown: false,
    forceOpen: false,
  };

  it("shows when ready on Home", () => {
    expect(decidePwaInstallPrompt(readyArgs)).toEqual({
      show: true,
      reason: "ready",
      surface: "bip",
    });
  });

  it("hides when cookie pending", () => {
    expect(
      decidePwaInstallPrompt({
        ...readyArgs,
        cookieConsentResolved: false,
      }).reason,
    ).toBe("cookie_pending");
  });

  it("hides off preferred path unless forced", () => {
    expect(
      decidePwaInstallPrompt({
        ...readyArgs,
        pathname: "/fleet",
      }).reason,
    ).toBe("wrong_path");
    expect(
      decidePwaInstallPrompt({
        ...readyArgs,
        pathname: "/fleet",
        forceOpen: true,
      }).show,
    ).toBe(true);
  });

  it("never shows in standalone even when forced", () => {
    expect(
      decidePwaInstallPrompt({
        ...readyArgs,
        standalone: true,
        forceOpen: true,
      }),
    ).toEqual({ show: false, reason: "standalone", surface: "hidden" });
  });

  it("reports unsupported when surface is hidden (standalone / unknown)", () => {
    expect(
      decidePwaInstallPrompt({
        ...readyArgs,
        surface: "hidden",
      }),
    ).toEqual({ show: false, reason: "unsupported", surface: "hidden" });
  });

  it("shows the Chromium manual fallback on Home when ready", () => {
    expect(
      decidePwaInstallPrompt({
        ...readyArgs,
        surface: "desktop-manual",
      }),
    ).toEqual({
      show: true,
      reason: "ready",
      surface: "desktop-manual",
    });
  });

  it("hides after max dismisses unless forced", () => {
    const dismiss = {
      dismissedAt: 1,
      dismissCount: PWA_INSTALL_MAX_DISMISSES,
    };
    expect(decidePwaInstallPrompt({ ...readyArgs, dismiss }).reason).toBe(
      "max_dismissed",
    );
    expect(
      decidePwaInstallPrompt({
        ...readyArgs,
        dismiss,
        forceOpen: true,
      }).show,
    ).toBe(true);
  });

  it("sessionAlreadyShown blocks auto prompt but forceOpen still shows", () => {
    expect(
      decidePwaInstallPrompt({
        ...readyArgs,
        sessionAlreadyShown: true,
      }).reason,
    ).toBe("session_shown");
    expect(
      decidePwaInstallPrompt({
        ...readyArgs,
        sessionAlreadyShown: true,
        forceOpen: true,
      }).show,
    ).toBe(true);
  });
});

describe("path + coach helpers", () => {
  it("recognizes bridge paths", () => {
    expect(isPwaInstallPreferredPath("/bridge")).toBe(true);
    expect(isPwaInstallPreferredPath("/bridge/")).toBe(true);
    expect(isPwaInstallPreferredPath("/bridge/extra")).toBe(true);
    expect(isPwaInstallPreferredPath("/fleet")).toBe(false);
  });

  it("maps coach variants", () => {
    expect(coachVariantForPlatform("ios")).toBe("ios");
    expect(coachVariantForPlatform("ios-chrome")).toBe("ios-chrome");
    expect(coachVariantForPlatform("mac-safari")).toBe("mac-safari");
    expect(coachVariantForPlatform("chrome-desktop")).toBe("chrome-desktop");
    expect(coachVariantForPlatform("chrome-android")).toBe("chrome-android");
    expect(coachVariantForPlatform("firefox-android")).toBe("chrome-android");
    expect(coachVariantForPlatform("edge-desktop")).toBe("edge-desktop");
    expect(coachVariantForPlatform("firefox")).toBe("firefox-desktop");
    expect(coachVariantForPlatform("chromium")).toBe("desktop-generic");
    expect(coachVariantForPlatform("other")).toBe("desktop-generic");
  });
});

describe("pwa install dismiss useSyncExternalStore snapshots", () => {
  const store = new Map<string, string>();

  afterEach(() => {
    store.clear();
    // @ts-expect-error test teardown
    delete globalThis.window;
  });

  it("returns the same server snapshot identity every call", () => {
    expect(getPwaInstallDismissServerSnapshot()).toBe(
      EMPTY_PWA_INSTALL_DISMISS,
    );
    expect(getPwaInstallDismissServerSnapshot()).toBe(
      getPwaInstallDismissServerSnapshot(),
    );
  });

  it("caches client snapshots until dismiss state changes", () => {
    const localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    };
    // Minimal window for storage helpers.
    // @ts-expect-error test stub
    globalThis.window = { localStorage };

    const a = getPwaInstallDismissClientSnapshot();
    const b = getPwaInstallDismissClientSnapshot();
    expect(a).toBe(b);
    expect(a).toBe(EMPTY_PWA_INSTALL_DISMISS);

    writePwaInstallDismissState({
      dismissedAt: 1_700_000_000_000,
      dismissCount: 1,
    });
    const c = getPwaInstallDismissClientSnapshot();
    const d = getPwaInstallDismissClientSnapshot();
    expect(c).toBe(d);
    expect(c).not.toBe(EMPTY_PWA_INSTALL_DISMISS);
    expect(c.dismissCount).toBe(1);
    expect(store.has(PWA_INSTALL_DISMISS_KEY)).toBe(true);
  });
});

describe("openCaptainPwaInstall", () => {
  afterEach(() => {
    // @ts-expect-error test teardown
    delete globalThis.window;
  });

  it("dispatches the recovery event", () => {
    const events: Event[] = [];
    // @ts-expect-error test stub
    globalThis.window = {
      dispatchEvent: (event: Event) => {
        events.push(event);
        return true;
      },
    };
    openCaptainPwaInstall();
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("captain:pwa:open-install");
  });
});

describe("BIP available store", () => {
  afterEach(() => {
    setPwaBipAvailable(false);
  });

  it("toggles a primitive snapshot", () => {
    expect(getPwaBipAvailable()).toBe(false);
    expect(getPwaBipAvailableServerSnapshot()).toBe(false);
    setPwaBipAvailable(true);
    expect(getPwaBipAvailable()).toBe(true);
    setPwaBipAvailable(true);
    expect(getPwaBipAvailable()).toBe(true);
    setPwaBipAvailable(false);
    expect(getPwaBipAvailable()).toBe(false);
  });
});

describe("early <head> beforeinstallprompt bootstrap", () => {
  afterEach(() => {
    // @ts-expect-error test teardown
    delete globalThis.window;
  });

  function createStubWindow(options?: {
    standalone?: boolean;
    dismissCount?: number;
  }) {
    const listeners = new Map<string, Array<(e: unknown) => void>>();
    const storage = new Map<string, string>();
    if (options?.dismissCount != null) {
      storage.set(
        PWA_INSTALL_DISMISS_KEY,
        JSON.stringify({
          dismissedAt: 1_700_000_000_000,
          dismissCount: options.dismissCount,
        }),
      );
    }
    const stub: Record<string, unknown> = {
      matchMedia: () => ({ matches: Boolean(options?.standalone) }),
      navigator: { standalone: false },
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
      },
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      dispatch: (type: string, event: unknown) => {
        for (const fn of listeners.get(type) ?? []) {
          fn(event);
        }
      },
    };
    // @ts-expect-error test stub
    globalThis.window = stub;
    new Function("window", CAPTAIN_PWA_BIP_BOOTSTRAP_SCRIPT)(stub);
    return stub as {
      dispatch: (type: string, event: unknown) => void;
      [key: string]: unknown;
    };
  }

  it("captures early beforeinstallprompt and consumes it once", () => {
    const stub = createStubWindow();
    let prevented = false;
    const bipEvent = {
      type: "beforeinstallprompt",
      preventDefault: () => {
        prevented = true;
      },
    };

    stub.dispatch("beforeinstallprompt", bipEvent);
    expect(prevented).toBe(true);
    expect(stub[PWA_DEFERRED_BIP_WINDOW_KEY]).toBe(bipEvent);

    const consumed = consumeDeferredBeforeInstallPrompt<Event>();
    expect(consumed).toBe(bipEvent);
    expect(consumeDeferredBeforeInstallPrompt<Event>()).toBeNull();
  });

  it("skips capture in standalone, when max-dismissed, or when provider manages BIP", () => {
    const standaloneStub = createStubWindow({ standalone: true });
    let prevented = false;
    standaloneStub.dispatch("beforeinstallprompt", {
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(false);
    expect(consumeDeferredBeforeInstallPrompt<Event>()).toBeNull();

    const maxDismissStub = createStubWindow({
      dismissCount: PWA_INSTALL_MAX_DISMISSES,
    });
    maxDismissStub.dispatch("beforeinstallprompt", {
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(false);
    expect(consumeDeferredBeforeInstallPrompt<Event>()).toBeNull();

    const managedStub = createStubWindow();
    setPwaBipManagedByProvider(true);
    managedStub.dispatch("beforeinstallprompt", {
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(false);
    expect(consumeDeferredBeforeInstallPrompt<Event>()).toBeNull();
  });

  it("clears deferred BIP on appinstalled and explicit clear", () => {
    const stub = createStubWindow();
    const bipEvent = { preventDefault: () => {} };
    stub.dispatch("beforeinstallprompt", bipEvent);
    expect(stub[PWA_DEFERRED_BIP_WINDOW_KEY]).toBe(bipEvent);

    stub.dispatch("appinstalled", {});
    expect(consumeDeferredBeforeInstallPrompt<Event>()).toBeNull();

    stub.dispatch("beforeinstallprompt", bipEvent);
    clearDeferredBeforeInstallPrompt();
    expect(consumeDeferredBeforeInstallPrompt<Event>()).toBeNull();
  });
});
