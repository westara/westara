"use client";

/**
 * Sticky top bar.
 * Mobile: hamburger on tab roots · Back on overflow/nested · centered mark ·
 * quiet actions right. Desktop (md+): left-clustered KPI badges · icon actions.
 * No page titles here — those belong in CaptainPageShell / main.
 */

import {
  ChevronLeft,
  Menu,
  MoreHorizontal,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useSyncExternalStore,
} from "react";
import { BarTreasuryMiniDonut } from "@/components/captain/bar-treasury-mini-donut";
import { BridgePhoneOverflowBookRows } from "@/components/captain/bridge/bridge-household-snapshot-export-button";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import {
  OverviewInsightsBell,
  OverviewInsightsMenuRow,
  OverviewInsightsPhoneInboxHost,
  usePhoneHinweisBadgeCount,
} from "@/components/captain/bridge/overview-insights-bell";
import { CaptainBarGettingStarted } from "@/components/captain/captain-bar-getting-started";
import { CaptainMark } from "@/components/captain/captain-mark";
import { usePhoneOverflowBookActions } from "@/components/captain/captain-phone-overflow-book";
import { CaptainSidebarUserMenu } from "@/components/captain/sidebar-user-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  type FormattedAmountSurface,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeHomeHref } from "@/hooks/use-bridge-home-href";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useCanHover } from "@/hooks/use-can-hover";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useMainScrolledPast } from "@/hooks/use-main-scrolled-past";
import { useUebersichtCopy } from "@/hooks/use-uebersicht-copy";
import type { BarTreasuryPct } from "@/lib/captain/bridge/bar-allocation-copy-shared";
import {
  barTreasuryWithOneBitcoin,
  formatBarAllocationLine,
  formatBarBitcoinSplit,
} from "@/lib/captain/bridge/bar-allocation-copy-shared";
import { resolveBridgeChromeCopy } from "@/lib/captain/core/bridge-focus-copy-shared";
import {
  isCaptainBridgeRoute,
  resolveCaptainBarKpiMode,
} from "@/lib/captain/core/captain-focus-shared";
import { captainHapticTap } from "@/lib/captain/core/haptic-shared";
import {
  detectPlatformShortcutFlavor,
  platformSearchShortcutLabel,
} from "@/lib/captain/core/platform-shortcut-shared";
import { useFleetRefresh } from "@/lib/captain/fleet/use-fleet-refresh";
import {
  type CaptainBarOverflowItemId,
  captainBarOverflowItems,
} from "@/lib/captain/nav/captain-bar-overflow-shared";
import {
  captainMobileLocationKey,
  rememberCaptainMobileLocation,
  resolveCaptainMobileBackAction,
} from "@/lib/captain/nav/captain-mobile-back-shared";
import { isCaptainMobileStackBackRoute } from "@/lib/captain/nav/captain-nav";
import {
  barRefreshActionTitle,
  barRefreshBookScopeHint,
  barRefreshClickComposes,
} from "@/lib/captain/refresh/refresh-captain-book-shared";
import {
  useBookRefreshChrome,
  useCaptainBookRefresh,
} from "@/lib/captain/refresh/use-captain-book-refresh";
import type { HouseholdChromeSnapshot } from "@/lib/household/household-chrome-shared";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

