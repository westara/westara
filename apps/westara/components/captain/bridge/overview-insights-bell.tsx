"use client";

import { Bell, ChartLine, FileText, Wallet, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { OverviewInsightSentence } from "@/components/captain/bridge/overview-insight-sentence";
import { AiGeneratedTag } from "@/components/captain/intelligence/ai-generated-label";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useOverviewInboxNowMs } from "@/hooks/use-overview-inbox-now-ms";
import { useOverviewInsights } from "@/hooks/use-overview-insights";
import { aiGeneratedDataProps } from "@/lib/captain/ai/ai-generated-marking-shared";
import { overviewInboxDay } from "@/lib/captain/ai/overview-insights-copy-shared";
import type { OverviewFactKind } from "@/lib/captain/ai/overview-insights-shared";
import type {
  OverviewInsightsView,
  OverviewStateMap,
} from "@/lib/captain/ai/overview-insights-state-shared";
import {
  BRIDGE_HOUSEHOLD_DASHBOARD_PATH,
  BRIDGE_WEALTH_DASHBOARD_PATH,
} from "@/lib/captain/bridge/bridge-home-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";

const DESKTOP_QUERY = "(min-width: 1024px)";
const PHONE_QUERY = "(max-width: 639px)";

type PhoneInboxContextValue = {
  count: number;
  open: () => void;
};

const PhoneInboxContext = createContext<PhoneInboxContextValue | null>(null);

function subscribeDesktop(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function useIsDesktopInbox() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );
}

