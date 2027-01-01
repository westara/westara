"use client";

import {
  CandlestickChart,
  CircleHelp,
  ListChecks,
  MonitorSmartphone,
  NotebookText,
  Plus,
  Radar,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { CaptainGrokIcon } from "@/components/captain/captain-ai-icons";
import {
  CaptainBarSearchField,
  CaptainBarSearchPanel,
} from "@/components/captain/captain-bar-search";
import { Illustration } from "@/components/captain/illustration";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useCaptainStandaloneDisplay } from "@/hooks/use-captain-app-viewport";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useCaptainNav } from "@/hooks/use-captain-nav";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useHelpFaq } from "@/hooks/use-help-faq";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMobilePaletteSheetLayout } from "@/hooks/use-mobile-palette-sheet-layout";
import { useShellCopy } from "@/hooks/use-shell-copy";
import { WESTARA_HELP_LEARN_HREF } from "@/lib/captain/about/westara-about-shared";
import {
  accountHubLedgerViewHref,
  accountManualBookingAction,
} from "@/lib/captain/accounts/account-hub-actions-shared";
import { loadFleetAccountsForPicker } from "@/lib/captain/accounts/accounts-picker-client-shared";
import {
  BRIDGE_SETUP_HREF,
  BRIDGE_SETUP_OPEN_EVENT,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { resumeActivationChecklist } from "@/lib/captain/bridge/bridge-activation-client-shared";
import { isCaptainBankQuickImportPath } from "@/lib/captain/budget/budget-bank-import-shared";
import {
  paletteRecentsCache,
  subscribePaletteRecents,
  writePaletteRecents,
} from "@/lib/captain/core/command-palette-recents";
import {
  isLauncherEligibleRecentId,
  pushPaletteRecent,
  resolvePaletteVisibleActions,
  shouldAcceptPaletteEnter,
  splitPaletteLabelHighlight,
  suggestedPaletteActionIds,
} from "@/lib/captain/core/command-palette-shared";
import {
  FAMILY_WEALTH_ACCOUNTS_HREF,
  resolveHasPortfolioAccount,
  resolveInvestCaptureHref,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import { openCaptainPwaInstall } from "@/lib/captain/core/pwa-install-shared";
import { CAPTAIN_SEARCH_INPUT_PROPS } from "@/lib/captain/core/toolbar-ui-shared";
import { CaptainImportIcon } from "@/lib/captain/core/transfer-icons-shared";
import { scanFleetMomentum } from "@/lib/captain/fleet/fleet-actions";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import { useFleetRefresh } from "@/lib/captain/fleet/use-fleet-refresh";
import {
  openBankStatementImport,
  openQuickImportFilePicker,
} from "@/lib/captain/import/quick-import-shared";
import {
  REFRESH_BOOK_PALETTE_ACTION_ID,
  REFRESH_PRICES_PALETTE_ACTION_ID,
} from "@/lib/captain/refresh/refresh-captain-book-shared";
import { useCaptainBookRefresh } from "@/lib/captain/refresh/use-captain-book-refresh";
import { REPORTS_NAV_ITEMS } from "@/lib/captain/reports/reports-nav-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";
import { useRadarPreviewAccess } from "@/providers/captain-radar-access";
import { useReportsAccess } from "@/providers/captain-reports-access";

type PaletteAction = {
  id: string;
  label: string;
  group: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  run?: () => void | Promise<void>;
  keywords?: string;
};

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenAi?: () => void;
  hasFleetData?: boolean;
  /**
   * Übersicht desktop: the command field is portaled into this bar slot.
   * Results hang under the field. Absent → the top sheet (other routes, phone).
   */
  searchHost?: HTMLElement | null;
};

export function CommandPalette({
  open,
  onOpenChange,
  onOpenAi,
  hasFleetData = true,
  searchHost = null,
}: CommandPaletteProps) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("commandPalette");
  const tNavItems = useTranslations("nav.items");
  const { toastCaptainError } = useCaptainErrorToast();
  const shell = useShellCopy();
  const standalone = useCaptainStandaloneDisplay();
  const fleetCopy = useFleetCopy();
  const budgetCopy = useBudgetCopy();
  const familyWealthCopy = useFamilyWealthCopy();
  const { captainNavGroups, captainProfileMenuNavItems } = useCaptainNav();
  const reportsAllowed = useReportsAccess();
  const showRadar = useRadarPreviewAccess();
  const { sections: helpSections } = useHelpFaq({ enabled: open });
  const { focus } = useCaptainFocus();
  const householdFocus = focus === "household";
  const { refreshFleet } = useFleetRefresh({ hasFleetData });
  const { refreshBook, offerRefreshBook, hydrateDueSnapshot } =
    useCaptainBookRefresh({
      hasFleetData,
      upToDateMessage: t("refreshBookUpToDate"),
      busyMessage: t("refreshBookBusy"),
    });
  const bankQuickImport = isCaptainBankQuickImportPath(pathname);
  const householdNavLabel =
    captainNavGroups.find((group) => group.id === "household")?.label ??
    t("groupNavigate");
  const isMobile = useIsMobile();
  /** Avoid top→bottom side flash before client matchMedia is applied. */
  const positionReady = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const sheetOpen = open && positionReady;
  const mobileSheetLayout = useMobilePaletteSheetLayout(sheetOpen && isMobile);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  /**
   * Mobile touch: do not paint a stuck “selected” row until arrows move.
   * Desktop always shows keyboard/mouse active row.
   */
  const [keyboardHighlight, setKeyboardHighlight] = useState(false);
  const docked = searchHost != null;
  const inputRef = useRef<HTMLInputElement>(null);
  /**
   * The header field stays on screen, so a dismissed query must leave with
   * the panel. The sheet clears on the next open instead.
   */
  const [seenOpen, setSeenOpen] = useState(open);
  if (seenOpen !== open) {
    setSeenOpen(open);
    if (docked && !open) {
      setQuery("");
      setActiveIndex(0);
      setKeyboardHighlight(false);
    }
  }
  const [paletteAccounts, setPaletteAccounts] = useState<FleetAccount[]>([]);
  const recentIds = useSyncExternalStore(
    subscribePaletteRecents,
    paletteRecentsCache.getClientSnapshot,
    paletteRecentsCache.getServerSnapshot,
  );
  /** Only keyboard focus moves should scroll options into view (not typing). */
  const scrollActiveIntoViewRef = useRef(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    hydrateDueSnapshot();
    void loadFleetAccountsForPicker().then((accounts) => {
      if (!cancelled) setPaletteAccounts(accounts);
    });

    return () => {
      cancelled = true;
    };
  }, [hydrateDueSnapshot, open]);

  /** Sidebar is one Berichte row. Search still opens each report page. */
  const reportPageActions = useMemo<PaletteAction[]>(() => {
    if (!reportsAllowed || householdFocus) return [];
    const reportsLabel = tNavItems("reports");
    return REPORTS_NAV_ITEMS.map((item) => {
      const label = tNavItems(item.captainLabelKey);
      return {
        id: `nav-${item.href}`,
        label,
        group: reportsLabel,
        href: item.href,
        icon: item.icon,
        keywords: `${label} ${reportsLabel} ${item.href}`,
      };
    });
  }, [householdFocus, reportsAllowed, tNavItems]);

  const actions = useMemo<PaletteAction[]>(() => {
    const hasPortfolioAccount = resolveHasPortfolioAccount(paletteAccounts);
    const investHref = resolveInvestCaptureHref({ hasPortfolioAccount });

    const nav: PaletteAction[] = captainNavGroups.flatMap((group) =>
      group.items.map((item) => ({
        id: `nav-${item.href}`,
        label: item.label,
        group: group.label ?? t("groupNavigate"),
        href: item.href,
        icon: item.icon,
        keywords: `${item.label} ${item.href}`,
      })),
    );
    nav.push(...reportPageActions);

    const settingsNav: PaletteAction[] = captainProfileMenuNavItems.map(
      (item) => ({
        id: `settings-${item.id}`,
        label: item.label,
        group: t("groupSettings"),
        href: item.href,
        icon: item.icon,
        keywords: `${item.label} ${item.href} settings profile configuration`,
      }),
    );

    const cmds: PaletteAction[] = [];

    if (bankQuickImport || !householdFocus) {
      cmds.push({
        id: "quick-import",
        label: bankQuickImport
          ? budgetCopy.spendPage.importBankCsv
          : t("quickImport"),
        group: bankQuickImport ? householdNavLabel : t("groupLogbook"),
        icon: CaptainImportIcon,
        keywords: bankQuickImport
          ? "bank import camt actuals statement revolut n26 import spend csv"
          : "import broker export volksbank etoro upload paste csv",
        run: async () => {
          if (bankQuickImport) {
            openBankStatementImport();
            return;
          }
          openQuickImportFilePicker();
        },
      });
    }

    if (!householdFocus) {
      cmds.push(
        {
          id: "add-transaction",
          label: hasPortfolioAccount
            ? t("addTransaction")
            : t("addPortfolioAccount"),
          group: t("groupLogbook"),
          href: investHref,
          icon: Plus,
          keywords: hasPortfolioAccount
            ? "logbook trade buy sell transaction add create"
            : "accounts portfolio broker depot setup trade",
        },
        {
          id: "open-logbook",
          label: t("openLogbook"),
          group: t("groupLogbook"),
          href: "/log",
          icon: NotebookText,
          keywords: "logbook transactions history trades",
        },
      );
    }

    cmds.push({
      id: "resume-activation",
      label: familyWealthCopy.activationResumeCta,
      group: t("groupActions"),
      icon: ListChecks,
      keywords:
        "setup onboarding activation checklist einrichtung ansehen view setup",
      run: async () => {
        resumeActivationChecklist();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event(BRIDGE_SETUP_OPEN_EVENT));
        }
        router.push(BRIDGE_SETUP_HREF);
      },
    });

    if (onOpenAi) {
      cmds.push({
        id: "open-ai",
        label: t("openAi"),
        group: t("groupActions"),
        icon: CaptainGrokIcon,
        keywords: "ai grok chat assistant ask westara fragen",
        run: async () => {
          onOpenAi();
        },
      });
    }

    if (!standalone) {
      cmds.push({
        id: "install-app",
        label: shell.pwa.profile.title,
        group: t("groupSettings"),
        icon: MonitorSmartphone,
        keywords: [
          shell.pwa.profile.title,
          shell.pwa.installTitle,
          "pwa install home screen dock app standalone",
        ].join(" "),
        run: () => {
          openCaptainPwaInstall();
        },
      });
    }

    if (offerRefreshBook) {
      cmds.push({
        id: REFRESH_BOOK_PALETTE_ACTION_ID,
        label: t("refreshBook"),
        group: t("groupActions"),
        icon: RefreshCw,
        keywords:
          "aktualisieren refresh book holen konten kurse sync accounts bank prices quotes etoro ibkr depot broker wechselkurs exchange",
        run: async () => {
          await refreshBook();
        },
      });
    }

    if (!householdFocus) {
      cmds.push({
        id: REFRESH_PRICES_PALETTE_ACTION_ID,
        label: t("refreshPrices"),
        group: t("groupActions"),
        icon: RefreshCw,
        keywords: "refresh prices fleet quotes kurse",
        run: async () => {
          await refreshFleet();
        },
      });
      // Radar is coming soon — scan action only for ops staff.
      if (showRadar) {
        cmds.push({
          id: "scan-fleet",
          label: t("scanFleet"),
          group: t("groupActions"),
          icon: Radar,
          keywords: "radar scan momentum compute",
          run: async () => {
            if (!hasFleetData) {
              toast.error(fleetCopy.scanNoFleetTitle, {
                description: fleetCopy.scanNoFleetDescription,
              });
              return;
            }
            const message = await scanFleetMomentum(router);
            toast.success(message);
          },
        });
      }
    }

    if (
      !hasPortfolioAccount &&
      !householdFocus &&
      paletteAccounts.length === 0
    ) {
      cmds.push({
        id: "open-accounts-setup",
        label: t("addPortfolioAccount"),
        group: t("groupAccounts"),
        href: FAMILY_WEALTH_ACCOUNTS_HREF,
        icon: Plus,
        keywords: "accounts portfolio broker depot setup",
      });
    }

    const accountActions: PaletteAction[] = [];
    for (const account of paletteAccounts) {
      if (
        householdFocus &&
        account.accountType !== "bank_cash" &&
        account.accountType !== "credit_card"
      ) {
        continue;
      }
      const hubAccount = {
        id: account.id,
        accountType: account.accountType,
        connectionStatus: account.connectionStatus,
        hasBankLink: account.hasBankLink,
        hasEtoroConnect: account.hasEtoroConnect,
        hasWealthapiConnect: account.hasWealthapiConnect,
        hasIbkrConnect: account.hasIbkrConnect,
        hasBtcWatchConnection: account.hasBtcWatchConnection,
      };
      const ledgerHref = accountHubLedgerViewHref(hubAccount);
      accountActions.push({
        id: `palette-logbook-${account.id}`,
        label: formatMessage(t.raw("logbookAccount"), {
          name: account.name,
        }),
        group: t("groupAccounts"),
        href: ledgerHref,
        icon: NotebookText,
        keywords: householdFocus
          ? `logbook cash actuals ${account.name} account`
          : `logbook transactions history ${account.name} account`,
      });
      if (!householdFocus) {
        accountActions.push({
          id: `palette-fleet-${account.id}`,
          label: formatMessage(t.raw("fleetAccount"), {
            name: account.name,
          }),
          group: t("groupAccounts"),
          href: `/fleet?accountId=${account.id}`,
          icon: CandlestickChart,
          keywords: `fleet holdings positions ${account.name} account`,
        });
      }
      const booking = accountManualBookingAction(hubAccount);
      if (booking) {
        accountActions.push({
          id: `palette-add-tx-${account.id}`,
          label: formatMessage(t.raw("addTransactionAccount"), {
            name: account.name,
          }),
          group: t("groupAccounts"),
          href: booking.href,
          icon: Plus,
          keywords: householdFocus
            ? `add cash booking actuals buchung ${account.name} account`
            : `add transaction trade log booking buchung ${account.name} account`,
        });
      }
    }

    const helpLearn: PaletteAction = {
      id: "settings-help",
      label: tNavItems("helpFaq"),
      group: t("groupHelp"),
      href: WESTARA_HELP_LEARN_HREF,
      icon: CircleHelp,
      keywords: "help learn hilfe lernen faq guide",
    };

    const helpGuides: PaletteAction[] = helpSections.flatMap((section) =>
      section.items.map((item) => ({
        id: `help-${item.id}`,
        label: item.question,
        group: t("groupHelp"),
        href: `/help?item=${encodeURIComponent(item.id)}`,
        icon: CircleHelp,
        keywords: [
          item.question,
          item.keywords ?? "",
          section.title,
          item.id,
          "help learn guide faq",
        ].join(" "),
      })),
    );

    return [
      ...nav,
      ...settingsNav,
      helpLearn,
      ...cmds,
      ...accountActions,
      ...helpGuides,
    ];
  }, [
    captainNavGroups,
    bankQuickImport,
    budgetCopy.spendPage.importBankCsv,
    captainProfileMenuNavItems,
    tNavItems,
    familyWealthCopy.activationResumeCta,
    hasFleetData,
    helpSections,
    householdFocus,
    householdNavLabel,
    offerRefreshBook,
    reportPageActions,
    router,
    onOpenAi,
    fleetCopy,
    paletteAccounts,
    refreshBook,
    refreshFleet,
    shell.pwa.installTitle,
    shell.pwa.profile.title,
    showRadar,
    standalone,
    t,
  ]);

  const suggestedIds = useMemo(
    () =>
      suggestedPaletteActionIds(pathname, {
        householdFocus,
        showRadarPreview: showRadar,
      }),
    [pathname, householdFocus, showRadar],
  );

  const paletteSearch = useCaptainSearchQuery(query, { onDraft: setQuery });
  const filtered = useMemo(
    () =>
      resolvePaletteVisibleActions(actions, paletteSearch.deferredQuery, {
        recentIds,
        suggestedIds,
        recentsGroup: t("groupRecents"),
        suggestedGroup: t("groupSuggested"),
      }),
    [actions, paletteSearch.deferredQuery, recentIds, suggestedIds, t],
  );

  // Clamp during render — avoids setState-in-effect when filter shrinks.
  const safeActiveIndex =
    filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (next) {
        setQuery("");
        setActiveIndex(0);
        setKeyboardHighlight(false);
      }
      onOpenChange(next);
    },
    [onOpenChange],
  );

  const runAction = useCallback(
    async (action: PaletteAction) => {
      onOpenChange(false);
      setQuery("");
      try {
        // Drop account-scoped ids so storage stays launcher-clean.
        const nextRecents = pushPaletteRecent(recentIds, action.id).filter(
          isLauncherEligibleRecentId,
        );
        writePaletteRecents(nextRecents);

        if (action.run) {
          await action.run();
        } else if (action.href) {
          router.push(action.href);
        }
      } catch (err) {
        toastCaptainError(t("actionFailed"), err);
      }
    },
    [onOpenChange, recentIds, router, t, toastCaptainError],
  );

  useEffect(() => {
    if (!sheetOpen || filtered.length === 0) return;
    if (!scrollActiveIntoViewRef.current) return;
    scrollActiveIntoViewRef.current = false;
    const active = filtered[safeActiveIndex];
    if (!active) return;
    const el = document.getElementById(`palette-option-${active.id}`);
    el?.scrollIntoView({ block: "nearest" });
  }, [sheetOpen, safeActiveIndex, filtered]);

  // Effect Event: latest filtered list / active row / runAction without
  // tearing down the window keydown listener on every query keystroke.
  const onPaletteKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (filtered.length === 0) return;
    // Avoid stealing IME confirmation (CJK composition).
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      scrollActiveIntoViewRef.current = true;
      setKeyboardHighlight(true);
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      scrollActiveIntoViewRef.current = true;
      setKeyboardHighlight(true);
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && filtered[safeActiveIndex]) {
      if (
        !shouldAcceptPaletteEnter({
          isMobile,
          keyboardHighlight,
          resultCount: filtered.length,
        })
      ) {
        return;
      }
      e.preventDefault();
      void runAction(filtered[safeActiveIndex]);
    }
  });

  useEffect(() => {
    if (!sheetOpen) return;

    function onKeyDown(e: KeyboardEvent) {
      onPaletteKeyDown(e);
    }

    // Capture phase. Base UI Dialog stops ArrowUp/Down/Left/Right, Home,
    // and End while bubbling, so a window bubble listener never sees ↑↓.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [sheetOpen]);

  useEffect(() => {
    if (!docked || !sheetOpen) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      onOpenChange(false);
    }
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [docked, onOpenChange, sheetOpen]);

  useEffect(() => {
    if (!docked) return;
    const input = inputRef.current;
    if (open) {
      if (input && document.activeElement !== input) input.focus();
      return;
    }
    if (input && document.activeElement === input) input.blur();
  }, [docked, open]);

  const closeDocked = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const activeOptionId =
    filtered[safeActiveIndex] != null
      ? `palette-option-${filtered[safeActiveIndex].id}`
      : undefined;

  /**
   * Mobile: max-height only (content can shrink). Top sheet sits under the
   * status bar; height tracks visual viewport when the keyboard is open.
   */
  const sheetStyle =
    isMobile && mobileSheetLayout.maxHeightPx != null
      ? { maxHeight: `${mobileSheetLayout.maxHeightPx}px` }
      : undefined;

  /** Gold “selected” row: always on desktop; mobile only after arrow keys. */
  const showActiveHighlight = !isMobile || keyboardHighlight;

  const barField =
    docked && searchHost ? (
      <CaptainBarSearchField
        inputRef={inputRef}
        query={query}
        open={sheetOpen}
        placeholder={t("openSearchTooltip")}
        ariaLabel={t("openSearchAria")}
        clearLabel={t("clearSearchAria")}
        shortcutApple={t("shortcutHint")}
        shortcutOther={t("shortcutHintCtrl")}
        listboxId="captain-command-palette-listbox"
        activeOptionId={showActiveHighlight ? activeOptionId : undefined}
        onQueryChange={(value) => {
          setQuery(value);
          setActiveIndex(0);
          setKeyboardHighlight(false);
          if (!open) onOpenChange(true);
        }}
        onClear={() => {
          setQuery("");
          setActiveIndex(0);
          setKeyboardHighlight(false);
          inputRef.current?.focus();
        }}
        onFocus={() => {
          if (!open) onOpenChange(true);
        }}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (!(next instanceof Node)) return;
          if (searchHost?.contains(next)) return;
          const panel = document.getElementById("captain-bar-search-panel");
          if (panel?.contains(next)) return;
          if (!open) return;
          onOpenChange(false);
        }}
        onCompositionStart={paletteSearch.compositionProps.onCompositionStart}
        onCompositionEnd={paletteSearch.compositionProps.onCompositionEnd}
      />
    ) : null;

  const paletteResults = (
    <>
      <div
        id="captain-command-palette-listbox"
        role="listbox"
        aria-label={t("title")}
        aria-busy={paletteSearch.hintPending || undefined}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain py-1",
          !isMobile && "max-h-[min(50vh,22rem)]",
        )}
      >
        {filtered.length === 0 ? (
          <div className="px-4 py-6 text-center sm:py-8">
            {query.trim() ? (
              <Illustration name="search-no-results" className="mb-3" />
            ) : null}
            <p className="text-sm text-muted-foreground">
              {query.trim() ? t("noResults") : t("emptyLauncherHint")}
            </p>
          </div>
        ) : (
          <>
            {filtered.map((action, index) => {
              const Icon = action.icon;
              const showGroup =
                index === 0 || filtered[index - 1]?.group !== action.group;
              const optionId = `palette-option-${action.id}`;
              const q = query.trim();
              const isActive = showActiveHighlight && index === safeActiveIndex;
              return (
                <div key={action.id} role="presentation">
                  {showGroup ? (
                    <p
                      className={cn(
                        "px-4 pb-0.5 captain-type-meta font-medium text-muted-foreground/85 first:pt-1",
                        index === 0 ? "pt-1" : "pt-2.5",
                      )}
                      aria-hidden
                    >
                      {action.group}
                    </p>
                  ) : null}
                  <button
                    id={optionId}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    tabIndex={docked ? -1 : undefined}
                    onMouseDown={(event) => {
                      if (docked) event.preventDefault();
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 px-4 text-left transition-colors duration-150 ease-[var(--ease-captain-calm)]",
                      isMobile
                        ? "min-h-11 py-2.5 text-[15px]"
                        : "min-h-0 py-2.5 text-sm",
                      isActive
                        ? "bg-[var(--captain-gold)]/10 text-foreground"
                        : "hover:bg-muted/45 active:bg-muted/55",
                    )}
                    onMouseEnter={() => {
                      if (!isMobile) {
                        setKeyboardHighlight(true);
                        setActiveIndex(index);
                      }
                    }}
                    onClick={() => void runAction(action)}
                  >
                    <Icon
                      className={cn(
                        "size-4 shrink-0",
                        isActive
                          ? "text-[var(--captain-gold-dim)]"
                          : "text-muted-foreground",
                      )}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {q
                        ? splitPaletteLabelHighlight(action.label, q).map(
                            (part) =>
                              part.match ? (
                                <mark
                                  key={`${optionId}-${part.key}`}
                                  className="rounded-sm bg-[var(--captain-gold)]/18 px-0.5 text-inherit"
                                >
                                  {part.text}
                                </mark>
                              ) : (
                                <span key={`${optionId}-${part.key}`}>
                                  {part.text}
                                </span>
                              ),
                          )
                        : action.label}
                    </span>
                    {/* Desktop only — mobile keeps full label width. */}
                    {q && action.group && !isMobile ? (
                      <span className="max-w-[7.5rem] shrink-0 truncate text-xs text-muted-foreground/75">
                        {action.group}
                      </span>
                    ) : null}
                  </button>
                </div>
              );
            })}
            {!query.trim() ? (
              <p className="captain-type-meta px-4 pt-2.5 pb-2 text-center text-muted-foreground/80">
                {t("emptyLauncherHint")}
              </p>
            ) : null}
          </>
        )}
      </div>

      <p className="hidden shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/60 px-4 py-2 captain-type-meta text-muted-foreground md:flex">
        <span className="inline-flex items-center gap-1">
          <kbd className="rounded border border-border/80 bg-background/50 px-1 font-mono">
            ↑↓
          </kbd>
          {t("footerNavigate")}
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="rounded border border-border/80 bg-background/50 px-1 font-mono">
            ↵
          </kbd>
          {t("footerSelect")}
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="rounded border border-border/80 bg-background/50 px-1 font-mono">
            esc
          </kbd>
          {t("footerClose")}
        </span>
      </p>
    </>
  );

  if (docked && searchHost && barField) {
    return (
      <>
        {createPortal(barField, searchHost)}
        {sheetOpen ? (
          <CaptainBarSearchPanel host={searchHost} onClose={closeDocked}>
            {paletteResults}
          </CaptainBarSearchPanel>
        ) : null}
      </>
    );
  }

  return (
    <Sheet open={sheetOpen} onOpenChange={handleOpenChange}>
      <SheetContent
        side="top"
        dismiss="drag"
        motion={isMobile ? "slide" : "fade"}
        style={sheetStyle}
        className={cn(
          "captain-command-palette flex flex-col overflow-hidden border border-border/80 bg-card p-0 shadow-2xl",
          isMobile
            ? // max-h CSS is first-paint fallback; inline style from measure wins when ready
              "inset-x-0 top-0 bottom-auto mt-0 h-auto max-h-[min(60dvh,28rem)] w-full max-w-none gap-0 rounded-b-[1.25rem] border-x-0 border-t-0"
            : "mx-auto mt-[max(2.5rem,10vh)] max-h-[min(70vh,32rem)] w-full max-w-lg gap-0 rounded-xl",
        )}
        showCloseButton={false}
      >
        <SheetHeader
          className={cn(
            "shrink-0 space-y-0 border-b border-border/60 px-3 pb-2.5 pt-2",
            !isMobile && "sm:px-4 sm:pt-3 sm:pb-3",
          )}
        >
          {/*
            Drive mobile chrome with isMobile (width < 768), not Tailwind sm:
            (640px) — avoids broken Close layout on 640–767 viewports.
          */}
          {isMobile ? (
            <div className="mb-2 flex items-center justify-between gap-2">
              <SheetTitle className="font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight text-foreground">
                {t("title")}
              </SheetTitle>
              <button
                type="button"
                className="captain-focus-ring captain-touch captain-type-meta inline-flex h-9 min-h-9 shrink-0 items-center rounded-md px-2.5 text-muted-foreground transition-colors duration-captain-whisper ease-captain-calm hover:bg-muted/40 hover:text-foreground"
                onClick={() => handleOpenChange(false)}
                data-testid="captain-command-palette-close"
              >
                {t("footerClose")}
              </button>
            </div>
          ) : (
            <SheetTitle className="sr-only">{t("title")}</SheetTitle>
          )}
          <SheetDescription className="sr-only">
            {t("description")}
          </SheetDescription>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[var(--captain-gold-dim)]"
              aria-hidden
            />
            <Input
              autoFocus
              type="search"
              role="combobox"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
                setKeyboardHighlight(false);
              }}
              placeholder={t("placeholder")}
              className={cn(
                "captain-input border-border/70 pl-11",
                query.trim() ? "pr-11" : "pr-3",
                isMobile ? "h-12 text-base" : "h-11 text-[15px]",
              )}
              {...CAPTAIN_SEARCH_INPUT_PROPS}
              {...paletteSearch.compositionProps}
              aria-label={t("openSearchAria")}
              aria-expanded={open}
              aria-controls="captain-command-palette-listbox"
              aria-activedescendant={
                showActiveHighlight ? activeOptionId : undefined
              }
              aria-autocomplete="list"
            />
            {query.trim() ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  setKeyboardHighlight(false);
                }}
                className="captain-touch captain-focus-ring absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                aria-label={t("clearSearchAria")}
              >
                <X className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>
        </SheetHeader>
        {paletteResults}
      </SheetContent>
    </Sheet>
  );
}