export type CaptainsBarProps = {
  aumLabel: string;
  aumLabelCompact?: string;
  dayChangeLabel?: string;
  dayChangePctLabel?: string;
  /** Positive = gold, negative = crimson, undefined = muted */
  dayChangeDirection?: "up" | "down" | "flat";
  btcDominanceLabel?: string;
  /** Treasury slice percentages — localized allocation line is built client-side. */
  treasuryStats?: BarTreasuryPct | null;
  lastUpdated?: string;
  lastUpdatedTitle?: string;
  /**
   * Relative mark age (e.g. "3m ago"). Kept on the bar-stats API for callers;
   * chrome shows age via tooltip (`lastUpdatedTitle`) + brief flash after refresh.
   */
  priceRelativeLabel?: string | null;
  needsFeedCount?: number;
  userEmail?: string | null;
  userDisplayName?: string | null;
  userId?: string | null;
  householdChrome?: HouseholdChromeSnapshot | null;

  onAiOpen?: () => void;
  /** Open global search / command palette (⌘K). */
  onSearchOpen?: () => void;
  /**
   * Übersicht desktop. The command field portals into this slot, and the
   * sidebar loop is hidden. Phone and other routes leave it unset.
   */
  barSearchHostRef?: Ref<HTMLDivElement>;
  hasFleetData?: boolean;
  /** Mobile: open left nav drawer (md+ uses desktop sidebar). */
  onMobileMenuOpen?: () => void;
  mobileMenuOpen?: boolean;
  /** Enables Getting started progress fetch when signed in. */
  hasUserSession?: boolean;
  /**
   * IBKR Flex new connects effectively on (server-resolved Ops / env policy).
   * Off → the ↻ hint does not name IBKR.
   */
  ibkrConnectOffered?: boolean;
};

type CaptainBarKpiBadgeProps = {
  label: string;
  value: string;
  /** Shorter value shown below `sm` when set (e.g. Today % only on phone). */
  compactValue?: string;
  /** Replaces visible label text (e.g. treasury mini donut). */
  labelIcon?: ReactNode;
  tone?: "gold" | "up" | "down" | "flat" | "muted";
  className?: string;
  title?: string;
  ariaLabel?: string;
  /** Übersicht eye. Other routes keep their figures. */
  masked?: boolean;
};

function CaptainBarKpiValue({
  text,
  surface,
  className,
  masked = false,
}: {
  text: string;
  surface: FormattedAmountSurface;
  className?: string;
  masked?: boolean;
}) {
  return (
    <span
      className={cn("captain-bar-kpi-badge__value", className)}
      translate="no"
    >
      <span className="captain-bar-kpi-badge__value-inner">
        {masked ? (
          <BridgePrivacyDots text={text} />
        ) : (
          /* Header KPIs keep 0,0% / 0,00€ — quiet en-dash is table-row chrome. */
          <FormattedNumericText text={text} surface={surface} zero="figure" />
        )}
      </span>
    </span>
  );
}

function CaptainBarKpiBadge({
  label,
  value,
  compactValue,
  labelIcon,
  tone = "muted",
  className,
  title,
  ariaLabel,
  masked = false,
}: CaptainBarKpiBadgeProps) {
  const canHover = useCanHover();
  const valueToneClass =
    tone === "gold"
      ? "captain-bar-kpi-badge__value--gold"
      : tone === "up"
        ? "captain-bar-kpi-badge__value--up"
        : tone === "down"
          ? "captain-bar-kpi-badge__value--down"
          : tone === "flat"
            ? "captain-bar-kpi-badge__value--flat"
            : "captain-bar-kpi-badge__value--muted";
  const amountSurface = tone === "gold" ? "hero" : "default";

  return (
    <span
      className={cn("captain-bar-kpi-badge", className)}
      title={masked || !canHover ? undefined : title}
    >
      {ariaLabel ? <span className="sr-only">{ariaLabel}</span> : null}
      <span
        className={cn(
          "captain-bar-kpi-badge__label",
          labelIcon && "captain-bar-kpi-badge__label--icon",
        )}
      >
        {labelIcon ?? label}
        {labelIcon && !ariaLabel ? (
          <span className="sr-only">{label}</span>
        ) : null}
      </span>
      {compactValue ? (
        <>
          <CaptainBarKpiValue
            text={compactValue}
            surface={amountSurface}
            masked={masked}
            className={cn(
              "sm:hidden",
              masked ? "text-muted-foreground" : valueToneClass,
            )}
          />
          <CaptainBarKpiValue
            text={value}
            surface={amountSurface}
            masked={masked}
            className={cn(
              "hidden sm:inline",
              masked ? "text-muted-foreground" : valueToneClass,
            )}
          />
        </>
      ) : (
        <CaptainBarKpiValue
          text={value}
          surface={amountSurface}
          masked={masked}
          className={masked ? "text-muted-foreground" : valueToneClass}
        />
      )}
    </span>
  );
}