function subscribePhone(onChange: () => void) {
  const mql = window.matchMedia(PHONE_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/** Phone bar is below 640px. Server snapshot is false so hydration matches. */
function useIsPhoneBar() {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

const KIND_ICON: Record<OverviewFactKind, typeof Wallet> = {
  week_spend_composition: Wallet,
  category_pace_soft_cap: Wallet,
  category_over_plan: Wallet,
  contracts_due_cluster: FileText,
  subscriptions_yearly: FileText,
  price_move_30d: ChartLine,
};

/**
 * Bell route: Übersicht only in Phase 1 (P3 §4c). Since 2026-12-21
 * Übersicht is its two dashboards; `/bridge` itself only redirects.
 */
const OVERVIEW_INSIGHTS_BELL_ROUTES = new Set([
  "/bridge",
  BRIDGE_WEALTH_DASHBOARD_PATH,
  BRIDGE_HOUSEHOLD_DASHBOARD_PATH,
]);

export function isOverviewInsightsBellRoute(pathname: string | null): boolean {
  return pathname != null && OVERVIEW_INSIGHTS_BELL_ROUTES.has(pathname);
}

/** Badge count = active (non-hidden) facts in the inbox; null hides the badge. */
export function overviewBellCount(view: OverviewInsightsView): number | null {
  return view.inbox.length > 0 ? view.inbox.length : null;
}

/**
 * Inbox rows for every fact that isn't hidden (moved ones included). Pure
 * view so tests can render it without the shared store.
 */
export function OverviewInsightsInboxView({
  payload,
  view,
  states,
  onHide,
  nowMs,
}: {
  payload: OverviewInsightsPayload | null;
  view: OverviewInsightsView;
  states: OverviewStateMap;
  onHide: (factId: string) => void;
  nowMs: number;
}) {
  const t = useTranslations("overviewInsights");
  const formatLocale = useFormatLocale();
  const rows = view.inbox;
  const timeZone = payload?.timeZone ?? "UTC";

  return (
    <div className="overview-inbox" data-slot="overview-inbox">
      <div className="overview-inbox__head">
        <b className="overview-inbox__title">{t("bell.title")}</b>
        <span className="overview-inbox__spacer" />
        {payload?.freshness ? (
          <span className="overview-inbox__stand">
            {t("freshness", { date: payload.freshness })}
          </span>
        ) : null}
      </div>
      {rows.length === 0 || !payload ? (
        <p className="overview-inbox__empty">{t("bell.empty")}</p>
      ) : (
        <ul className="overview-inbox__list">
          {rows.map((fact) => {
            const display = payload.display[fact.id];
            if (!display) return null;
            const Icon = KIND_ICON[fact.kind];
            const day = overviewInboxDay(
              states[fact.id]?.firstSeenAt ?? null,
              nowMs,
              timeZone,
              formatLocale,
            );
            const dayLabel =
              day.kind === "date"
                ? day.label
                : t(day.kind === "today" ? "bell.today" : "bell.yesterday");
            return (
              <li
                key={fact.id}
                className="overview-inbox__row"
                data-slot="overview-inbox-row"
                {...aiGeneratedDataProps(!!display.phrased)}
              >
                <span className="overview-inbox__tile" aria-hidden>
                  <Icon />
                </span>
                <div className="overview-inbox__body">
                  <div className="overview-inbox__lead">
                    {display.phrased ? (
                      <AiGeneratedTag className="overview-inbox__chip" />
                    ) : null}
                    <p className="overview-inbox__text">
                      <OverviewInsightSentence fact={fact} display={display} />
                    </p>
                  </div>
                  <p className="overview-inbox__sub">
                    {t("bell.row", {
                      page: t(`pages.${fact.kind}`),
                      day: dayLabel,
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  className="overview-insights__x"
                  aria-label={t("hideAria")}
                  onClick={() => onHide(fact.id)}
                >
                  <X aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function OverviewInsightsInbox() {
  const { payload, view, states, hide } = useOverviewInsights();
  const seedMs = payload?.nowMs ?? 0;
  const nowMs = useOverviewInboxNowMs(seedMs);
  return (
    <OverviewInsightsInboxView
      payload={payload}
      view={view}
      states={states}
      onHide={hide}
      nowMs={nowMs}
    />
  );
}

/**
 * B2 bell (P3 §4c): badge = active facts in the inbox; opening the inbox
 * never changes it. Popover on desktop (≥ 1024), bottom sheet on phone.
 */
export function OverviewInsightsBell() {
  const pathname = usePathname();
  const t = useTranslations("overviewInsights");
  const { view } = useOverviewInsights();
  const isDesktop = useIsDesktopInbox();
  const isPhone = useIsPhoneBar();
  const [open, setOpen] = useState(false);
  if (!isOverviewInsightsBellRoute(pathname) || isPhone) return null;

  const count = overviewBellCount(view);
  const label = count ? t("bell.aria", { count }) : t("bell.ariaEmpty");
  const icon = (
    <>
      <Bell className="size-4" aria-hidden />
      {count ? (
        <span className="overview-bell__badge" aria-hidden>
          {count}
        </span>
      ) : null}
    </>
  );

  if (isDesktop) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          type="button"
          className="captain-bar-action-btn overview-bell"
          aria-label={label}
          aria-expanded={open}
          data-slot="overview-bell"
        >
          {icon}
        </PopoverTrigger>
        <PopoverContent
          side="bottom"
          align="end"
          sideOffset={8}
          className="overview-inbox-popover w-[23rem] max-w-[calc(100vw-1.5rem)] rounded-[0.875rem] bg-card px-2 pt-2 pb-2.5 shadow-[0_16px_40px_color-mix(in_srgb,var(--foreground)_16%,transparent)]"
          aria-label={t("bell.title")}
        >
          <OverviewInsightsInbox />
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <>
      <button
        type="button"
        className="captain-bar-action-btn overview-bell"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-slot="overview-bell"
        onClick={() => setOpen(true)}
      >
        {icon}
      </button>
      <OverviewInsightsInboxSheet
        open={open}
        onOpenChange={setOpen}
        label={label}
      />
    </>
  );
}

function OverviewInsightsInboxSheet({
  open,
  onOpenChange,
  label,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
}) {
  const t = useTranslations("overviewInsights");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        dismiss="drag"
        showCloseButton={false}
        className="overview-inbox-sheet gap-0 rounded-t-[1.05rem] bg-card px-2.5 pb-[calc(0.9rem+env(safe-area-inset-bottom))]"
      >
        <SheetTitle className="sr-only">{t("bell.title")}</SheetTitle>
        <SheetDescription className="sr-only">{label}</SheetDescription>
        <OverviewInsightsInbox />
      </SheetContent>
    </Sheet>
  );
}

/**
 * Phone Hinweise live in the header menu. The sheet stays mounted here so
 * opening a row does not depend on the menu staying open.
 */
export function OverviewInsightsPhoneInboxHost({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const t = useTranslations("overviewInsights");
  const { view } = useOverviewInsights();
  const isPhone = useIsPhoneBar();
  const [open, setOpen] = useState(false);
  const route = isOverviewInsightsBellRoute(pathname);
  const count = route ? overviewBellCount(view) : null;
  const openInbox = useCallback(() => setOpen(true), []);
  const active = route && isPhone;
  const label = count ? t("bell.aria", { count }) : t("bell.ariaEmpty");

  const contextValue = useMemo(
    () => (active && count != null ? { count, open: openInbox } : null),
    [active, count, openInbox],
  );

  return (
    <PhoneInboxContext.Provider value={contextValue}>
      {children}
      {active ? (
        <OverviewInsightsInboxSheet
          open={open}
          onOpenChange={setOpen}
          label={label}
        />
      ) : null}
    </PhoneInboxContext.Provider>
  );
}

/** Row in the phone … menu. Hidden when nothing is open. */
export function OverviewInsightsMenuRow() {
  const inbox = useContext(PhoneInboxContext);
  const t = useTranslations("overviewInsights");
  if (!inbox) return null;
  return (
    <DropdownMenuItem
      className="min-h-11"
      data-slot="overview-bell"
      data-testid="captain-bar-overflow-hinweise"
      onClick={() => inbox.open()}
    >
      <Bell className="size-4" aria-hidden />
      {inbox.count > 0
        ? t("bell.aria", { count: inbox.count })
        : t("bell.ariaEmpty")}
    </DropdownMenuItem>
  );
}

/** Count for the … trigger. Null away from the phone Übersicht. */
export function usePhoneHinweisBadgeCount(): number | null {
  return useContext(PhoneInboxContext)?.count ?? null;
}
