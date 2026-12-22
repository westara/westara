"use client";

import { WifiOff } from "lucide-react";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CaptainsBarProps } from "@/components/captain/captains-bar";
import { PwaInstallCard } from "@/components/captain/pwa-install-card";
import { PwaInstallCoachSheet } from "@/components/captain/pwa-install-coach-sheet";
import { isCaptainStandaloneDisplay } from "@/hooks/use-captain-app-viewport";
import { useShellCopy } from "@/hooks/use-shell-copy";
import {
  PRODUCT_COOKIE_CONSENT_CHANGE_EVENT,
  readProductCookieConsent,
} from "@/lib/captain/cookie-consent";
import {
  CAPTAIN_OPEN_PWA_INSTALL_EVENT,
  clearDeferredBeforeInstallPrompt,
  clearPwaInstallDismissState,
  coachVariantForPlatform,
  consumeDeferredBeforeInstallPrompt,
  decidePwaInstallPrompt,
  detectPwaInstallPlatform,
  getPwaInstallDismissClientSnapshot,
  getPwaInstallDismissServerSnapshot,
  isPwaInstallMaxDismissed,
  nextDismissState,
  PWA_INSTALL_ENGAGEMENT_DELAY_MS,
  type PwaInstallEngagementState,
  type PwaInstallPlatform,
  type PwaInstallSurface,
  pwaInstallEngagementDelayRemainingMs,
  readPwaInstallDismissState,
  readPwaInstallEngagementState,
  readPwaInstallSessionShown,
  resolvePwaInstallSurface,
  setPwaBipAvailable,
  setPwaBipManagedByProvider,
  shouldCaptureBeforeInstallPrompt,
  touchEngagementState,
  writePwaInstallDismissState,
  writePwaInstallEngagementState,
  writePwaInstallSessionShown,
} from "@/lib/captain/core/pwa-install-shared";
import { resolvePwaWaitingWorkerAction } from "@/lib/captain/core/pwa-manifest-shared";
import {
  PWA_SW_PATH,
  PWA_SW_SKIP_WAITING_TYPE,
  writeBridgeSnapshot,
} from "@/lib/captain/core/pwa-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { toast } from "@/lib/captain/toast/captain-toast";

type PwaProviderProps = {
  bar: CaptainsBarProps;
  onboardingCompletedAt?: string | null;
};

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type BipInstallResult = "accepted" | "dismissed" | "failed" | "missing";

const PWA_INSTALL_STATE_CHANGE = "captain:pwa:install-state-change";

function emitInstallStateChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(PWA_INSTALL_STATE_CHANGE));
}

