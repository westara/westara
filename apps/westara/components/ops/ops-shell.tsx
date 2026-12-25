"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bitcoin,
  CandlestickChart,
  ClipboardList,
  Database,
  FileSignature,
  FlaskConical,
  Gift,
  Image,
  Landmark,
  LifeBuoy,
  LineChart,
  ListChecks,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Scale,
  Search,
  Server,
  Shield,
  Siren,
  StickyNote,
  Store,
  Tag,
  Tags,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

import { ThemeToggle } from "@/components/captain/theme-toggle";
import { OpsDocsProvider } from "@/components/ops/ops-docs-provider";
import { OpsJumpPalette } from "@/components/ops/ops-jump-palette";
import { OpsStripeModeBadge } from "@/components/ops/ops-stripe-mode-badge";
import { StatusPill } from "@/components/ops/status-pill";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  fetchOpsBtcWatchQuery,
  OPS_BTC_WATCH_QUERY_KEY,
} from "@/lib/ops/btc-watch-query-shared";
import {
  fetchOpsEtoroConnectQuery,
  OPS_ETORO_CONNECT_QUERY_KEY,
} from "@/lib/ops/etoro-connect-query-shared";
import {
  fetchOpsInfraHealthQuery,
  OPS_INFRA_HEALTH_QUERY_KEY,
} from "@/lib/ops/infra-health-shared";
import {
  fetchOpsMarketDataIntegrationQuery,
  OPS_MARKET_DATA_INTEGRATION_QUERY_KEY,
} from "@/lib/ops/market-data-integration-query-shared";
import { buildOpsNavSignals } from "@/lib/ops/ops-cockpit-nav-shared";
import {
  fetchOpsCockpitQuery,
  OPS_COCKPIT_QUERY_KEY,
} from "@/lib/ops/ops-cockpit-query-shared";
import type { OpsNavPrivateItem } from "@/lib/ops/ops-nav-private-shared";
import {
  buildOpsNavAriaLabel,
  filterOpsNavByPermissions,
  getOpsSidebarCollapsedServerSnapshot,
  isOpsNavItemActive,
  OPS_NAV_GROUP_LABELS,
  type OpsNavItemDef,
  opsNavPathKey,
  readOpsSidebarCollapsed,
  resolveActiveOpsNavItem,
  subscribeOpsSidebarCollapsed,
  writeOpsSidebarCollapsed,
} from "@/lib/ops/ops-nav-shared";
import {
  fetchOpsOpenBankingQuery,
  OPS_OPEN_BANKING_QUERY_KEY,
} from "@/lib/ops/ops-open-banking-query-shared";
import { opsCockpitRollupPill } from "@/lib/ops/ops-status-tone";
import type { OpsPermission } from "@/lib/ops/staff-permissions-shared";
import { cn } from "@/lib/utils";

/** Core entries; private ones (`ops-nav-private-shared.ts`) carry an icon. */
type CoreOpsNavItemId = Exclude<OpsNavItemDef["id"], OpsNavPrivateItem["id"]>;

const NAV_ICONS: Record<CoreOpsNavItemId, typeof Search> = {
  cockpit: Radar,
  auth: Shield,
  "market-data": CandlestickChart,
  logos: Image,
  neon: Database,
  btc: Bitcoin,
  connect: Landmark,
  infra: Server,
  sentry: Siren,
  tenants: Search,
  demo: FlaskConical,
  feedback: MessageSquare,
  support: LifeBuoy,
  contracts: FileSignature,
  billing: Gift,
  ai: BarChart3,
  live: Activity,
  offers: Tag,
  campaigns: Megaphone,
  activation: ListChecks,
  notes: StickyNote,
  funnel: LineChart,
  legal: Scale,
  mail: Mail,
  taxonomy: Tags,
  "import-brands": Store,
  audit: ClipboardList,
  staff: Users,
};

/** Icon chrome — press scale matches `Button`; color hover only (no lift). */
const OPS_CHROME_ICON_CLASS =
  "captain-focus-ring inline-flex size-11 shrink-0 items-center justify-center rounded-md text-[var(--ops-muted)] transition-[color,background-color,transform] duration-captain-whisper ease-captain-calm hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)] active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 lg:size-9";

function subscribeHash(onStoreChange: () => void): () => void {
  window.addEventListener("hashchange", onStoreChange);
  return () => window.removeEventListener("hashchange", onStoreChange);
}

