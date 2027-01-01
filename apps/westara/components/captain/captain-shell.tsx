"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import {
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AlertToasts } from "@/components/captain/alert-toasts";
import { BankAisHost } from "@/components/captain/bank-ais/bank-ais-host";
import { BudgetOutboxConflictSheet } from "@/components/captain/budget/budget-outbox-conflict-sheet";
import { CaptainMobileNavDrawer } from "@/components/captain/captain-mobile-nav-drawer";
import { CaptainPhoneOverflowBookProvider } from "@/components/captain/captain-phone-overflow-book";
import { CaptainsBar } from "@/components/captain/captains-bar";
import { CommandPalette } from "@/components/captain/command-palette";
import { DemoModeBanner } from "@/components/captain/demo-mode-banner";
import { FeedbackProvider } from "@/components/captain/feedback/feedback-provider";
import { ForgotPasswordBanner } from "@/components/captain/forgot-password-banner";
import { HouseholdWelcomeDialog } from "@/components/captain/household/household-welcome-dialog";
import { HouseholdBankImportHost } from "@/components/captain/household-bank-import-host";
import { PasskeyOfferBanner } from "@/components/captain/passkey-offer-banner";
import { PwaProvider } from "@/components/captain/pwa-provider";
import { QuickImportSheet } from "@/components/captain/quick-import-sheet";
import { CaptainMobileNav, CaptainSidebar } from "@/components/captain/sidebar";
import { SkipLink } from "@/components/captain/skip-link";
import { UndoToastBar } from "@/components/captain/undo-toast-bar";
import { WealthapiConnectHost } from "@/components/captain/wealthapi-connect/wealthapi-connect-host";
import { SovereignModeBanner } from "@/components/deployment/sovereign-mode-banner";
import { useCaptainAppViewport } from "@/hooks/use-captain-app-viewport";
import {
  mapBarStatsToProps,
  useCaptainBarStats,
} from "@/hooks/use-captain-bar-stats";
import { useCaptainChromeDisplayName } from "@/hooks/use-captain-display-name";
import { useCommandPalette } from "@/hooks/use-command-palette";
import { useIsMobile } from "@/hooks/use-mobile";
import { clearAskPanelSession } from "@/lib/captain/ai/ai-ask-panel-session-shared";
import {
  type AiChatContextRequest,
  aiChatContextFromPathname,
} from "@/lib/captain/ai/ai-chat-context-shared";
import type { CaptainOpenInsightsDetail } from "@/lib/captain/ai/ai-insights-shared";
import {
  bindActivationStorageUserIdSilent,
  setActivationStorageUserId,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import {
  type CaptainFocus,
  isCaptainBridgeRoute,
} from "@/lib/captain/core/captain-focus-shared";
import {
  CAPTAIN_OPEN_AI_EVENT,
  type CaptainOpenAiDetail,
} from "@/lib/captain/integrations/xai-integration-shared";
import { resetCaptainMobileHistory } from "@/lib/captain/nav/captain-mobile-back-shared";
import {
  getCaptainSidebarCollapsedSnapshot,
  persistCaptainSidebarCollapsedPreference,
  resolveCaptainSidebarCollapsedNow,
  subscribeCaptainSidebarCollapsed,
} from "@/lib/captain/theme/sidebar-preference-client";
import { shellFontClassName } from "@/lib/fonts";
import type { HouseholdChromeSnapshot } from "@/lib/household/household-chrome-shared";
import { cn } from "@/lib/utils";
import { BudgetOutboxProvider } from "@/providers/budget-outbox-provider";
import { CaptainActualsSplitProvider } from "@/providers/captain-actuals-split-provider";
import { CaptainBaseCurrencyProvider } from "@/providers/captain-base-currency-provider";
import { CaptainContractsProvider } from "@/providers/captain-contracts-provider";
import { CaptainFocusProvider } from "@/providers/captain-focus-provider";
import { CaptainIlliquidProvider } from "@/providers/captain-illiquid-provider";
import { CaptainPortemonnaieNavProvider } from "@/providers/captain-portemonnaie-nav";
import { PositionMetadataProvider } from "@/providers/position-metadata-provider";
import { UndoStackProvider } from "@/providers/undo-stack-provider";

const AiAssistantSheet = dynamic(
  () =>
    import("@/components/captain/intelligence/ai-assistant-sheet").then(
      (mod) => mod.AiAssistantSheet,
    ),
  { ssr: false },
);

type CaptainShellProps = {
  children: ReactNode;
  userEmail?: string | null;
  userDisplayName?: string | null;
  /** Portfolio reporting currency — KPI / money chrome. */
  baseCurrency?: string | null;
  /** Auth user id — scopes day-0 setup localStorage (dismiss/skip). */
  userId?: string | null;
  initialSidebarCollapsed?: boolean;
  hasUserSession?: boolean;
  onboardingCompletedAt?: string | null;
  /** is_demo household. Hides the description lines under sidebar items. */
  demoHousehold?: boolean;
  captainFocus?: CaptainFocus | null;
  illiquidEnabled?: boolean | null;
  contractsEnabled?: boolean | null;
  /** Haushalt row. True when this member already has a Portemonnaie. */
  portemonnaieNavEnabled?: boolean;
  actualsSplitEnabled?: boolean | null;
  hasOpsAccess?: boolean;
  householdChrome?: HouseholdChromeSnapshot | null;
  /** IBKR Flex new connects effectively on (server-resolved policy). */
  ibkrConnectOffered?: boolean;
  /** Self-hosted deployment: hides built-in AI entry points. */
  sovereign?: boolean;
};

export function CaptainShell({
  children,
  userEmail,
  userDisplayName,
  baseCurrency = null,
  userId = null,
  initialSidebarCollapsed = false,
  hasUserSession = false,
  onboardingCompletedAt = null,
  demoHousehold = false,
  captainFocus = null,
  illiquidEnabled = false,
  contractsEnabled = false,
  portemonnaieNavEnabled = false,
  actualsSplitEnabled = true,
  hasOpsAccess = false,
  householdChrome = null,
  ibkrConnectOffered = false,
  sovereign = false,
}: CaptainShellProps) {
  const pathname = usePathname();
  const chromeDisplayName = useCaptainChromeDisplayName(
    userId,
    userDisplayName,
  );
  const { data: barStats } = useCaptainBarStats(hasUserSession);
  const bar = mapBarStatsToProps(barStats);
  useCaptainAppViewport();
  const isSidebarCollapsed = useSyncExternalStore(
    subscribeCaptainSidebarCollapsed,
    getCaptainSidebarCollapsedSnapshot,
    () => initialSidebarCollapsed,
  );

  const [aiOpen, setAiOpen] = useState(false);
  const [aiEverOpened, setAiEverOpened] = useState(false);
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string | null>(null);
  /** Composer draft only — never auto-sends (e.g. 90d audit Warum?). */
  const [aiInitialDraft, setAiInitialDraft] = useState<string | null>(null);
  /** Bumps on each open-ai event so identical prompts re-send while sheet is open. */
  const [aiPromptNonce, setAiPromptNonce] = useState(0);
  const [aiChatContext, setAiChatContext] =
    useState<AiChatContextRequest | null>(null);
  const [aiExplainContext, setAiExplainContext] =
    useState<CaptainOpenAiDetail["explainContext"]>(undefined);
  const [aiSurface, setAiSurface] = useState<"ask" | "recap">("ask");
  const [aiInsightsRequest, setAiInsightsRequest] =
    useState<CaptainOpenInsightsDetail | null>(null);
  /** Mobile left nav drawer — opened from top-bar menu. */
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileNavPath, setMobileNavPath] = useState(pathname);
  if (mobileNavPath !== pathname) {
    setMobileNavPath(pathname);
    setMobileNavOpen(false);
  }
  const openAskFromChrome = useCallback(() => {
    if (sovereign) return;
    const search = typeof window !== "undefined" ? window.location.search : "";
    setAiChatContext(aiChatContextFromPathname(pathname, search));
    setAiSurface("ask");
    setAiEverOpened(true);
    setAiOpen(true);
  }, [pathname, sovereign]);

  const consumeAiInitialPrompt = useCallback(() => {
    setAiInitialPrompt(null);
    setAiPromptNonce(0);
  }, []);

  const { open: paletteOpen, setOpen: setPaletteOpen } = useCommandPalette({
    onOpenAi: openAskFromChrome,
    hasFleetData: bar.hasFleetData,
  });
  const isMobile = useIsMobile();
  /**
   * Übersicht desktop: the command field sits in the bar, so the sidebar
   * loop is redundant. Phone keeps the drawer and the top sheet.
   */
  const dockBarSearch = isCaptainBridgeRoute(pathname) && !isMobile;
  const searchHostRef = useRef<HTMLDivElement>(null);
  const [searchHost, setSearchHost] = useState<HTMLDivElement | null>(null);
  const wasDockedRef = useRef(dockBarSearch);
  useLayoutEffect(() => {
    setSearchHost(dockBarSearch ? searchHostRef.current : null);
    if (wasDockedRef.current && !dockBarSearch) setPaletteOpen(false);
    wasDockedRef.current = dockBarSearch;
  }, [dockBarSearch, setPaletteOpen]);

  /**
   * First paint must match the cookie SSR snapshot. A render-time
   * `typeof window` sync collapses the brand before hydrate and trips React 19.
   * Bootstrap + CSS cover the no-cookie compact case. Persist writes the
   * resolved client value so the next SSR cookie matches.
   */
  useLayoutEffect(() => {
    persistCaptainSidebarCollapsedPreference(
      resolveCaptainSidebarCollapsedNow(),
    );
  }, []);

  /**
   * New captain session (login / layout remount) starts a fresh phone stack so
   * Back never pops into auth or another origin. Runs in layout so it beats
   * CaptainsBar's remember effect.
   */
  useLayoutEffect(() => {
    resetCaptainMobileHistory();
  }, []);

  /**
   * Scope Einrichten dismiss/skip localStorage to this captain.
   * Silent bind during client render (before children) so Bridge signals
   * read the correct per-user dismiss on the first client snapshot.
   * Notify only from the effect so we never dispatch mid-render.
   */
  if (typeof window !== "undefined") {
    bindActivationStorageUserIdSilent(userId);
  }
  useEffect(() => {
    setActivationStorageUserId(userId);
    return () => setActivationStorageUserId(null);
  }, [userId]);

  const prevAskPanelUserIdRef = useRef(userId);
  useEffect(() => {
    if (prevAskPanelUserIdRef.current !== userId) {
      clearAskPanelSession();
      prevAskPanelUserIdRef.current = userId;
    }
  }, [userId]);

  useEffect(() => {
    if (sovereign) return;
    const onOpenAi = (event: Event) => {
      const detail = (event as CustomEvent<CaptainOpenAiDetail>).detail;
      const draft = detail?.initialDraft?.trim() || null;
      setAiInitialDraft(draft);
      // Draft wins over auto-send prompt (composer prefill without send).
      setAiInitialPrompt(
        draft ? null : (detail?.initialPrompt?.trim() ?? null),
      );
      setAiPromptNonce(detail?.promptNonce ?? 0);
      const search =
        typeof window !== "undefined" ? window.location.search : "";
      setAiChatContext(
        detail?.context ?? aiChatContextFromPathname(pathname, search),
      );
      setAiSurface(detail?.surface === "recap" ? "recap" : "ask");
      setAiInsightsRequest(detail?.insightsRequest ?? null);
      setAiExplainContext(detail?.explainContext);
      setAiEverOpened(true);
      setAiOpen(true);
    };
    window.addEventListener(CAPTAIN_OPEN_AI_EVENT, onOpenAi);
    return () => {
      window.removeEventListener(CAPTAIN_OPEN_AI_EVENT, onOpenAi);
    };
  }, [pathname, sovereign]);

  const handleSidebarToggle = useCallback(() => {
    persistCaptainSidebarCollapsedPreference(!isSidebarCollapsed);
  }, [isSidebarCollapsed]);

  return (
    <CaptainBaseCurrencyProvider currency={baseCurrency}>
      <CaptainFocusProvider initialFocus={captainFocus}>
        <CaptainIlliquidProvider initialEnabled={illiquidEnabled}>
          <CaptainContractsProvider initialEnabled={contractsEnabled}>
            <CaptainPortemonnaieNavProvider enabled={portemonnaieNavEnabled}>
              <CaptainActualsSplitProvider initialEnabled={actualsSplitEnabled}>
                <UndoStackProvider>
                  <BudgetOutboxProvider userId={userId}>
                    <FeedbackProvider>
                      <PositionMetadataProvider>
                        <div
                          className={cn(
                            shellFontClassName,
                            // Do NOT add Tailwind `relative` / `absolute` / `fixed` here —
                            // those utilities override `.captain-app-shell { position: fixed }`
                            // (utilities layer wins components) and un-pin the shell so
                            // sidebar chrome (collapse / feedback buttons) can land outside
                            // the visible viewport under body overflow:hidden.
                            "captain-app-shell flex overflow-hidden bg-background",
                          )}
                        >
                          <SkipLink />
                          <AlertToasts />
                          <CommandPalette
                            open={paletteOpen}
                            onOpenChange={setPaletteOpen}
                            onOpenAi={sovereign ? undefined : openAskFromChrome}
                            hasFleetData={bar.hasFleetData}
                            searchHost={dockBarSearch ? searchHost : null}
                          />
                          {!sovereign && (aiEverOpened || aiOpen) ? (
                            <Suspense fallback={null}>
                              <AiAssistantSheet
                                open={aiOpen}
                                onOpenChange={(open) => {
                                  setAiOpen(open);
                                  if (!open) {
                                    setAiInitialPrompt(null);
                                    setAiInitialDraft(null);
                                    setAiPromptNonce(0);
                                    setAiChatContext(null);
                                    setAiInsightsRequest(null);
                                    setAiExplainContext(undefined);
                                  }
                                }}
                                initialPrompt={aiInitialPrompt}
                                initialDraft={aiInitialDraft}
                                promptNonce={aiPromptNonce}
                                chatContext={aiChatContext}
                                explainContext={aiExplainContext}
                                captainName={chromeDisplayName}
                                initialSurface={aiSurface}
                                insightsRequest={aiInsightsRequest}
                                isReadOnly={
                                  householdChrome?.actorRole === "viewer"
                                }
                                actorRole={
                                  householdChrome?.actorRole ?? "owner"
                                }
                                actorUserId={userId}
                                householdId={
                                  householdChrome?.householdId ?? null
                                }
                                memberCount={householdChrome?.memberCount ?? 1}
                                onPromptConsumed={consumeAiInitialPrompt}
                              />
                            </Suspense>
                          ) : null}
                          <CaptainSidebar
                            isCollapsed={isSidebarCollapsed}
                            onToggle={handleSidebarToggle}
                            suppressHydrationWarning
                            onboardingCompletedAt={onboardingCompletedAt}
                            demoHousehold={demoHousehold}
                            hasOpsAccess={hasOpsAccess}
                            userEmail={userEmail}
                            userDisplayName={chromeDisplayName}
                            userId={userId}
                            householdChrome={householdChrome}
                          />

                          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                            <DemoModeBanner demoHousehold={demoHousehold} />
                            <SovereignModeBanner />
                            <CaptainPhoneOverflowBookProvider>
                              <CaptainsBar
                                {...bar}
                                userEmail={userEmail}
                                userDisplayName={chromeDisplayName}
                                userId={userId}
                                householdChrome={householdChrome}
                                hasUserSession={hasUserSession}
                                ibkrConnectOffered={ibkrConnectOffered}
                                onAiOpen={
                                  sovereign ? undefined : openAskFromChrome
                                }
                                onSearchOpen={() => setPaletteOpen(true)}
                                barSearchHostRef={
                                  dockBarSearch ? searchHostRef : undefined
                                }
                                onMobileMenuOpen={() =>
                                  setMobileNavOpen((open) => !open)
                                }
                                mobileMenuOpen={mobileNavOpen}
                              />

                              <main
                                id="main-content"
                                tabIndex={-1}
                                className="captain-main min-h-0 flex-1 overflow-y-auto overflow-x-clip overscroll-contain outline-none"
                              >
                                <Suspense fallback={null}>
                                  <ForgotPasswordBanner userId={userId} />
                                </Suspense>
                                {demoHousehold ? null : (
                                  <PasskeyOfferBanner
                                    onboardingCompletedAt={
                                      onboardingCompletedAt
                                    }
                                  />
                                )}
                                {children}
                              </main>
                            </CaptainPhoneOverflowBookProvider>

                            <CaptainMobileNav />
                            <CaptainMobileNavDrawer
                              open={mobileNavOpen}
                              onOpenChange={setMobileNavOpen}
                              hasAccount={Boolean(userEmail)}
                              onboardingCompletedAt={onboardingCompletedAt}
                              demoHousehold={demoHousehold}
                              hasOpsAccess={hasOpsAccess}
                            />
                            <QuickImportSheet />
                            <HouseholdBankImportHost />
                            <Suspense fallback={null}>
                              <BankAisHost />
                              <WealthapiConnectHost />
                            </Suspense>
                            {householdChrome?.showWelcome ? (
                              <HouseholdWelcomeDialog
                                chrome={householdChrome}
                              />
                            ) : null}
                            <UndoToastBar />
                            <BudgetOutboxConflictSheet />
                          </div>
                          <PwaProvider
                            bar={bar}
                            onboardingCompletedAt={onboardingCompletedAt}
                          />
                        </div>
                      </PositionMetadataProvider>
                    </FeedbackProvider>
                  </BudgetOutboxProvider>
                </UndoStackProvider>
              </CaptainActualsSplitProvider>
            </CaptainPortemonnaieNavProvider>
          </CaptainContractsProvider>
        </CaptainIlliquidProvider>
      </CaptainFocusProvider>
    </CaptainBaseCurrencyProvider>
  );
}