function subscribeInstallState(onStoreChange: () => void) {
  window.addEventListener(PWA_INSTALL_STATE_CHANGE, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(PWA_INSTALL_STATE_CHANGE, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function subscribeCookieConsent(onStoreChange: () => void) {
  window.addEventListener(PRODUCT_COOKIE_CONSENT_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(
      PRODUCT_COOKIE_CONSENT_CHANGE_EVENT,
      onStoreChange,
    );
    window.removeEventListener("storage", onStoreChange);
  };
}

function getCookieConsentResolved(): boolean {
  return readProductCookieConsent() != null;
}

function getCookieConsentServerSnapshot(): boolean {
  return false;
}

function subscribeStandalone(onStoreChange: () => void) {
  let mql: MediaQueryList | null = null;
  try {
    mql = window.matchMedia("(display-mode: standalone)");
    mql.addEventListener("change", onStoreChange);
  } catch {
    mql = null;
  }
  return () => mql?.removeEventListener("change", onStoreChange);
}

function getStandaloneSnapshot(): boolean {
  return isCaptainStandaloneDisplay();
}

function getStandaloneServerSnapshot(): boolean {
  return false;
}

function getSessionShownServerSnapshot(): boolean {
  return false;
}

function readPlatform(): PwaInstallPlatform {
  if (typeof window === "undefined") return "other";
  return detectPwaInstallPlatform({
    userAgent: window.navigator.userAgent,
    standalone: isCaptainStandaloneDisplay(),
    platform: window.navigator.platform,
    maxTouchPoints: window.navigator.maxTouchPoints,
    vendor: window.navigator.vendor,
  });
}

/** Primitive server snapshot — must be a stable identity (string), not a new object. */
const PLATFORM_SERVER_SNAPSHOT: PwaInstallPlatform = "other";

function emptyEngagement(): PwaInstallEngagementState {
  return {
    firstSeenAt: 0,
    sessionDays: 1,
    lastSessionDay: "",
    bridgeVisits: 0,
  };
}

/** Read-only bootstrap — persistence happens in useEffect (no render side effects). */
function readEngagementBootstrap(): PwaInstallEngagementState {
  if (typeof window === "undefined") return emptyEngagement();
  return touchEngagementState(readPwaInstallEngagementState(), Date.now());
}

const PWA_SW_UPDATE_TOAST_ID = "captain-pwa-sw-update";

export function PwaProvider({
  bar,
  onboardingCompletedAt = null,
}: PwaProviderProps) {
  const shell = useShellCopy();
  const pathname = usePathname() ?? "/";
  const installPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [hasBip, setHasBip] = useState(false);
  const [forceOpen, setForceOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() =>
    typeof window === "undefined" ? 0 : Date.now(),
  );
  const [engagement, setEngagement] = useState<PwaInstallEngagementState>(
    readEngagementBootstrap,
  );
  const wasOfflineRef = useRef(false);
  const bridgeVisitRecordedRef = useRef(false);
  const sessionMarkedRef = useRef(false);
  /** Skip snooze when coach closes after a successful install. */
  const suppressCoachDismissRef = useRef(false);
  const engagementHydratedRef = useRef(false);

  const cookieConsentResolved = useSyncExternalStore(
    subscribeCookieConsent,
    getCookieConsentResolved,
    getCookieConsentServerSnapshot,
  );

  const standalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    getStandaloneServerSnapshot,
  );

  const platformSnapshot = useSyncExternalStore(
    subscribeStandalone,
    readPlatform,
    () => PLATFORM_SERVER_SNAPSHOT,
  );

  const dismiss = useSyncExternalStore(
    subscribeInstallState,
    getPwaInstallDismissClientSnapshot,
    getPwaInstallDismissServerSnapshot,
  );

  const sessionShown = useSyncExternalStore(
    subscribeInstallState,
    readPwaInstallSessionShown,
    getSessionShownServerSnapshot,
  );

  const platform: PwaInstallPlatform = standalone
    ? "standalone"
    : platformSnapshot;

  const onboardingComplete = Boolean(onboardingCompletedAt);

  // Persist first engagement touch after mount (not during useState init).
  useEffect(() => {
    if (engagementHydratedRef.current) return;
    engagementHydratedRef.current = true;
    const now = Date.now();
    const next = touchEngagementState(readPwaInstallEngagementState(), now);
    writePwaInstallEngagementState(next);
    setEngagement(next);
    setNowMs(now);
  }, []);

  // --- Service worker registration (production only) ---
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker
        .getRegistrations()
        .then(async (registrations) => {
          await Promise.all(
            registrations.map((registration) => registration.unregister()),
          );

          const cacheKeys =
            "caches" in window ? await window.caches.keys() : [];
          await Promise.all(cacheKeys.map((key) => window.caches.delete(key)));
        })
        .catch(() => {});
      return;
    }

    let cancelled = false;
    let registration: ServiceWorkerRegistration | null = null;
    const hadController = Boolean(navigator.serviceWorker.controller);

    const isWebdriver = Boolean(
      (navigator as Navigator & { webdriver?: boolean }).webdriver,
    );

    const applyWaitingWorker = (worker: ServiceWorker | null | undefined) => {
      worker?.postMessage({ type: PWA_SW_SKIP_WAITING_TYPE });
    };

    const reloadThisClientWhenActivated = (worker: ServiceWorker) => {
      const reload = () => {
        if (cancelled || isWebdriver) return;
        window.location.reload();
      };
      if (worker.state === "activating" || worker.state === "activated") {
        reload();
        return;
      }
      worker.addEventListener("statechange", () => {
        if (worker.state === "activating" || worker.state === "activated") {
          reload();
        }
      });
    };

    const promptWaiting = (
      worker: ServiceWorker | null | undefined = registration?.waiting,
    ) => {
      if (!worker) return;
      const action = resolvePwaWaitingWorkerAction({
        webdriver: isWebdriver,
        visibilityState: document.visibilityState,
      });
      if (action === "ignore") return;
      showCaptainResultToast(
        {
          tone: "info",
          title: shell.pwa.updateTitle,
          support: shell.pwa.updateDescription,
          actionLabel: shell.pwa.updateReload,
        },
        {
          id: PWA_SW_UPDATE_TOAST_ID,
          duration: 30_000,
          onAction: () => {
            reloadThisClientWhenActivated(worker);
            applyWaitingWorker(worker);
          },
        },
      );
    };

    const trackedInstalling = new WeakSet<ServiceWorker>();
    const trackInstalling = (worker: ServiceWorker | null | undefined) => {
      if (!worker || trackedInstalling.has(worker)) return;
      trackedInstalling.add(worker);
      const maybePrompt = () => {
        if (cancelled) return;
        if (
          worker.state === "installed" &&
          navigator.serviceWorker.controller
        ) {
          promptWaiting(worker);
        }
      };
      maybePrompt();
      worker.addEventListener("statechange", maybePrompt);
    };

    const onControllerChange = () => {
      if (cancelled || !navigator.serviceWorker.controller) return;
      if (isWebdriver) return;
      // First install skipWaiting+claim must not extra-reload a new shell.
      if (!hadController) return;
      window.location.reload();
    };

    const checkForUpdate = () => {
      if (!registration) return;
      if (document.visibilityState !== "visible") return;
      void registration
        .update()
        .then(() => {
          if (cancelled || !registration) return;
          promptWaiting(registration.waiting);
          trackInstalling(registration.installing);
        })
        .catch(() => {});
    };

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange,
    );
    document.addEventListener("visibilitychange", checkForUpdate);
    window.addEventListener("pageshow", checkForUpdate);

    void navigator.serviceWorker
      .register(PWA_SW_PATH, { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        if (cancelled) return;
        registration = reg;
        promptWaiting(reg.waiting);
        trackInstalling(reg.installing);
        reg.addEventListener("updatefound", () => {
          trackInstalling(reg.installing);
        });
      })
      .catch(() => {
        /* SW optional — install still works with manifest alone */
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
      document.removeEventListener("visibilitychange", checkForUpdate);
      window.removeEventListener("pageshow", checkForUpdate);
    };
  }, [
    shell.pwa.updateDescription,
    shell.pwa.updateReload,
    shell.pwa.updateTitle,
  ]);

  // --- Bridge offline snapshot ---
  useEffect(() => {
    if (!bar.hasFleetData || bar.aumLabel === "—") return;
    writeBridgeSnapshot({
      aumLabel: bar.aumLabel,
      dayChangeLabel: bar.dayChangeLabel ?? "—",
      dayChangePctLabel: bar.dayChangePctLabel ?? "—",
      dayChangeDirection: bar.dayChangeDirection ?? "flat",
      btcDominanceLabel: bar.btcDominanceLabel ?? "—",
      lastUpdated: bar.lastUpdated ?? "",
    });
  }, [bar]);

  // Bridge visit + engagement clock
  useEffect(() => {
    const isBridge = pathname === "/bridge" || pathname.startsWith("/bridge/");
    if (!isBridge || bridgeVisitRecordedRef.current) return;
    bridgeVisitRecordedRef.current = true;
    const now = Date.now();
    const next = touchEngagementState(readPwaInstallEngagementState(), now, {
      bridgeVisit: true,
    });
    writePwaInstallEngagementState(next);
    // Event-driven state updates from navigation — intentional.
    queueMicrotask(() => {
      setEngagement(next);
      setNowMs(now);
    });
  }, [pathname]);

  // One-shot engagement delay — no perpetual 5s interval.
  const dismissCount = dismiss.dismissCount;
  useEffect(() => {
    if (standalone) return;
    if (isPwaInstallMaxDismissed({ dismissedAt: null, dismissCount })) return;
    if (!(engagement.firstSeenAt > 0)) return;

    const now = Date.now();
    const remaining = pwaInstallEngagementDelayRemainingMs(
      engagement.firstSeenAt,
      now,
      PWA_INSTALL_ENGAGEMENT_DELAY_MS,
    );
    if (remaining === 0) return;

    const id = window.setTimeout(() => {
      setNowMs(Date.now());
    }, remaining + 50);
    return () => window.clearTimeout(id);
  }, [standalone, dismissCount, engagement.firstSeenAt]);

  // --- BIP + appinstalled ---
  useEffect(() => {
    let cancelled = false;
    setPwaBipManagedByProvider(true);

    // Pick up any `beforeinstallprompt` captured by the `<head>` bootstrap
    // before React hydrated `PwaProvider`. Check `installPromptRef.current`
    // first so StrictMode double-mounts or effect re-runs still sync `hasBip`.
    const deferred =
      installPromptRef.current ??
      consumeDeferredBeforeInstallPrompt<BeforeInstallPromptEvent>();
    if (
      deferred &&
      shouldCaptureBeforeInstallPrompt({
        standalone: isCaptainStandaloneDisplay(),
        dismiss: readPwaInstallDismissState(),
      })
    ) {
      installPromptRef.current = deferred;
      queueMicrotask(() => {
        if (!cancelled) setHasBip(true);
      });
    }

    const onBeforeInstall = (event: Event) => {
      clearDeferredBeforeInstallPrompt();
      const capture = shouldCaptureBeforeInstallPrompt({
        standalone: isCaptainStandaloneDisplay(),
        dismiss: readPwaInstallDismissState(),
      });
      if (!capture) return;
      // Must be synchronous — Chrome drops the event otherwise.
      event.preventDefault();
      installPromptRef.current = event as BeforeInstallPromptEvent;
      setHasBip(true);
    };

    const onInstalled = () => {
      clearDeferredBeforeInstallPrompt();
      installPromptRef.current = null;
      setHasBip(false);
      setForceOpen(false);
      suppressCoachDismissRef.current = true;
      setCoachOpen(false);
      clearPwaInstallDismissState();
      sessionMarkedRef.current = true;
      writePwaInstallSessionShown();
      emitInstallStateChange();
      toast.success(shell.pwa.installedTitle, {
        description: shell.pwa.installedDescription,
      });
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      cancelled = true;
      setPwaBipManagedByProvider(false);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [shell.pwa.installedDescription, shell.pwa.installedTitle]);

  useEffect(() => {
    setPwaBipAvailable(hasBip);
    return () => setPwaBipAvailable(false);
  }, [hasBip]);

  // --- Offline toast ---
  useEffect(() => {
    const syncOnlineState = () => {
      const offline = !navigator.onLine;
      if (offline && !wasOfflineRef.current) {
        toast.message(shell.pwa.offlineTitle, {
          description: shell.pwa.offlineDescription,
          icon: <WifiOff className="size-4" aria-hidden />,
        });
      }
      wasOfflineRef.current = offline;
    };

    syncOnlineState();
    window.addEventListener("online", syncOnlineState);
    window.addEventListener("offline", syncOnlineState);
    return () => {
      window.removeEventListener("online", syncOnlineState);
      window.removeEventListener("offline", syncOnlineState);
    };
  }, [shell.pwa.offlineDescription, shell.pwa.offlineTitle]);

  const surface = useMemo((): PwaInstallSurface => {
    if (standalone) return "hidden";
    const resolved = resolvePwaInstallSurface({
      platform,
      hasBip,
    });
    // Safety: force-open never stays on a hidden surface.
    if (resolved === "hidden" && forceOpen) return "desktop-manual";
    return resolved;
  }, [standalone, platform, hasBip, forceOpen]);

  const decision = useMemo(
    () =>
      decidePwaInstallPrompt({
        nowMs,
        standalone,
        cookieConsentResolved: forceOpen ? true : cookieConsentResolved,
        onboardingComplete,
        pathname,
        dismiss,
        engagement,
        surface,
        sessionAlreadyShown: forceOpen ? false : sessionShown,
        forceOpen,
      }),
    [
      nowMs,
      standalone,
      cookieConsentResolved,
      onboardingComplete,
      pathname,
      dismiss,
      engagement,
      surface,
      sessionShown,
      forceOpen,
    ],
  );

  /** Once per tab session — set only on real interaction, not when the card first becomes eligible. */
  const markSessionShown = useCallback(() => {
    if (sessionMarkedRef.current) return;
    sessionMarkedRef.current = true;
    writePwaInstallSessionShown();
    emitInstallStateChange();
  }, []);

  /** Explicit “Not now” / BIP reject — snooze + session so auto-prompt stays quiet. */
  const handleDismiss = useCallback(() => {
    const next = nextDismissState(dismiss, Date.now());
    writePwaInstallDismissState(next);
    markSessionShown();
    setForceOpen(false);
    setCoachOpen(false);
    emitInstallStateChange();
  }, [dismiss, markSessionShown]);

  /**
   * Coach closed after education (Got it / backdrop / X) — hide auto-prompt for
   * the rest of this tab session, but do **not** burn a 14-day snooze.
   * Profile recovery (forceOpen) can still open install again.
   */
  const handleCoachSoftClose = useCallback(() => {
    markSessionShown();
    setForceOpen(false);
    setCoachOpen(false);
  }, [markSessionShown]);

  const handleBipInstall = useCallback(async (): Promise<BipInstallResult> => {
    const prompt = installPromptRef.current;
    if (!prompt) return "missing";
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      clearDeferredBeforeInstallPrompt();
      installPromptRef.current = null;
      setHasBip(false);
      if (outcome === "dismissed") {
        handleDismiss();
        return "dismissed";
      }
      // Accepted — appinstalled handler also marks session; mark here for browsers
      // that skip appinstalled.
      markSessionShown();
      setForceOpen(false);
      return "accepted";
    } catch {
      // Gesture lost or prompt already used — keep the event, do not snooze.
      return "failed";
    }
  }, [handleDismiss, markSessionShown]);

  // Chromium with a captured BIP: native Install in the same user gesture.
  // Otherwise open the manual coach (iOS / Safari / Chrome without BIP).
  useEffect(() => {
    const onOpen = () => {
      if (isCaptainStandaloneDisplay()) {
        toast.message(shell.pwa.alreadyInstalledTitle, {
          description: shell.pwa.alreadyInstalledDescription,
        });
        return;
      }
      void handleBipInstall().then((result) => {
        if (result === "accepted" || result === "dismissed") return;
        setForceOpen(true);
        setNowMs(Date.now());
        if (result === "failed") return;
        setCoachOpen(true);
      });
    };
    window.addEventListener(CAPTAIN_OPEN_PWA_INSTALL_EVENT, onOpen);
    return () => {
      window.removeEventListener(CAPTAIN_OPEN_PWA_INSTALL_EVENT, onOpen);
    };
  }, [
    handleBipInstall,
    shell.pwa.alreadyInstalledDescription,
    shell.pwa.alreadyInstalledTitle,
  ]);

  const handlePrimary = useCallback(() => {
    if (decision.surface === "bip") {
      void handleBipInstall();
      return;
    }
    // Opening the coach is engagement; session is marked when the coach closes.
    setCoachOpen(true);
  }, [decision.surface, handleBipInstall]);

  const coachVariant = coachVariantForPlatform(
    platform === "standalone" ? "other" : platform,
  );

  const cardCopy = useMemo(
    () => ({
      title: shell.pwa.installTitle,
      description: shell.pwa.installDescription,
      installButton: shell.pwa.installButton,
      howToButton: shell.pwa.howToButton,
      notNow: shell.pwa.notNow,
      dismissAria: shell.pwa.dismissAria,
      dialogAria: shell.pwa.dialogAria,
      hint: shell.pwa.installHint,
    }),
    [shell.pwa],
  );

  const coachCopy = useMemo(
    () => ({
      title: shell.pwa.coachTitle,
      description: shell.pwa.coachDescription,
      descriptionDesktop: shell.pwa.coachDescriptionDesktop,
      descriptionFirefoxDesktop: shell.pwa.coachDescriptionFirefoxDesktop,
      gotIt: shell.pwa.gotIt,
      steps: {
        ios: [
          shell.pwa.steps.ios1,
          shell.pwa.steps.ios2,
          shell.pwa.steps.ios3,
        ] as [string, string, string],
        iosChrome: [
          shell.pwa.steps.iosChrome1,
          shell.pwa.steps.iosChrome2,
          shell.pwa.steps.iosChrome3,
        ] as [string, string, string],
        macSafari: [
          shell.pwa.steps.mac1,
          shell.pwa.steps.mac2,
          shell.pwa.steps.mac3,
        ] as [string, string, string],
        chromeDesktop: [
          shell.pwa.steps.chromeDesktop1,
          shell.pwa.steps.chromeDesktop2,
          shell.pwa.steps.chromeDesktop3,
        ] as [string, string, string],
        chromeAndroid: [
          shell.pwa.steps.chromeAndroid1,
          shell.pwa.steps.chromeAndroid2,
          shell.pwa.steps.chromeAndroid3,
        ] as [string, string, string],
        edgeDesktop: [
          shell.pwa.steps.edgeDesktop1,
          shell.pwa.steps.edgeDesktop2,
          shell.pwa.steps.edgeDesktop3,
        ] as [string, string, string],
        firefoxDesktop: [
          shell.pwa.steps.firefoxDesktop1,
          shell.pwa.steps.firefoxDesktop2,
          shell.pwa.steps.firefoxDesktop3,
        ] as [string, string, string],
        desktop: [
          shell.pwa.steps.desktop1,
          shell.pwa.steps.desktop2,
          shell.pwa.steps.desktop3,
        ] as [string, string, string],
      },
      iosChromeNote: shell.pwa.iosChromeNote,
      iosChromeAddressBarNote: shell.pwa.iosChromeAddressBarNote,
      chromeDesktopInstalledNote: shell.pwa.chromeDesktopInstalledNote,
    }),
    [shell.pwa],
  );

  const showCard = decision.show && !coachOpen;

  return (
    <>
      {showCard ? (
        <PwaInstallCard
          copy={cardCopy}
          mode={decision.surface === "bip" ? "bip" : "manual"}
          onPrimary={handlePrimary}
          onDismiss={handleDismiss}
          autoFocus={forceOpen}
        />
      ) : null}

      <PwaInstallCoachSheet
        open={coachOpen}
        onOpenChange={(open) => {
          if (!open && coachOpen) {
            if (suppressCoachDismissRef.current) {
              suppressCoachDismissRef.current = false;
              setCoachOpen(false);
              return;
            }
            handleCoachSoftClose();
            return;
          }
          setCoachOpen(open);
        }}
        variant={coachVariant}
        copy={coachCopy}
      />
    </>
  );
}