function getHashSnapshot(): string {
  return window.location.hash.replace(/^#/, "");
}

function getServerHashSnapshot(): string {
  return "";
}

type OpsShellProps = {
  children: ReactNode;
  userEmail?: string | null;
  permissions: OpsPermission[];
};

/**
 * Console-style Ops chrome: full-height sidebar on desktop (no top header).
 * Collapsible icon rail · ⌘K jump palette · mobile brand strip + sections sheet.
 * Monitor: cockpit through tenants/feedback/AI; Marketing: Live/Offers/Campaigns/Activation + Grants; Admin: mail, taxonomy, category locks, audit, staff, legal.
 */
export function OpsShell(props: OpsShellProps) {
  return (
    <Suspense fallback={<OpsShellInner {...props} tab={null} />}>
      <OpsShellWithSearchParams {...props} />
    </Suspense>
  );
}

function OpsShellWithSearchParams(props: OpsShellProps) {
  const searchParams = useSearchParams();
  return <OpsShellInner {...props} tab={searchParams.get("tab")} />;
}

function OpsShellInner({
  children,
  userEmail,
  permissions,
  tab,
}: OpsShellProps & { tab: string | null }) {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const canAccessOps = permissions.includes("ops:access");
  const canPlatform = permissions.includes("platform:health");
  const visibleNav = filterOpsNavByPermissions(permissions);

  const [jumpOpen, setJumpOpen] = useState(false);
  const hash = useSyncExternalStore(
    subscribeHash,
    getHashSnapshot,
    getServerHashSnapshot,
  );
  const collapsed = useSyncExternalStore(
    subscribeOpsSidebarCollapsed,
    readOpsSidebarCollapsed,
    getOpsSidebarCollapsedServerSnapshot,
  );

  // Sections sheet is open only while token matches current route — auto-closes on navigate.
  const routeKey = `${pathname}|${tab ?? ""}`;
  const [sectionsToken, setSectionsToken] = useState<string | null>(null);
  const sectionsOpen = sectionsToken === routeKey;
  const setSectionsOpen = useCallback(
    (open: boolean) => {
      setSectionsToken(open ? routeKey : null);
    },
    [routeKey],
  );

  const toggleCollapsed = useCallback(() => {
    writeOpsSidebarCollapsed(!readOpsSidebarCollapsed());
  }, []);

  const { data: cockpitData } = useQuery({
    queryKey: OPS_COCKPIT_QUERY_KEY,
    queryFn: fetchOpsCockpitQuery,
    enabled: canAccessOps,
    staleTime: 90_000,
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });

  const overallStatus = cockpitData?.report.overallStatus;
  const overallPill = cockpitData
    ? opsCockpitRollupPill(
        cockpitData.report.overallStatus,
        cockpitData.report.stack?.map((tile) => ({
          status: tile.status,
          detail: tile.detail,
        })) ?? [{ status: "ok", detail: "Not reported" }],
        { ok: "OK", warn: "Warn", error: "Error" },
      )
    : null;
  const statusTitle =
    overallPill?.status === "unknown"
      ? "Not fully checked"
      : overallStatus === "ok"
        ? "All systems normal"
        : overallStatus === "warn"
          ? "Attention needed"
          : overallStatus === "error"
            ? "Critical"
            : undefined;

  const navSignals = buildOpsNavSignals(cockpitData?.report);
  // Key by path only — signals may carry deep-link query (e.g. /ops/infra?tab=bitcoin).
  const signalByHref = new Map(
    navSignals.map((s) => [opsNavPathKey(s.href), s]),
  );

  const activeNavItem = resolveActiveOpsNavItem(visibleNav, {
    pathname,
    tab,
    hash,
  });
  const activePageLabel = activeNavItem?.label ?? "Ops";

  function prefetchOpsQuery(
    queryKey: readonly unknown[],
    queryFn: () => Promise<unknown>,
  ) {
    if (!canPlatform) return;
    void queryClient.prefetchQuery({
      queryKey,
      queryFn,
      staleTime: 30_000,
    });
  }

  // ⌘K jump · [ collapse — ignore typing fields
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const typing =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSectionsOpen(false);
        setJumpOpen((v) => !v);
        return;
      }

      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "[" && !jumpOpen && !sectionsOpen) {
        event.preventDefault();
        toggleCollapsed();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [jumpOpen, sectionsOpen, setSectionsOpen, toggleCollapsed]);

  function renderNavLinks(opts: {
    showGroupLabels: boolean;
    iconOnly: boolean;
    onNavigate?: () => void;
  }) {
    return visibleNav.map((item, index) => {
      const prev = visibleNav[index - 1];
      const showGroupLabel =
        opts.showGroupLabels &&
        !opts.iconOnly &&
        Boolean(item.group) &&
        (index === 0 || item.group !== prev?.group);
      const active = isOpsNavItemActive(item, {
        pathname,
        tab,
        hash,
      });
      const Icon = item.icon ?? NAV_ICONS[item.id as CoreOpsNavItemId];
      const signal = signalByHref.get(opsNavPathKey(item.href));
      const path = opsNavPathKey(item.href);
      const onPrefetch =
        path === "/ops/btc"
          ? () =>
              prefetchOpsQuery(OPS_BTC_WATCH_QUERY_KEY, fetchOpsBtcWatchQuery)
          : path === "/ops/connect"
            ? () => {
                prefetchOpsQuery(
                  OPS_ETORO_CONNECT_QUERY_KEY,
                  fetchOpsEtoroConnectQuery,
                );
                prefetchOpsQuery(
                  OPS_OPEN_BANKING_QUERY_KEY,
                  fetchOpsOpenBankingQuery,
                );
              }
            : path === "/ops/market-data"
              ? () =>
                  prefetchOpsQuery(
                    OPS_MARKET_DATA_INTEGRATION_QUERY_KEY,
                    fetchOpsMarketDataIntegrationQuery,
                  )
              : path === "/ops/infra"
                ? () =>
                    prefetchOpsQuery(
                      OPS_INFRA_HEALTH_QUERY_KEY,
                      fetchOpsInfraHealthQuery,
                    )
                : undefined;
      const title = signal?.label
        ? `${item.label} — ${signal.label}`
        : item.label;
      const ariaLabel =
        opts.iconOnly || signal?.label
          ? buildOpsNavAriaLabel(item, signal)
          : undefined;

      return (
        <div key={item.href} className="block">
          {showGroupLabel && item.group ? (
            <p
              className={cn(
                "mb-1 px-2.5 text-[11px] font-medium uppercase tracking-wider text-[var(--ops-muted)]",
                index === 0 ? "mt-0" : "mt-4",
              )}
            >
              {OPS_NAV_GROUP_LABELS[item.group]}
            </p>
          ) : null}
          <Link
            href={item.href}
            // Avoid re-prefetching the route you're already on (can hammer RSC in dev).
            prefetch={active ? false : undefined}
            aria-current={active ? "page" : undefined}
            aria-label={ariaLabel}
            title={title}
            onMouseEnter={active ? undefined : onPrefetch}
            onFocus={active ? undefined : onPrefetch}
            onClick={() => opts.onNavigate?.()}
            className={cn(
              "captain-focus-ring group relative inline-flex min-h-11 w-full shrink-0 items-center rounded-md text-sm transition-colors lg:min-h-9",
              opts.iconOnly
                ? "justify-center px-0 py-2.5"
                : "gap-2.5 px-2.5 py-2",
              active
                ? "bg-[var(--ops-active)] font-medium text-[var(--ops-fg)]"
                : "text-[var(--ops-muted)] hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)]",
            )}
          >
            {active ? (
              <span
                className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-[var(--ops-accent)]"
                aria-hidden
              />
            ) : null}
            <Icon className="size-4 shrink-0 opacity-90" aria-hidden />
            {!opts.iconOnly ? (
              <>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {signal?.count != null && signal.count > 0 ? (
                  <StatusPill
                    className="ml-auto"
                    status="warn"
                    label={signal.count > 99 ? "99+" : String(signal.count)}
                    aria-label={signal.label}
                  />
                ) : signal?.status ? (
                  <StatusPill
                    className="ml-auto"
                    appearance="dot"
                    status={signal.status === "error" ? "error" : "warn"}
                    label={signal.label}
                  />
                ) : null}
              </>
            ) : signal?.count != null && signal.count > 0 ? (
              <StatusPill
                className="absolute right-1.5 top-1.5"
                appearance="dot"
                status="warn"
                label={signal.label}
              />
            ) : signal?.status && signal.status !== "ok" ? (
              <StatusPill
                className="absolute right-1.5 top-1.5"
                appearance="dot"
                status={signal.status === "error" ? "error" : "warn"}
                label={signal.label}
              />
            ) : null}
          </Link>
        </div>
      );
    });
  }

  const desktopCollapsed = collapsed;

  return (
    <OpsDocsProvider>
      <div className="ops-surface ops-flow-shell flex min-h-dvh bg-[var(--ops-bg)] text-[var(--ops-fg)]">
        <a
          href="#ops-main"
          className="captain-focus-ring sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:border focus:border-[var(--ops-border)] focus:bg-[var(--ops-panel)] focus:px-3 focus:py-2 focus:text-sm"
        >
          Skip to content
        </a>

        <aside
          aria-label="Ops sidebar"
          data-collapsed={desktopCollapsed ? "true" : "false"}
          className={cn(
            "ops-sidebar hidden lg:flex lg:shrink-0 lg:flex-col lg:border-r lg:border-[var(--ops-border)] lg:bg-[var(--ops-panel)]",
            desktopCollapsed ? "lg:w-[3.75rem]" : "lg:w-[15.5rem]",
          )}
        >
          <div
            className={cn(
              "flex h-full min-h-0 flex-col py-4",
              desktopCollapsed ? "px-1.5" : "px-3",
            )}
          >
            <div
              className={cn(
                "mb-4 flex items-center",
                desktopCollapsed
                  ? "flex-col gap-2"
                  : "justify-between gap-2 px-1",
              )}
            >
              <Link
                href="/ops"
                className={cn(
                  "captain-focus-ring rounded-md",
                  desktopCollapsed
                    ? "flex size-9 items-center justify-center"
                    : "flex min-w-0 flex-1 items-start gap-2.5 px-2 py-1.5",
                )}
                title={statusTitle ?? "Captain Ops"}
              >
                {desktopCollapsed ? (
                  <span className="relative inline-flex">
                    <Radar
                      className="size-4 text-[var(--ops-muted)]"
                      aria-hidden
                    />
                    {overallPill ? (
                      <StatusPill
                        className="absolute -right-0.5 -top-0.5"
                        appearance="dot"
                        status={overallPill.status}
                        label={statusTitle ?? overallPill.label}
                      />
                    ) : null}
                    <span className="sr-only">
                      Captain Ops{statusTitle ? ` · ${statusTitle}` : ""}
                    </span>
                  </span>
                ) : (
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ops-muted)]">
                      Captain Ops
                      {overallPill ? (
                        <StatusPill
                          appearance="dot"
                          status={overallPill.status}
                          label={statusTitle ?? overallPill.label}
                        />
                      ) : null}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-medium tracking-tight text-[var(--ops-fg)]">
                      Console
                    </p>
                  </div>
                )}
              </Link>
              <div
                className={cn(
                  "flex shrink-0 items-center gap-0.5",
                  desktopCollapsed && "flex-col gap-1",
                )}
              >
                <button
                  type="button"
                  onClick={() => setJumpOpen(true)}
                  className={OPS_CHROME_ICON_CLASS}
                  aria-label="Jump to section"
                  title="Jump to… (⌘K)"
                >
                  <Search className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  className={OPS_CHROME_ICON_CLASS}
                  aria-label={
                    desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"
                  }
                  title={
                    desktopCollapsed
                      ? "Expand sidebar (["
                      : "Collapse sidebar (["
                  }
                >
                  {desktopCollapsed ? (
                    <PanelLeftOpen className="size-4" aria-hidden />
                  ) : (
                    <PanelLeftClose className="size-4" aria-hidden />
                  )}
                </button>
              </div>
            </div>

            <nav
              aria-label="Ops navigation"
              className="ops-nav min-h-0 flex-1 space-y-0.5 overflow-y-auto"
            >
              {renderNavLinks({
                showGroupLabels: true,
                iconOnly: desktopCollapsed,
              })}
            </nav>

            <div
              className={cn(
                "mt-4 space-y-3 border-t border-[var(--ops-border)] pt-4",
                desktopCollapsed && "flex flex-col items-center space-y-2",
              )}
            >
              {!desktopCollapsed ? (
                <>
                  <div className="ops-header-utilities px-1">
                    <ThemeToggle
                      variant="bar"
                      className="w-full justify-start"
                    />
                  </div>
                  <div className="px-2.5">
                    <OpsStripeModeBadge />
                  </div>
                  {userEmail ? (
                    <p className="truncate px-2.5 text-xs text-[var(--ops-muted)]">
                      {userEmail}
                    </p>
                  ) : null}
                  <Link
                    href="/bridge"
                    className="captain-focus-ring inline-flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm text-[var(--ops-muted)] transition-colors hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)]"
                  >
                    <LogOut className="size-3.5 shrink-0" aria-hidden />
                    Exit to Bridge
                  </Link>
                </>
              ) : (
                <>
                  <div className="ops-header-utilities">
                    <ThemeToggle variant="icon" className="shrink-0" />
                  </div>
                  <Link
                    href="/bridge"
                    className={OPS_CHROME_ICON_CLASS}
                    aria-label="Exit to Bridge"
                    title="Exit to Bridge"
                  >
                    <LogOut className="size-3.5" aria-hidden />
                  </Link>
                </>
              )}
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile: brand + current section + sections sheet (no 14-item rail) */}
          <div className="ops-mobile-header sticky top-0 z-30 border-b border-[var(--ops-border)] bg-[var(--ops-panel)]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md supports-[backdrop-filter]:bg-[var(--ops-panel)]/90 lg:hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-1.5">
              <div className="min-w-0 flex-1">
                <Link
                  href="/ops"
                  className="captain-focus-ring inline-flex min-w-0 max-w-full items-center gap-2 rounded-md"
                >
                  <span className="flex min-w-0 items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ops-muted)]">
                    <span className="truncate">Captain Ops</span>
                    {overallPill ? (
                      <StatusPill
                        appearance="dot"
                        status={overallPill.status}
                        label={statusTitle ?? overallPill.label}
                      />
                    ) : null}
                  </span>
                </Link>
                <p className="mt-0.5 flex items-center gap-2 truncate text-sm font-medium tracking-tight text-[var(--ops-fg)]">
                  <span className="truncate">{activePageLabel}</span>
                  <OpsStripeModeBadge />
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setJumpOpen(false);
                    setSectionsOpen(true);
                  }}
                  className={OPS_CHROME_ICON_CLASS}
                  aria-label="Open sections"
                  aria-expanded={sectionsOpen}
                  aria-controls="ops-mobile-sections"
                  title="Sections"
                >
                  <Menu className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSectionsOpen(false);
                    setJumpOpen(true);
                  }}
                  className={OPS_CHROME_ICON_CLASS}
                  aria-label="Jump to section"
                  title="Jump to… (⌘K)"
                >
                  <Search className="size-4" aria-hidden />
                </button>
                <div className="ops-header-utilities">
                  <ThemeToggle variant="icon" className="shrink-0" />
                </div>
                <Link
                  href="/bridge"
                  className={OPS_CHROME_ICON_CLASS}
                  aria-label="Exit to Bridge"
                  title="Exit to Bridge"
                >
                  <LogOut className="size-3.5" aria-hidden />
                </Link>
              </div>
            </div>
          </div>

          <main
            id="ops-main"
            className="ops-main min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7"
            tabIndex={-1}
          >
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          </main>
        </div>

        <OpsMobileSectionsSheet
          open={sectionsOpen}
          onOpenChange={setSectionsOpen}
          userEmail={userEmail}
        >
          {renderNavLinks({
            showGroupLabels: true,
            iconOnly: false,
            onNavigate: () => setSectionsOpen(false),
          })}
        </OpsMobileSectionsSheet>

        <OpsJumpPalette
          open={jumpOpen}
          onOpenChange={setJumpOpen}
          items={visibleNav}
        />
      </div>
    </OpsDocsProvider>
  );
}

