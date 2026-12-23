"use client";

import { useTranslations } from "next-intl";
import type { KeyboardEvent } from "react";
import { useId, useMemo, useState } from "react";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { accountSaldoToneClass } from "@/lib/captain/accounts/account-saldo-tone-shared";
import {
  type AccountsNetWorthArc,
  type AccountsNetWorthGroup,
  type AccountsNetWorthMarketBook,
  type AccountsNetWorthRing,
  type AccountsNetWorthRingOptions,
  type AccountsNetWorthRingRow,
  accountsWithoutBalance,
  buildAccountsNetWorthRing,
} from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import type { AccountSourceCounts } from "@/lib/captain/accounts/accounts-source-shared";
import type { BridgeNetWorthScope } from "@/lib/captain/bridge/family-wealth-shared";
import {
  formatMoney,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { cn } from "@/lib/utils";

const VB = 120;
const CX = 60;
const CY = 60;
const ASSET_R = 42;
const DEBT_R = 30;
const TRACK_STROKE = 9;
const ASSET_STROKE = 9;
const DEBT_STROKE = 3.5;
const HIT_STROKE = 16;

/** True when the gross-asset line would repeat the net-worth figure. */
export function netWorthGrossRepeatsTotal(
  assetsNet: number,
  total: number,
): boolean {
  return Math.abs(assetsNet - total) <= 0.005;
}

/** "21 Konten · 18 verbunden · 3 manuell · 12 Depot-Positionen". */
export function formatAccountsInventoryLine(
  accountsLabel: string,
  sourceSplitLabel: string | null,
  positionsLabel: string,
): string {
  return [accountsLabel, sourceSplitLabel, positionsLabel]
    .filter((part): part is string => Boolean(part && part.length > 0))
    .join(" · ");
}

type AccountsNetWorthBandProps = {
  rows: readonly AccountsNetWorthRingRow[];
  activeGroup: AccountsNetWorthGroup | null;
  onToggleGroup: (group: AccountsNetWorthGroup) => void;
  baseCurrency?: string;
  className?: string;
  moduleEnabled?: boolean;
  statementClosingByAccountId?: AccountsNetWorthRingOptions["statementClosingByAccountId"];
  scope?: BridgeNetWorthScope;
  marketBook?: AccountsNetWorthMarketBook;
  /** Compact counts under the net worth. Omitted on the empty registry. */
  inventory?: {
    accounts: number;
    positions: number;
    sourceSplit?: AccountSourceCounts | null;
  } | null;
};

/**
 * Open arc from 12 o'clock, clockwise. A full turn stops just short of closing.
 * Coordinates stay at 3 decimals. Node and the browser disagree on the last
 * bits of sin and cos, and that mismatch fails hydration of the path.
 */
export function arcPath(radius: number, start: number, length: number): string {
  const sweep = Math.min(0.999, Math.max(0.001, length));
  const startRad = start * 2 * Math.PI - Math.PI / 2;
  const endRad = (start + sweep) * 2 * Math.PI - Math.PI / 2;
  const coord = (value: number) => value.toFixed(3);
  const x1 = coord(CX + radius * Math.cos(startRad));
  const y1 = coord(CY + radius * Math.sin(startRad));
  const x2 = coord(CX + radius * Math.cos(endRad));
  const y2 = coord(CY + radius * Math.sin(endRad));
  const large = sweep > 0.5 ? 1 : 0;
  return `M ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2}`;
}

function formatShare(
  pctPoints: number | null,
  share: number | null,
  formatLocale: string,
  lessThanOne: string,
): string | null {
  if (pctPoints != null) {
    if (pctPoints <= 0) return lessThanOne;
    return formatPercentPoints(pctPoints, formatLocale);
  }
  if (share == null || !Number.isFinite(share) || share <= 0) return null;
  if (share < 0.0005) return lessThanOne;
  return formatPercentPoints(share * 100, formatLocale);
}

export function AccountsNetWorthBand({
  rows,
  activeGroup,
  onToggleGroup,
  baseCurrency = DEFAULT_PORTFOLIO_BASE,
  className,
  moduleEnabled = false,
  statementClosingByAccountId,
  scope,
  marketBook,
  inventory = null,
}: AccountsNetWorthBandProps) {
  const copy = useAccountsCopy();
  const formatLocale = useFormatLocale();
  const titleId = useId();
  const ring = useMemo(
    () =>
      buildAccountsNetWorthRing(rows, {
        moduleEnabled,
        baseCurrency,
        statementClosingByAccountId,
        scope,
        marketBook,
      }),
    [
      baseCurrency,
      marketBook,
      moduleEnabled,
      rows,
      scope,
      statementClosingByAccountId,
    ],
  );
  const tBalance = useTranslations("accounts.balance");
  const without = accountsWithoutBalance(rows, ring);
  const withoutLine =
    without && !without.nothingKnown
      ? tBalance("wealthWithout", { count: without.count, name: without.name })
      : null;
  const filtering = activeGroup != null;
  const activeMeta = filtering
    ? ring.groups.find((group) => group.group === activeGroup)
    : undefined;

  const money = (value: number) =>
    formatMoney(value, baseCurrency, true, formatLocale);

  const shareText = (pctPoints: number | null, share: number | null) =>
    formatShare(
      pctPoints,
      share,
      formatLocale,
      copy.netWorthBand.shareLessThanOne,
    );

  const arcLabel = (group: AccountsNetWorthGroup) => {
    const meta = ring.groups.find((item) => item.group === group);
    const name = copy.netWorthBand.group(group);
    const amount = money(meta?.net ?? 0);
    const share = shareText(meta?.pctPoints ?? null, meta?.share ?? null);
    if (!share) return copy.netWorthBand.arcAriaNoShare(name, amount);
    return copy.netWorthBand.arcAria(name, amount, share);
  };

  const hasDebtRows = ring.groups.some((group) => group.group === "debts");
  const grossLine = netWorthGrossRepeatsTotal(ring.assetsNet, ring.total)
    ? null
    : hasDebtRows
      ? copy.netWorthBand.breakdown(money(ring.assetsNet), money(ring.debts))
      : copy.netWorthBand.assetsOnly(money(ring.assetsNet));
  const inventoryLine =
    inventory && inventory.accounts > 0
      ? formatAccountsInventoryLine(
          copy.netWorthBand.accountCount(inventory.accounts),
          inventory.sourceSplit
            ? copy.summary.sourceSplit(
                inventory.sourceSplit.connected,
                inventory.sourceSplit.manual,
              )
            : null,
          copy.netWorthBand.positionCount(inventory.positions),
        )
      : null;
  const spokenBreakdown = ring.groups
    .map((group) => arcLabel(group.group))
    .join(". ");

  const [userChangedFilter, setUserChangedFilter] = useState(false);
  const [hoverGroup, setHoverGroup] = useState<AccountsNetWorthGroup | null>(
    null,
  );
  const toggleGroup = (group: AccountsNetWorthGroup) => {
    setUserChangedFilter(true);
    onToggleGroup(group);
  };
  const liveMessage = !userChangedFilter
    ? ""
    : filtering
      ? copy.netWorthBand.filtered(
          copy.netWorthBand.group(activeGroup),
          activeMeta?.count ?? 0,
        )
      : copy.netWorthBand.filterCleared;

  const total = without?.nothingKnown ? (
    <p
      className="accounts-nw-band__total font-semibold tracking-tight text-foreground"
      data-testid="accounts-net-worth-unknown"
    >
      {tBalance("wealthUnknown")}
    </p>
  ) : (
    <p
      className={cn(
        "accounts-nw-band__total font-mono font-semibold tabular-nums tracking-tight",
        accountSaldoToneClass(ring.total),
      )}
    >
      <FormattedAmount text={money(ring.total)} surface="hero" zero="figure" />
    </p>
  );

  return (
    <section
      className={cn("accounts-nw-band", className)}
      aria-labelledby={titleId}
      data-testid="accounts-net-worth-band"
    >
      <h2 id={titleId} className="sr-only">
        {copy.netWorthBand.title}
      </h2>

      <div
        className="accounts-nw-band__mobile"
        data-testid="accounts-nw-mobile"
      >
        <RingGraphic
          ring={ring}
          interactive={false}
          activeGroup={null}
          hoverGroup={null}
          title={copy.netWorthBand.title}
        />
        <div className="accounts-nw-band__mobile-copy">
          <p className="captain-type-label min-w-0 truncate text-muted-foreground">
            {copy.netWorthBand.label}
          </p>
          {total}
        </div>
        <SummaryMeta
          inventoryLine={inventoryLine}
          grossLine={grossLine}
          withoutLine={withoutLine}
        />
      </div>

      <div className="accounts-nw-band__desktop">
        <RingGraphic
          ring={ring}
          interactive
          activeGroup={activeGroup}
          hoverGroup={hoverGroup}
          arcLabel={arcLabel}
          onToggleGroup={toggleGroup}
          onHoverGroup={setHoverGroup}
          title={copy.netWorthBand.title}
        />
        <div className="accounts-nw-band__total-block">
          <p className="captain-type-label truncate text-muted-foreground">
            {copy.netWorthBand.label}
          </p>
          {total}
          <SummaryMeta
            inventoryLine={inventoryLine}
            grossLine={grossLine}
            withoutLine={withoutLine}
            testId
          />
        </div>
        <div className="accounts-nw-band__legend-col">
          {ring.groups.length > 0 ? (
            <ul className="accounts-nw-band__legend">
              {ring.groups.map((group) => {
                const active = activeGroup === group.group;
                const hot = hoverGroup === group.group;
                const share = shareText(group.pctPoints, group.share);
                const meter =
                  group.pctPoints != null
                    ? group.pctPoints
                    : group.share != null
                      ? Math.min(100, Math.max(0, group.share * 100))
                      : 0;
                return (
                  <li key={group.group}>
                    <button
                      type="button"
                      className={cn(
                        "accounts-nw-band__legend-row",
                        active && "accounts-nw-band__legend-row--active",
                        hot && "accounts-nw-band__legend-row--hot",
                        (filtering || hoverGroup != null) &&
                          !active &&
                          !hot &&
                          "accounts-nw-band__legend-row--dim",
                      )}
                      aria-pressed={active}
                      aria-label={
                        active
                          ? `${arcLabel(group.group)}. ${copy.netWorthBand.clear}`
                          : arcLabel(group.group)
                      }
                      title={active ? copy.netWorthBand.clear : undefined}
                      onClick={() => toggleGroup(group.group)}
                      onMouseEnter={() => setHoverGroup(group.group)}
                      onMouseLeave={() => setHoverGroup(null)}
                      onFocus={() => setHoverGroup(group.group)}
                      onBlur={() => setHoverGroup(null)}
                    >
                      <span
                        className={cn(
                          "accounts-nw-band__dot",
                          `accounts-nw-band__dot--${group.group}`,
                        )}
                      />
                      <span className="accounts-nw-band__legend-label min-w-0 truncate">
                        {copy.netWorthBand.group(group.group)}
                      </span>
                      <span
                        className={cn(
                          "accounts-nw-band__legend-amount font-mono tabular-nums",
                          accountSaldoToneClass(group.net),
                        )}
                      >
                        <FormattedAmount
                          text={money(group.net)}
                          zero="figure"
                          announce={false}
                        />
                      </span>
                      <span className="accounts-nw-band__legend-share font-mono tabular-nums">
                        {share ?? ""}
                      </span>
                      {active ? (
                        <span
                          className="accounts-nw-band__clear"
                          aria-hidden="true"
                        >
                          ×
                        </span>
                      ) : null}
                      <span
                        className={cn(
                          "accounts-nw-band__meter",
                          `accounts-nw-band__meter--${group.group}`,
                        )}
                        aria-hidden="true"
                      >
                        <span style={{ width: `${meter}%` }} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="captain-type-meta text-muted-foreground">
              {copy.netWorthBand.empty}
            </p>
          )}
        </div>
      </div>

      {spokenBreakdown ? <p className="sr-only">{spokenBreakdown}</p> : null}
      <p className="sr-only" aria-live="polite">
        {liveMessage}
      </p>
    </section>
  );
}

function SummaryMeta({
  inventoryLine,
  grossLine,
  withoutLine,
  testId = false,
}: {
  inventoryLine: string | null;
  grossLine: string | null;
  /** Accounts the total leaves out because their balance is unknown. */
  withoutLine: string | null;
  testId?: boolean;
}) {
  if (!inventoryLine && !grossLine && !withoutLine) return null;
  return (
    <div className="accounts-nw-band__meta">
      {inventoryLine ? (
        <p
          className="captain-type-meta text-pretty text-muted-foreground"
          data-testid={testId ? "accounts-inventory-line" : undefined}
        >
          {inventoryLine}
        </p>
      ) : null}
      {grossLine ? (
        <p
          className="captain-type-meta text-pretty text-muted-foreground"
          data-testid={testId ? "accounts-gross-line" : undefined}
        >
          {grossLine}
        </p>
      ) : null}
      {withoutLine ? (
        <p
          className="captain-type-meta text-pretty text-muted-foreground"
          data-testid={testId ? "accounts-without-balance" : undefined}
        >
          {withoutLine}
        </p>
      ) : null}
    </div>
  );
}

function RingGraphic({
  ring,
  interactive,
  activeGroup,
  hoverGroup,
  arcLabel,
  onToggleGroup,
  onHoverGroup,
  title,
}: {
  ring: AccountsNetWorthRing;
  interactive: boolean;
  activeGroup: AccountsNetWorthGroup | null;
  hoverGroup: AccountsNetWorthGroup | null;
  arcLabel?: (group: AccountsNetWorthGroup) => string;
  onToggleGroup?: (group: AccountsNetWorthGroup) => void;
  onHoverGroup?: (group: AccountsNetWorthGroup | null) => void;
  title: string;
}) {
  const filtering = activeGroup != null;
  const highlighting = hoverGroup != null;

  return (
    <svg
      viewBox={`0 0 ${VB} ${VB}`}
      className={cn(
        "accounts-nw-ring",
        interactive ? "accounts-nw-ring--controls" : "accounts-nw-ring--mini",
      )}
      aria-hidden={interactive ? undefined : true}
      focusable="false"
    >
      <title>{title}</title>
      <circle
        cx={CX}
        cy={CY}
        r={ASSET_R}
        className="accounts-nw-ring__track"
        fill="none"
        strokeWidth={TRACK_STROKE}
      />
      <g className="accounts-nw-ring__draw">
        {ring.assetArcs.map((arc) => (
          <RingArc
            key={arc.group}
            arc={arc}
            radius={ASSET_R}
            strokeWidth={ASSET_STROKE}
            kind="asset"
            interactive={interactive}
            pressed={activeGroup === arc.group}
            hot={hoverGroup === arc.group}
            dimmed={
              (filtering || highlighting) &&
              activeGroup !== arc.group &&
              hoverGroup !== arc.group
            }
            label={arcLabel?.(arc.group) ?? ""}
            onToggle={() => onToggleGroup?.(arc.group)}
            onHover={(hot) => onHoverGroup?.(hot ? arc.group : null)}
          />
        ))}
        {ring.debtArc ? (
          <RingArc
            arc={ring.debtArc}
            radius={DEBT_R}
            strokeWidth={DEBT_STROKE}
            kind="debt"
            interactive={interactive}
            pressed={activeGroup === "debts"}
            hot={hoverGroup === "debts"}
            dimmed={
              (filtering || highlighting) &&
              activeGroup !== "debts" &&
              hoverGroup !== "debts"
            }
            label={arcLabel?.("debts") ?? ""}
            onToggle={() => onToggleGroup?.("debts")}
            onHover={(hot) => onHoverGroup?.(hot ? "debts" : null)}
          />
        ) : null}
      </g>
    </svg>
  );
}

function RingArc({
  arc,
  radius,
  strokeWidth,
  kind,
  interactive,
  pressed,
  hot,
  dimmed,
  label,
  onToggle,
  onHover,
}: {
  arc: AccountsNetWorthArc;
  radius: number;
  strokeWidth: number;
  kind: "asset" | "debt";
  interactive: boolean;
  pressed: boolean;
  hot: boolean;
  dimmed: boolean;
  label: string;
  onToggle: () => void;
  onHover: (hot: boolean) => void;
}) {
  const className = cn(
    "accounts-nw-arc",
    `accounts-nw-arc--${arc.group}`,
    kind === "debt" && "accounts-nw-arc--debt",
    arc.fullCircle && "accounts-nw-arc--circle",
    pressed && "accounts-nw-arc--active",
    hot && "accounts-nw-arc--hot",
    dimmed && "accounts-nw-arc--dim",
  );
  const onKeyDown = (event: KeyboardEvent<SVGElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onToggle();
  };
  const control = interactive
    ? {
        role: "button" as const,
        tabIndex: 0,
        "aria-pressed": pressed,
        "aria-label": label,
        onClick: onToggle,
        onKeyDown,
        onMouseEnter: () => onHover(true),
        onMouseLeave: () => onHover(false),
        onFocus: () => onHover(true),
        onBlur: () => onHover(false),
      }
    : {};

  if (arc.fullCircle) {
    return (
      <g className="accounts-nw-arc-control">
        {interactive ? (
          <circle
            cx={CX}
            cy={CY}
            r={radius}
            className="accounts-nw-arc__hit"
            fill="none"
            stroke="transparent"
            strokeWidth={HIT_STROKE}
            {...control}
          />
        ) : null}
        <circle
          cx={CX}
          cy={CY}
          r={radius}
          pathLength={1}
          className={className}
          fill="none"
          strokeWidth={strokeWidth}
          pointerEvents="none"
        />
      </g>
    );
  }

  const d = arcPath(radius, arc.start, arc.length);
  return (
    <g className="accounts-nw-arc-control">
      {interactive ? (
        <path
          d={d}
          className="accounts-nw-arc__hit"
          fill="none"
          stroke="transparent"
          strokeWidth={HIT_STROKE}
          {...control}
        />
      ) : null}
      <path
        d={d}
        pathLength={1}
        className={className}
        fill="none"
        strokeWidth={strokeWidth}
        pointerEvents="none"
      />
    </g>
  );
}
