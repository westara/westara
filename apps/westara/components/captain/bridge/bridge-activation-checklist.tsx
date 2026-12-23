"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { BridgeActivationCard } from "@/components/captain/bridge/bridge-activation-card";
import {
  clearBridgeSetupProgressClientCache,
  useBridgeSetupProgress,
} from "@/hooks/use-bridge-setup-progress";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type ActivationFeatureAccess,
  activationDismissHref,
  applyLiveSetupProgressToOnboardingSnapshot,
  BRIDGE_SETUP_OPEN_EVENT,
  buildActivationChecklist,
  DEFAULT_ACTIVATION_FEATURE_ACCESS,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  dismissActivationChecklist,
  getActivationClientState,
  getActivationServerState,
  markActivationJourneyActive,
  postSetupChecklistAction,
  resumeActivationChecklist,
  subscribeActivationChecklist,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { PARKED_FOCUS_HINT_STORAGE_KEY } from "@/lib/onboarding/preference-wizard-shared";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

const FOCUS_HINT_EVENT = "westara-focus-hint";

function subscribeFocusHint(onChange: () => void): () => void {
  window.addEventListener(FOCUS_HINT_EVENT, onChange);
  return () => window.removeEventListener(FOCUS_HINT_EVENT, onChange);
}

function readFocusHint(): boolean {
  try {
    return sessionStorage.getItem(PARKED_FOCUS_HINT_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeFocusHint(): void {
  try {
    sessionStorage.setItem(PARKED_FOCUS_HINT_STORAGE_KEY, "1");
  } catch {
    // Private mode: the handoff query still shows the line once.
  }
  window.dispatchEvent(new Event(FOCUS_HINT_EVENT));
}

function clearFocusHint(): void {
  try {
    sessionStorage.removeItem(PARKED_FOCUS_HINT_STORAGE_KEY);
  } catch {
    // Ignore.
  }
  window.dispatchEvent(new Event(FOCUS_HINT_EVENT));
}

type BridgeActivationChecklistProps = {
  snapshot: FamilyWealthOnboardingSnapshot;
  /** SSR plan gates. The setup-progress fetch overrides them when it arrives. */
  features?: ActivationFeatureAccess;
  /** Signals panel: core work remains, or the finish card is still due. */
  visible: boolean;
  /** Another card on the page asks first. */
  quietCta?: boolean;
  className?: string;
};

/**
 * Übersicht Einrichten. One next step, a collapsed done line, and a finish
 * card that shows once. Dismiss is stored on the captain.
 */
export function BridgeActivationChecklist({
  snapshot,
  features: featuresProp,
  visible,
  quietCta,
  className,
}: BridgeActivationChecklistProps) {
  const { focus } = useCaptainFocus();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const setupFromUrl = searchParams.get("setup") === "1";
  const fromOnboarding =
    searchParams.get("from") === "onboarding" && setupFromUrl;
  const [setupForced, setSetupForced] = useState(false);
  const [handoffWelcome, setHandoffWelcome] = useState(fromOnboarding);
  const focusHintStored = useSyncExternalStore(
    subscribeFocusHint,
    readFocusHint,
    () => false,
  );
  const [ignoreSetupUrl, setIgnoreSetupUrl] = useState(false);
  const [openNonce, setOpenNonce] = useState(0);
  const [finishLatched, setFinishLatched] = useState(false);
  const setupDeepLink = (setupFromUrl && !ignoreSetupUrl) || setupForced;
  const sectionRef = useRef<HTMLElement | null>(null);
  const scrollGeneration = useRef(0);
  const resumedForOpenNonceRef = useRef<number | null>(null);
  const cardSeenRef = useRef(false);
  // Server and the hydration render both skip the card. localStorage and the
  // setup-progress fetch can show it only after this paint, so the section
  // is not inserted during hydration.
  const [clientReady, setClientReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setClientReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const [prevSetupFromUrl, setPrevSetupFromUrl] = useState(setupFromUrl);
  if (setupFromUrl !== prevSetupFromUrl) {
    setPrevSetupFromUrl(setupFromUrl);
    if (!setupFromUrl && setupForced) setSetupForced(false);
  }

  useEffect(() => {
    const onOpen = () => {
      resumeActivationChecklist();
      setIgnoreSetupUrl(false);
      setSetupForced(true);
      setOpenNonce((n) => n + 1);
    };
    window.addEventListener(BRIDGE_SETUP_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(BRIDGE_SETUP_OPEN_EVENT, onOpen);
  }, []);

  const clientState = useSyncExternalStore(
    subscribeActivationChecklist,
    getActivationClientState,
    getActivationServerState,
  );

  const {
    features: fetchedFeatures,
    forceSetup,
    isSuccess: featuresReady,
    clearForceSetupOptimistic,
    invalidate: invalidateSetupProgress,
    data: setupProgress,
  } = useBridgeSetupProgress(true);

  const [forceSetupDismissed, setForceSetupDismissed] = useState(false);
  const [prevForceSetup, setPrevForceSetup] = useState(forceSetup);
  if (forceSetup !== prevForceSetup) {
    setPrevForceSetup(forceSetup);
    if (!forceSetup) setForceSetupDismissed(false);
  }
  const effectiveForceSetup = forceSetup && !forceSetupDismissed;
  const planFeatures = useMemo((): ActivationFeatureAccess => {
    if (featuresReady) return fetchedFeatures;
    return { ...DEFAULT_ACTIVATION_FEATURE_ACCESS, ...featuresProp };
  }, [featuresProp, featuresReady, fetchedFeatures]);

  useEffect(() => {
    if (!effectiveForceSetup) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      resumeActivationChecklist();
      setIgnoreSetupUrl(false);
      setSetupForced(true);
      setOpenNonce((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveForceSetup]);

  const checklistSnapshot = useMemo(
    () =>
      applyLiveSetupProgressToOnboardingSnapshot(
        snapshot,
        setupProgress?.snapshot,
      ),
    [setupProgress?.snapshot, snapshot],
  );

  const model = useMemo(
    () =>
      buildActivationChecklist({
        snapshot: checklistSnapshot,
        focus,
        skipped: clientState.skipped,
        confirmedHouseholdName: clientState.confirmedHouseholdName,
        features: planFeatures,
      }),
    [
      checklistSnapshot,
      clientState.confirmedHouseholdName,
      clientState.skipped,
      focus,
      planFeatures,
    ],
  );

  const canLatchFinish =
    clientState.serverPrefsLoaded &&
    model.allResolved &&
    !clientState.completionSeen &&
    !clientState.dismissed;
  if (canLatchFinish && !finishLatched) setFinishLatched(true);
  if (!model.allResolved && finishLatched) setFinishLatched(false);

  useEffect(() => {
    if (!finishLatched) return;
    postSetupChecklistAction({ action: "completion-seen" });
  }, [finishLatched]);

  useEffect(() => {
    if (visible && model.hasOpenSteps) markActivationJourneyActive();
  }, [model.hasOpenSteps, visible]);

  useEffect(() => {
    if (!setupDeepLink) {
      resumedForOpenNonceRef.current = null;
      return;
    }
    scrollGeneration.current = openNonce;
    if (resumedForOpenNonceRef.current !== openNonce) {
      resumedForOpenNonceRef.current = openNonce;
      resumeActivationChecklist();
    }
    const gen = openNonce;
    const timer = window.setTimeout(() => {
      if (gen !== scrollGeneration.current) return;
      sectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [openNonce, setupDeepLink]);

  useEffect(() => {
    if (!fromOnboarding) return;
    writeFocusHint();
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setHandoffWelcome(true);
      setIgnoreSetupUrl(false);
      setSetupForced(true);
      setOpenNonce((n) => n + 1);
      resumeActivationChecklist({ countReopen: false });
    });
    return () => {
      cancelled = true;
    };
  }, [fromOnboarding]);

  const clearOpsForceIfNeeded = useCallback(() => {
    if (!forceSetup && !effectiveForceSetup) return;
    setForceSetupDismissed(true);
    clearForceSetupOptimistic();
    void captainFetchJson("/api/bridge/setup-force-clear", { method: "POST" })
      .then(() => {
        clearBridgeSetupProgressClientCache();
        void invalidateSetupProgress();
      })
      .catch(() => {
        // Stay closed. A refetch would only bring forceSetup back.
      });
  }, [
    clearForceSetupOptimistic,
    effectiveForceSetup,
    forceSetup,
    invalidateSetupProgress,
  ]);

  const onDismiss = useCallback(() => {
    setIgnoreSetupUrl(true);
    const stripSetupQuery = setupFromUrl || setupForced || handoffWelcome;
    setSetupForced(false);
    setHandoffWelcome(false);
    setFinishLatched(false);
    clearFocusHint();
    dismissActivationChecklist();
    clearOpsForceIfNeeded();
    if (stripSetupQuery) {
      router.replace(activationDismissHref(pathname, searchParams.toString()), {
        scroll: false,
      });
    }
  }, [
    clearOpsForceIfNeeded,
    handoffWelcome,
    pathname,
    router,
    searchParams,
    setupForced,
    setupFromUrl,
  ]);

  const show =
    model.goalPromisesNumber ||
    model.holdsPage === true ||
    visible ||
    effectiveForceSetup ||
    handoffWelcome ||
    clientState.forceOpen ||
    (setupDeepLink && !clientState.dismissed);

  useEffect(() => {
    if (!show || !model.hasOpenSteps || cardSeenRef.current) return;
    cardSeenRef.current = true;
    postSetupChecklistAction({ action: "card-seen" });
  }, [model.hasOpenSteps, show]);

  if (!clientReady || !show) return null;

  const mode = finishLatched
    ? "finish"
    : model.allResolved
      ? "summary"
      : "live";

  return (
    <BridgeActivationCard
      model={model}
      focus={focus}
      mode={mode}
      handoffWelcome={handoffWelcome && mode === "live"}
      showFocusHint={
        mode === "live" &&
        focus === "unified" &&
        (handoffWelcome || focusHintStored)
      }
      onDismiss={onDismiss}
      sectionRef={sectionRef}
      quietCta={quietCta}
      className={cn(
        handoffWelcome &&
          "bridge-activation-panel--handoff captain-whisper-enter",
        className,
      )}
    />
  );
}