export function CaptainsBar({
  aumLabel,
  aumLabelCompact,
  dayChangeLabel = "—",
  dayChangePctLabel = "—",
  dayChangeDirection = "flat",
  btcDominanceLabel = "—",
  treasuryStats = null,
  lastUpdated: _lastUpdated,
  lastUpdatedTitle,
  priceRelativeLabel: _priceRelativeLabel = null,
  needsFeedCount = 0,
  userEmail,
  userDisplayName,
  userId,
  householdChrome = null,
  onAiOpen,
  onSearchOpen,
  barSearchHostRef,
  hasFleetData = true,
  onMobileMenuOpen,
  mobileMenuOpen = false,
  hasUserSession = false,
  ibkrConnectOffered = false,
}: CaptainsBarProps) {
  const familyCopy = useFamilyWealthCopy();
  const bridgeCopy = useBridgeCopy();
  const formatLocale = useFormatLocale();
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams().toString();
  /** The seam under the bar shows only once the page scrolls beneath it. */
  const scrolledUnder = useMainScrolledPast(0);
  const showMobileBack = isCaptainMobileStackBackRoute(pathname, search);
  /** Logo and Back's fallback: the dashboard `/bridge` would open. */
  const bridgeHomeHref = useBridgeHomeHref();
  const { focus } = useCaptainFocus();
  const barEmptyHint = resolveBridgeChromeCopy(familyCopy, focus).barEmptyHint;
  const tPalette = useTranslations("commandPalette");
  const tNavAria = useTranslations("nav.aria");
  const tMeta = useTranslations("metadata");
  const brandLinkAria = formatMessage(tMeta.raw("brandLinkAria"), {
    appTitle: tMeta("appTitle"),
    defaultTitle: tMeta("captainDefaultTitle"),
  });
  const composeBarClick = barRefreshClickComposes(pathname);
  const {
    refreshFleet,
    refreshing: priceRefreshing,
    outcome: priceOutcome,
  } = useFleetRefresh({
    hasFleetData,
  });
  const { refreshing: bookRefreshing, outcome: bookOutcome } =
    useBookRefreshChrome();
  const { refreshBook } = useCaptainBookRefresh({
    hasFleetData,
    upToDateMessage: tPalette("refreshBookUpToDate"),
    busyMessage: tPalette("refreshBookBusy"),
    quietWhenNothingToDo: true,
  });
  const refreshing = composeBarClick ? bookRefreshing : priceRefreshing;
  const refreshOutcome = composeBarClick ? bookOutcome : priceOutcome;
  const refreshPricesTitle = tPalette("refreshPrices");
  const refreshBookTitle = tPalette("refreshBook");
  const emptyFleetBar = !hasFleetData;
  const barLocation = search ? `${pathname}?${search}` : pathname;
  const barKpiMode = resolveCaptainBarKpiMode(barLocation, focus);
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const maskBarAmounts = amountsHidden && isCaptainBridgeRoute(pathname);
  const netWorthOnly = barKpiMode === "netWorth";
  const hidePortfolioKpis = barKpiMode === "hidden";
  /** No KPI strip when empty fleet, or Übersicht owns the full pulse. */
  const showPortfolioKpis =
    !emptyFleetBar && (barKpiMode === "full" || netWorthOnly);
  const mobileMenuLabel = mobileMenuOpen
    ? tNavAria("closeMenu")
    : tNavAria("openMenu");
  const mobileBackLabel = tNavAria("goBack");
  const handleRefresh = useCallback(() => {
    if (composeBarClick) {
      void refreshBook();
      return;
    }
    void refreshFleet();
  }, [composeBarClick, refreshBook, refreshFleet]);

  useEffect(() => {
    rememberCaptainMobileLocation(captainMobileLocationKey(pathname, search));
  }, [pathname, search]);

  const handleMobileMenu = useCallback(() => {
    captainHapticTap();
    onMobileMenuOpen?.();
  }, [onMobileMenuOpen]);

  const handleMobileBack = useCallback(() => {
    captainHapticTap();
    if (resolveCaptainMobileBackAction() === "back") {
      router.back();
      return;
    }
    router.push(bridgeHomeHref);
  }, [router, bridgeHomeHref]);

  const dayChangeTone =
    dayChangeDirection === "up"
      ? "up"
      : dayChangeDirection === "down"
        ? "down"
        : "flat";

  const hasTreasuryAllocation = treasuryStats != null;
  const allocationSrLabel = bridgeCopy.charts.allocationSrOnly;
  const allocationLabel = hasTreasuryAllocation
    ? allocationSrLabel
    : bridgeCopy.bar.kpiBtc;
  const cashSegmentLabel = bridgeCopy.kpi.cash;
  const allocationValue = hasTreasuryAllocation
    ? formatBarAllocationLine(
        treasuryStats,
        bridgeCopy.bar.allocationLineTemplate,
        cashSegmentLabel,
        formatLocale,
      )
    : btcDominanceLabel;
  const bitcoinSplit = treasuryStats
    ? formatBarBitcoinSplit(treasuryStats, formatLocale)
    : null;
  const allocationDetail = bitcoinSplit
    ? `${allocationValue} (${bitcoinSplit})`
    : allocationValue;

  const refreshDetail =
    lastUpdatedTitle && lastUpdatedTitle.trim().length > 0
      ? lastUpdatedTitle
      : null;
  const hasNeedsFeed = needsFeedCount > 0;
  const onFleetPage = pathname === "/fleet" || pathname.startsWith("/fleet/");
  const needsFeedReview = onFleetPage
    ? bridgeCopy.bar.showUnpricedOnly
    : bridgeCopy.bar.reviewNeedsFeed;
  const refreshTitle = barRefreshActionTitle({
    compose: composeBarClick,
    refreshing,
    pricesTitle: refreshPricesTitle,
    bookTitle: refreshBookTitle,
    refreshingLabel: bridgeCopy.bar.refreshRefreshing,
  });
  const refreshScope = composeBarClick
    ? barRefreshBookScopeHint({
        ibkrConnectOffered,
        withIbkr: bridgeCopy.bar.refreshBookHolenHint,
        withoutIbkr: bridgeCopy.bar.refreshBookHolenHintNoIbkr,
      })
    : null;
  const refreshLabel = refreshing
    ? refreshTitle
    : [refreshTitle, refreshScope, refreshDetail].filter(Boolean).join(". ");
  /**
   * Status corner: brief outcome flash (ok/partial/error) wins, then persistent warn.
   * No permanent green when idle — success is ephemeral confirmation only.
   * Partial uses amber (same as needs-feed) so chrome matches toast “check feeds”.
   */
  const refreshStatusTone = refreshing
    ? null
    : refreshOutcome === "error"
      ? "error"
      : refreshOutcome === "success"
        ? "ok"
        : refreshOutcome === "partial" || hasNeedsFeed
          ? "warn"
          : null;
  /** Screen-reader only — visible chrome is the status dot, never “Markiert …”. */
  const refreshLiveAnnouncement =
    refreshOutcome === "success" ? bridgeCopy.bar.markedFlash : null;

  return (
    <header
      data-scrolled={scrolledUnder ? "" : undefined}
      className={cn(
        "captain-bar captain-bar--calm sticky top-0 z-20 shrink-0 pt-[env(safe-area-inset-top)]",
        emptyFleetBar && "captain-bar--empty",
        hidePortfolioKpis && "captain-bar--no-kpis",
        scrolledUnder && "captain-bar--scrolled",
      )}
    >
      <div className="captain-bar__inner captain-shell-header-row">
        <div className="captain-bar-mobile-lead relative z-10 flex items-center gap-0.5 md:hidden">
          {onMobileMenuOpen && showMobileBack ? (
            <button
              type="button"
              className="captain-bar-menu-btn relative z-10 shrink-0"
              onClick={handleMobileBack}
              aria-label={mobileBackLabel}
              data-testid="captain-bar-mobile-back"
            >
              <ChevronLeft className="size-6" strokeWidth={2.5} aria-hidden />
            </button>
          ) : onMobileMenuOpen ? (
            <button
              type="button"
              className="captain-bar-menu-btn relative z-10 shrink-0"
              onClick={handleMobileMenu}
              aria-label={mobileMenuLabel}
              aria-expanded={mobileMenuOpen}
              aria-haspopup="dialog"
              data-testid="captain-bar-mobile-menu"
            >
              <Menu className="size-6" strokeWidth={2.5} aria-hidden />
            </button>
          ) : (
            <span className="captain-bar-menu-spacer" aria-hidden />
          )}
          {onSearchOpen ? (
            <button
              type="button"
              className="captain-bar-action-btn captain-bar-mobile-search shrink-0"
              onClick={onSearchOpen}
              aria-label={tPalette("openSearchAria")}
              data-testid="captain-bar-mobile-search"
            >
              <Search className="size-5" strokeWidth={2} aria-hidden />
            </button>
          ) : null}
        </div>

        {/*
          Mobile mark: grid rail center (see .captain-bar__inner @ max-width 767).
          Not absolute left-50% — utilities like ml-auto on actions skewed that.
        */}
        <Link
          href={bridgeHomeHref}
          className="captain-bar__brand-mobile rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 md:hidden"
          aria-label={brandLinkAria}
          data-wst-logo
          data-testid="captain-bar-brand-mobile"
        >
          <CaptainMark
            size={48}
            framed={false}
            className="rounded-lg"
            priority
          />
        </Link>

        {/*
          Desktop lead. KPIs stay left. On Übersicht the command field is
          the next sibling, pinned to the icon cluster, so the morning
          greeting is not covered by a search form.
        */}
        <div className="captain-bar-lead hidden min-w-0 items-center gap-5 md:flex md:flex-1">
          {showPortfolioKpis ? (
            <section
              className="captain-bar-kpis min-w-0"
              aria-label={bridgeCopy.bar.ariaPortfolioSummary}
            >
              <div
                className={cn(
                  "captain-bar-kpi-row",
                  netWorthOnly && "captain-bar-kpi-row--single",
                )}
              >
                {!netWorthOnly &&
                dayChangeLabel !== "—" &&
                dayChangePctLabel !== "—" ? (
                  <CaptainBarKpiBadge
                    label={bridgeCopy.bar.kpiToday}
                    value={`${dayChangeLabel} (${dayChangePctLabel})`}
                    compactValue={dayChangePctLabel}
                    tone={dayChangeTone}
                    title={`${dayChangeLabel} (${dayChangePctLabel})`}
                    className="captain-bar-kpi-badge--priority"
                    masked={maskBarAmounts}
                  />
                ) : null}
                <CaptainBarKpiBadge
                  label={bridgeCopy.bar.kpiAum}
                  value={aumLabel}
                  compactValue={aumLabelCompact ?? aumLabel}
                  tone="gold"
                  className="captain-bar-kpi-badge--truncate min-w-0"
                  title={aumLabel}
                  masked={maskBarAmounts}
                />
                {/* Holdings draws the same split as its sleeve bar and tabs. */}
                {!netWorthOnly && !onFleetPage ? (
                  <CaptainBarKpiBadge
                    label={allocationLabel}
                    labelIcon={
                      hasTreasuryAllocation && treasuryStats ? (
                        <BarTreasuryMiniDonut
                          treasury={barTreasuryWithOneBitcoin(treasuryStats)}
                        />
                      ) : undefined
                    }
                    value={allocationValue}
                    tone="flat"
                    className="captain-bar-kpi-badge--truncate hidden min-w-0 lg:inline-flex"
                    title={allocationDetail}
                    ariaLabel={`${allocationLabel}: ${allocationDetail}`}
                    masked={maskBarAmounts}
                  />
                ) : null}
              </div>
            </section>
          ) : emptyFleetBar && !hidePortfolioKpis ? (
            <span className="sr-only">{barEmptyHint}</span>
          ) : null}
        </div>

        {barSearchHostRef ? (
          <div ref={barSearchHostRef} className="captain-bar-search" />
        ) : null}

        {/* md:ml-auto only — bare ml-auto overrides grid centering on mobile (utilities > components). */}
        <div className="captain-bar-actions captain-bar-actions--phone relative z-10 md:ml-auto">
          {/* md+ loop on routes without the docked field; phone uses the … menu. */}
          {onSearchOpen && !barSearchHostRef ? (
            <CaptainBarSearchButton onSearchOpen={onSearchOpen} />
          ) : null}

          {/* Getting started — global beacon while setup incomplete (every route). */}
          <CaptainBarGettingStarted
            enabled={hasUserSession || Boolean(userEmail)}
          />

          {hasNeedsFeed && !emptyFleetBar ? (
            <Link
              href="/fleet?needsFeed=1"
              className="captain-bar-needs-feed"
              aria-label={`${bridgeCopy.bar.needsFeedBadge(needsFeedCount)}, ${needsFeedReview}`}
              title={needsFeedReview}
            >
              {bridgeCopy.bar.needsFeedBadge(needsFeedCount)}
            </Link>
          ) : null}

          {/* No price refresh chrome until fleet has something to mark. */}
          <div
            className={cn(
              "captain-bar-refresh relative inline-flex",
              emptyFleetBar && "!hidden",
            )}
          >
            {refreshLiveAnnouncement ? (
              <span className="sr-only" role="status" aria-live="polite">
                {refreshLiveAnnouncement}
              </span>
            ) : null}
            <Tooltip>
              <TooltipTrigger
                type="button"
                className="captain-bar-action-btn relative"
                onClick={handleRefresh}
                disabled={refreshing}
                aria-label={refreshLabel}
                aria-busy={refreshing}
              >
                <span className="relative inline-flex size-4 shrink-0">
                  <RefreshCw
                    className={cn(
                      "size-4",
                      refreshing && "animate-spin motion-reduce:animate-none",
                    )}
                    aria-hidden
                  />
                  {refreshStatusTone ? (
                    <span
                      className={cn(
                        "captain-bar-refresh-status",
                        refreshStatusTone === "ok" &&
                          "captain-bar-refresh-status--ok",
                        refreshStatusTone === "warn" &&
                          "captain-bar-refresh-status--warn",
                        refreshStatusTone === "error" &&
                          "captain-bar-refresh-status--error",
                      )}
                      aria-hidden
                    />
                  ) : null}
                </span>
              </TooltipTrigger>
              <TooltipContent
                variant="panel"
                side="bottom"
                align="end"
                className="max-w-[18rem]"
              >
                <p className="font-medium leading-snug">{refreshTitle}</p>
                {refreshDetail && !refreshing ? (
                  <p className="leading-snug text-muted-foreground">
                    {refreshDetail}
                  </p>
                ) : null}
                {refreshScope && !refreshing ? (
                  <p className="leading-snug text-muted-foreground">
                    {refreshScope}
                  </p>
                ) : null}
                {hasNeedsFeed && !refreshing ? (
                  <p className="leading-snug text-amber-800 dark:text-amber-400">
                    {bridgeCopy.bar.needsFeedBadge(needsFeedCount)}
                    {" · "}
                    {needsFeedReview}
                  </p>
                ) : null}
              </TooltipContent>
            </Tooltip>
          </div>

          <OverviewInsightsPhoneInboxHost>
            <CaptainBarHeaderOverflow
              lastUpdatedLabel={
                refreshDetail && !emptyFleetBar ? refreshDetail : null
              }
              refresh={!emptyFleetBar}
              refreshLabel={refreshTitle}
              refreshing={refreshing}
              refreshStatusTone={refreshStatusTone}
              onRefresh={handleRefresh}
              search={false}
              searchLabel={tPalette("openSearchTooltip")}
              onSearchOpen={onSearchOpen}
              needsFeed={hasNeedsFeed && !emptyFleetBar}
              needsFeedLabel={bridgeCopy.bar.needsFeedBadge(needsFeedCount)}
              needsFeedReview={needsFeedReview}
              askWestara={Boolean(onAiOpen)}
              askLabel={tPalette("openAi")}
              onAiOpen={onAiOpen}
              moreLabel={tNavAria("moreHeaderActions")}
            />
          </OverviewInsightsPhoneInboxHost>

          <button
            type="button"
            className="captain-bar-action-btn captain-bar-action-btn--ai max-sm:hidden"
            onClick={() => onAiOpen?.()}
            aria-label={tPalette("openAi")}
            disabled={!onAiOpen}
          >
            <Sparkles className="size-4" aria-hidden />
          </button>

          {/* Hinweise bell (Übersicht only; renders null elsewhere). */}
          <OverviewInsightsBell />

          {userEmail ? (
            <div className="captain-bar-user">
              <CaptainSidebarUserMenu
                userEmail={userEmail}
                userDisplayName={userDisplayName}
                userId={userId}
                householdChrome={householdChrome}
                isCollapsed
                preferSheetOnMobile
                surface="bar"
              />
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

/** Search loop for md+ routes that do not dock the Übersicht field. */
function CaptainBarSearchButton({
  onSearchOpen,
}: {
  onSearchOpen: () => void;
}) {
  const tPalette = useTranslations("commandPalette");
  const shortcutFlavor = useSyncExternalStore(
    () => () => {},
    detectPlatformShortcutFlavor,
    () => "unknown" as const,
  );
  const shortcutLabel = platformSearchShortcutLabel(
    shortcutFlavor,
    tPalette("shortcutHint"),
    tPalette("shortcutHintCtrl"),
  );

  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        className="captain-bar-action-btn captain-bar-search-loop"
        onClick={onSearchOpen}
        aria-label={tPalette("openSearchAria")}
      >
        <Search className="size-4" aria-hidden />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end" hideArrow>
        {tPalette("openSearchTooltip")}
        <span className="ml-1.5 font-mono text-xs text-background/70">
          {shortcutLabel}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}

/** Rows that exist only below 640px. They must not keep the … trigger on tablet. */
const PHONE_ONLY_OVERFLOW = new Set<CaptainBarOverflowItemId>([
  "refresh",
  "askWestara",
]);

/**
 * Phone / tablet header overflow. One trigger; items that do not apply are omitted.
 * Refresh and Ask Westara are in the menu only below 640px. The sync icon
 * leaves the phone bar so the centered Kranich fits.
 */
function CaptainBarHeaderOverflow({
  lastUpdatedLabel,
  refresh,
  refreshLabel,
  refreshing,
  refreshStatusTone,
  onRefresh,
  search,
  searchLabel,
  onSearchOpen,
  needsFeed,
  needsFeedLabel,
  needsFeedReview,
  askWestara,
  askLabel,
  onAiOpen,
  moreLabel,
}: {
  lastUpdatedLabel: string | null;
  refresh: boolean;
  refreshLabel: string;
  refreshing: boolean;
  refreshStatusTone: "ok" | "warn" | "error" | null;
  onRefresh: () => void;
  search: boolean;
  searchLabel: string;
  onSearchOpen?: () => void;
  needsFeed: boolean;
  needsFeedLabel: string;
  needsFeedReview: string;
  askWestara: boolean;
  askLabel: string;
  onAiOpen?: () => void;
  moreLabel: string;
}) {
  const book = usePhoneOverflowBookActions();
  const hinweisCount = usePhoneHinweisBadgeCount();
  const uebersicht = useUebersichtCopy();
  /** “8 offene Hinweise” — the badge count lives in the button name. */
  const hinweisLabel =
    hinweisCount != null && hinweisCount > 0
      ? uebersicht.hintsOpen(hinweisCount)
      : null;
  const triggerLabel = hinweisLabel
    ? `${hinweisLabel}, ${moreLabel}`
    : moreLabel;
  const items = captainBarOverflowItems({
    refresh,
    search,
    needsFeed,
    askWestara,
  });
  if (items.length === 0 && !book && hinweisCount == null) return null;

  const showThroughTablet =
    book != null || items.some((id) => !PHONE_ONLY_OVERFLOW.has(id));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        className={cn(
          "captain-bar-action-btn captain-bar-more relative",
          showThroughTablet ? "md:hidden" : "captain-bar-more--phone-only",
        )}
        aria-label={triggerLabel}
        title={hinweisLabel ?? undefined}
        data-testid="captain-bar-more"
      >
        <MoreHorizontal className="size-4" aria-hidden />
        {hinweisLabel ? (
          <span
            className="overview-bell__badge captain-bar-more__badge"
            aria-hidden
          >
            {hinweisCount}
          </span>
        ) : null}
        {refreshStatusTone ? (
          <span
            className={cn(
              "captain-bar-refresh-status captain-bar-overflow-refresh-status",
              refreshStatusTone === "ok" && "captain-bar-refresh-status--ok",
              refreshStatusTone === "warn" &&
                "captain-bar-refresh-status--warn",
              refreshStatusTone === "error" &&
                "captain-bar-refresh-status--error",
            )}
            aria-hidden
          />
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-56 max-w-[min(20rem,calc(100vw-1.5rem))]"
      >
        <DropdownMenuGroup>
          {items.map((id) => (
            <CaptainBarOverflowRow
              key={id}
              id={id}
              lastUpdatedLabel={lastUpdatedLabel}
              refreshLabel={refreshLabel}
              refreshing={refreshing}
              onRefresh={onRefresh}
              searchLabel={searchLabel}
              onSearchOpen={onSearchOpen}
              needsFeedLabel={needsFeedLabel}
              needsFeedReview={needsFeedReview}
              askLabel={askLabel}
              onAiOpen={onAiOpen}
            />
          ))}
          <OverviewInsightsMenuRow />
        </DropdownMenuGroup>
        {book ? (
          <>
            <DropdownMenuSeparator />
            <BridgePhoneOverflowBookRows
              snapshot={book.snapshot}
              showTransactionsImport={book.showTransactionsImport}
              showBookingsImport={book.showBookingsImport}
            />
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CaptainBarOverflowRow({
  id,
  lastUpdatedLabel,
  refreshLabel,
  refreshing,
  onRefresh,
  searchLabel,
  onSearchOpen,
  needsFeedLabel,
  needsFeedReview,
  askLabel,
  onAiOpen,
}: {
  id: CaptainBarOverflowItemId;
  lastUpdatedLabel: string | null;
  refreshLabel: string;
  refreshing: boolean;
  onRefresh: () => void;
  searchLabel: string;
  onSearchOpen?: () => void;
  needsFeedLabel: string;
  needsFeedReview: string;
  askLabel: string;
  onAiOpen?: () => void;
}) {
  if (id === "refresh") {
    return (
      <DropdownMenuItem
        className="captain-bar-overflow-refresh h-auto min-h-11 items-start whitespace-normal py-2"
        data-testid="captain-bar-overflow-refresh"
        disabled={refreshing}
        onClick={onRefresh}
      >
        <RefreshCw
          className={cn(
            "mt-0.5 size-4",
            refreshing && "animate-spin motion-reduce:animate-none",
          )}
          aria-hidden
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span>{refreshLabel}</span>
          {lastUpdatedLabel ? (
            <span className="captain-type-meta font-normal whitespace-normal text-muted-foreground">
              {lastUpdatedLabel}
            </span>
          ) : null}
        </span>
      </DropdownMenuItem>
    );
  }

  if (id === "search") {
    return (
      <DropdownMenuItem className="min-h-11" onClick={() => onSearchOpen?.()}>
        <Search className="size-4" aria-hidden />
        {searchLabel}
      </DropdownMenuItem>
    );
  }

  if (id === "needsFeed") {
    return (
      <DropdownMenuItem
        className="min-h-11"
        render={<Link href="/fleet?needsFeed=1" />}
      >
        {needsFeedLabel}
        <span className="sr-only">, {needsFeedReview}</span>
      </DropdownMenuItem>
    );
  }

  if (id === "askWestara") {
    return (
      <DropdownMenuItem
        className="captain-bar-overflow-ask min-h-11"
        data-testid="captain-bar-overflow-ask"
        onClick={() => onAiOpen?.()}
      >
        <Sparkles className="size-4" aria-hidden />
        {askLabel}
      </DropdownMenuItem>
    );
  }

  return null;
}