/**
 * Mobile full-nav sheet with Monitor / Marketing / Admin groups.
 * Shared Sheet: overlay fade, 1.25rem rise, drag-to-dismiss.
 */
function OpsMobileSectionsSheet({
  open,
  onOpenChange,
  userEmail,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userEmail?: string | null;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => {
      if (mq.matches) onOpenChange(false);
    };
    mq.addEventListener("change", onChange);
    if (mq.matches) onOpenChange(false);
    return () => mq.removeEventListener("change", onChange);
  }, [open, onOpenChange]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        id="ops-mobile-sections"
        side="bottom"
        dismiss="drag"
        overlayClassName="ops-sheet-overlay lg:hidden"
        className="ops-sheet captain-sheet flex max-h-[min(88dvh,640px)] flex-col gap-0 overflow-hidden p-0 lg:hidden"
      >
        <SheetHeader className="ops-sheet-header shrink-0 space-y-0 border-b border-[var(--ops-border)] px-4 py-3 pr-12 text-left">
          <SheetTitle className="text-sm font-semibold tracking-tight text-[var(--ops-fg)]">
            Sections
          </SheetTitle>
          <SheetDescription className="sr-only">
            Monitor, Marketing, and Admin
          </SheetDescription>
        </SheetHeader>
        <nav
          aria-label="Ops sections"
          className="ops-nav min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-3 py-3"
        >
          {children}
        </nav>
        <div className="ops-sheet-footer shrink-0 space-y-2 border-t border-[var(--ops-border)] px-4 py-3">
          {userEmail ? (
            <p
              className="truncate text-xs text-[var(--ops-muted)]"
              title={userEmail}
            >
              {userEmail}
            </p>
          ) : null}
          <Link
            href="/bridge"
            className="captain-focus-ring inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-[var(--ops-border)] px-3 text-sm text-[var(--ops-muted)] transition-colors hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)]"
            onClick={() => onOpenChange(false)}
          >
            <LogOut className="size-3.5 shrink-0" aria-hidden />
            Exit to Bridge
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
