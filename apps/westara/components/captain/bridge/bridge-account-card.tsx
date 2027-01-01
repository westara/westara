"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  type ReactNode,
  useState,
  useSyncExternalStore,
} from "react";

import { AccountTypeMark } from "@/components/captain/accounts/account-type-mark";
import {
  BridgeCashKontoMeta,
  BridgeCashKontoRow,
  BridgeCashKontoScope,
  BridgeCashKontoTail,
} from "@/components/captain/bridge/bridge-cash-konto";
import { useBridgeDisplayedWealth } from "@/components/captain/bridge/bridge-displayed-wealth";
import { FinancingLoanSheet } from "@/components/captain/bridge/bridge-financing-loan-sheet";
import { IlliquidLoanSheet } from "@/components/captain/bridge/bridge-illiquid-loan-sheet";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useCanHover } from "@/hooks/use-can-hover";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useAmountHiddenLabel } from "@/hooks/use-uebersicht-copy";
import { accountSaldoToneClass } from "@/lib/captain/accounts/account-saldo-tone-shared";
import { accountsSliceHref } from "@/lib/captain/accounts/accounts-slice-shared";
import {
  type BridgeAccountCardGroupId,
  type BridgeAccountCardModel,
  type BridgeAccountCardRow,
  type BridgeAccountSummaryId,
  bridgeAccountCardNeedsDenseRows,
  shiftBridgeAccountCardToTotal,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import {
  accountRowMatchesHighlight,
  highlightTargetForAccountRow,
  readBridgeHighlightTarget,
  subscribeBridgeHighlightTarget,
  writeBridgeHighlightTarget,
} from "@/lib/captain/bridge/bridge-highlight-shared";
import type { IlliquidLoanTip } from "@/lib/captain/bridge/bridge-illiquid-loan-tip-shared";
import type { StandaloneLoanTip } from "@/lib/captain/bridge/bridge-standalone-loan-tip-shared";
import { formatPercentPoints } from "@/lib/captain/core/formatters";
import { CAPTAIN_HOVER_PANEL_CLASS } from "@/lib/captain/core/hover-panel-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";

/**
 * One tint per card section. Investments anchors warm gold; cash stays
 * calm slate-teal so the bar reads clearly in both light and dark modes.
 */
const SECTION_MIX_COLOR: Record<BridgeAccountCardGroupId, string> = {
  cash: "color-mix(in srgb, var(--captain-alloc-cash) 38%, var(--muted-foreground))",
  investments: "color-mix(in srgb, var(--captain-gold) 72%, var(--card))",
  illiquid: "color-mix(in srgb, var(--muted-foreground) 34%, var(--card))",
  receivables: "color-mix(in srgb, #a8a29e 34%, var(--card))",
  obligations: "color-mix(in srgb, var(--captain-crimson) 32%, var(--card))",
};

type BridgeAccountCardProps = {
  model: BridgeAccountCardModel;
  /** Set on a Sachwerte type that already nets a linked Darlehen. */
  loanTips?: Partial<Record<BridgeAccountSummaryId, IlliquidLoanTip>>;
  /** Kredite behind the Finanzierung row. Absent when that line is empty. */
  financingTip?: StandaloneLoanTip | null;
  /** Household `?person=` forwarded into the loan sheet links. */
  person?: string | null;
  /**
   * Portemonnaie route and Ausgabe on the cash row. Omit on a card that
   * does not sit in the wealth chapter.
   */
  cashRow?: {
    actorUserId: string;
    walletsOnly: boolean;
    comingEnabled: boolean;
  } | null;
  /** A watch-only wallet is in the Bitcoin row: its ⓘ says where it comes from. */
  bitcoinWatchOnly?: boolean;
};

function AccountCardRowBody({
  row,
  count,
  countLabel,
  sub = null,
  amountText,
  disclose,
  loanAria,
  amountsHidden,
  announcedByHitLink = false,
  help = null,
}: {
  row: BridgeAccountCardRow;
  /** Null on Sachwerte, which are type totals without an account count. */
  count: number | null;
  countLabel: string | null;
  /** Replaces the account-count line. Used by the Portemonnaie row. */
  sub?: ReactNode;
  amountText: string;
  disclose: boolean;
  loanAria: string | null;
  amountsHidden: boolean;
  /** The row link already names the amount. Hide the visible duplicate. */
  announcedByHitLink?: boolean;
  /** An ⓘ after the name. Only on a row whose link lies beside the body. */
  help?: ReactNode;
}) {
  const countMark = count != null && count > 1 ? count : null;
  const name = (
    <span
      className={cn(
        "bridge-account-card__name",
        disclose && "bridge-account-card__loan-mark",
      )}
      aria-hidden={announcedByHitLink || undefined}
    >
      {disclose ? (
        <>
          <span>
            {row.label}
            {loanAria ? <span className="sr-only">, {loanAria}</span> : null}
          </span>
          <ChevronRight
            className="bridge-account-card__loan-chevron"
            aria-hidden
          />
        </>
      ) : (
        <span className="bridge-account-card__name-text">{row.label}</span>
      )}
      {countMark != null && countLabel ? (
        <Tooltip>
          <TooltipTrigger
            render={<span />}
            className="bridge-account-card__count"
            aria-hidden
          >
            {countMark}
          </TooltipTrigger>
          <TooltipContent variant="label" side="top" sideOffset={6}>
            {countLabel}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  );
  return (
    <>
      <AccountTypeMark
        type={row.accountType}
        label={row.label}
        cashOnHand={row.id === "cashOnHand"}
        card={row.id === "card"}
      />
      <span className="bridge-account-card__identity">
        {help ? (
          <span className="bridge-account-card__name-line">
            {name}
            {help}
          </span>
        ) : (
          name
        )}
        {sub ??
          (countLabel ? (
            <span className="bridge-account-card__sub">{countLabel}</span>
          ) : null)}
      </span>
      <span
        className={cn(
          "bridge-account-card__amount font-semibold tabular-nums",
          !amountsHidden && accountSaldoToneClass(row.value),
          amountsHidden && "text-muted-foreground",
        )}
        aria-hidden={announcedByHitLink || undefined}
      >
        {amountsHidden ? (
          <BridgePrivacyDots text={amountText} />
        ) : (
          <FormattedAmount text={amountText} />
        )}
      </span>
    </>
  );
}

/**
 * Section share on the mix bar. Tooltips never open from a tap, so this is a
 * popover: hover on a fine pointer, tap on a phone. Same panel either way.
 */
function SectionMixSegment({
  canHover,
  flex,
  color,
  ariaLabel,
  children,
}: {
  canHover: boolean;
  flex: string;
  color: string;
  ariaLabel: string;
  children: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        openOnHover={canHover}
        delay={0}
        className="bridge-account-card__mix-seg captain-focus-ring"
        style={
          {
            flex,
            "--bridge-account-mix": color,
          } as CSSProperties
        }
        aria-label={ariaLabel}
      />
      <PopoverContent
        side="top"
        sideOffset={8}
        className={CAPTAIN_HOVER_PANEL_CLASS}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Desktop hover on the section title. No icon. Touch keeps the plain label;
 * the explanation stays available to screen readers.
 */
function ObligationsTitle({ label, help }: { label: string; help: string }) {
  const canHover = useCanHover();
  const forReaders = <span className="sr-only">. {help}</span>;

  if (!canHover) {
    return (
      <>
        {label}
        {forReaders}
      </>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        className="bridge-account-card__label-help captain-focus-ring"
      >
        {label}
        {forReaders}
      </TooltipTrigger>
      <TooltipContent
        variant="panel"
        side="top"
        align="start"
        sideOffset={8}
        className="max-w-[17rem] leading-relaxed"
      >
        {help}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Type totals beside the desktop wealth card, and under the open chart on phone.
 * One line per type. A plain line opens Konten filtered to that type.
 * The Portemonnaie line opens Bargeld. A loan line opens its sheet.
 */
export function BridgeAccountCard({
  model,
  loanTips,
  financingTip = null,
  person = null,
  cashRow = null,
  bitcoinWatchOnly = false,
}: BridgeAccountCardProps) {
  const copy = useBridgeCopy();
  const tNotices = useTranslations("notices");
  const amountHiddenLabel = useAmountHiddenLabel();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const canHover = useCanHover();
  const { money, formatLocale } = useFormatBaseMoney();
  const displayed = useBridgeDisplayedWealth();
  const [openLoanId, setOpenLoanId] = useState<BridgeAccountSummaryId | null>(
    null,
  );
  const [financingOpen, setFinancingOpen] = useState(false);
  const highlightTarget = useSyncExternalStore(
    subscribeBridgeHighlightTarget,
    readBridgeHighlightTarget,
    () => null,
  );
  const shown =
    displayed == null ? model : shiftBridgeAccountCardToTotal(model, displayed);
  const countLabel = (count: number) =>
    count === 1
      ? copy.kpi.accountsCountOne(count)
      : copy.kpi.accountsCountMany(count);
  const groupLabel: Record<BridgeAccountCardGroupId, string> = {
    cash: copy.kpi.accountsCash,
    obligations: copy.kpi.accountsObligations,
    investments: copy.kpi.accountsInvestments,
    illiquid: copy.charts.sliceLabel("illiquid"),
    receivables: copy.charts.sliceLabel("receivables"),
  };
  const obligationsHint = shown.groups.some(
    (group) =>
      group.id === "obligations" && group.rows.some((row) => row.id === "loan"),
  )
    ? copy.kpi.accountsObligationsHint
    : null;
  const sections = shown.groups
    .map((group) => ({
      id: group.id,
      label: groupLabel[group.id],
      value: group.rows.reduce((sum, row) => sum + row.value, 0),
    }))
    .filter((section) => Math.abs(section.value) > 1e-8);
  const mixWeight = sections.reduce(
    (sum, section) => sum + Math.abs(section.value),
    0,
  );
  const showMix = sections.length >= 2 && mixWeight > 0;
  /**
   * The bar's legend (2026-12-21): each group heading carries its
   * share and the swatch of its segment, so the bar reads without hover.
   */
  const mixShareById = new Map(
    showMix
      ? sections.map((section) => [
          section.id,
          (Math.abs(section.value) / mixWeight) * 100,
        ])
      : [],
  );
  const openRow = openLoanId
    ? shown.groups
        .flatMap((group) => group.rows)
        .find((row) => row.id === openLoanId)
    : null;
  const openTip = openLoanId ? (loanTips?.[openLoanId] ?? null) : null;
  const financingRow =
    financingTip && financingTip.loans.length > 0
      ? (shown.groups
          .flatMap((group) => group.rows)
          .find((row) => row.id === "loan") ?? null)
      : null;
  const rowCount = shown.groups.reduce(
    (sum, group) => sum + group.rows.length,
    0,
  );
  const hasPortemonnaieRow = shown.groups.some((group) =>
    group.rows.some((row) => row.id === "cashOnHand"),
  );
  const hasCashGroup = shown.groups.some((group) => group.id === "cash");

  return (
    <section
      className={cn(
        "bridge-account-card",
        bridgeAccountCardNeedsDenseRows(rowCount) &&
          "bridge-account-card--dense",
      )}
      aria-label={copy.kpi.accountsTitle}
    >
      <BridgeCashKontoScope
        person={person}
        cashRow={cashRow}
        hasPortemonnaieRow={hasPortemonnaieRow}
      >
        <header className="bridge-account-card__head">
          <h2 className="bridge-account-card__title">
            {copy.kpi.accountsTitle}
          </h2>
          <Link
            href={withHouseholdPersonQuery("/accounts", person)}
            className="bridge-account-card__all"
          >
            {copy.kpi.accountsAll}
          </Link>
        </header>
        {showMix ? (
          <div className="bridge-account-card__mix">
            {sections.map((section) => {
              const share = (Math.abs(section.value) / mixWeight) * 100;
              const color = SECTION_MIX_COLOR[section.id];
              const pctText = formatPercentPoints(share, formatLocale);
              const valueText = money(section.value);
              const sectionLabel =
                section.id === "obligations" && obligationsHint
                  ? `${section.label} · ${obligationsHint}`
                  : section.label;
              // Eye on: the segment name keeps the share, never the amount.
              const tip = amountsHidden
                ? `${sectionLabel} · ${pctText}`
                : `${sectionLabel} · ${pctText} · ${valueText}`;
              return (
                <SectionMixSegment
                  key={section.id}
                  canHover={canHover}
                  flex={`${Math.abs(section.value)} 1 0`}
                  color={color}
                  ariaLabel={tip}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: color }}
                      aria-hidden
                    />
                    <span className="font-medium">
                      {section.label}
                      {section.id === "obligations" && obligationsHint ? (
                        <span className="mt-0.5 block font-normal text-muted-foreground captain-type-meta">
                          {obligationsHint}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span className="flex items-baseline justify-between gap-4">
                    {amountsHidden ? (
                      <BridgePrivacyDots text={valueText} />
                    ) : (
                      <FormattedAmount
                        text={valueText}
                        announce={false}
                        className="text-sm font-semibold"
                      />
                    )}
                    {amountsHidden ? (
                      <BridgePrivacyDots
                        text={pctText}
                        dots="•••"
                        className="text-muted-foreground"
                      />
                    ) : (
                      <FormattedAmount
                        text={pctText}
                        announce={false}
                        className="text-sm font-semibold text-muted-foreground"
                      />
                    )}
                  </span>
                </SectionMixSegment>
              );
            })}
          </div>
        ) : null}
        {shown.groups.map((group) => (
          <div key={group.id} className="bridge-account-card__group">
            <p className="bridge-account-card__label">
              {mixShareById.has(group.id) ? (
                <span
                  className="bridge-account-card__label-swatch"
                  style={{ background: SECTION_MIX_COLOR[group.id] }}
                  aria-hidden
                />
              ) : null}
              {group.id === "obligations" && obligationsHint ? (
                <ObligationsTitle
                  label={groupLabel[group.id]}
                  help={copy.kpi.accountsObligationsHelp}
                />
              ) : (
                groupLabel[group.id]
              )}
              {mixShareById.has(group.id) ? (
                <span className="bridge-account-card__label-share">
                  {formatPercentPoints(
                    mixShareById.get(group.id) ?? 0,
                    formatLocale,
                    0,
                  )}
                </span>
              ) : null}
            </p>
            <ul className="bridge-account-card__list">
              {group.rows.map((row) => {
                const tip =
                  group.id === "illiquid" ? (loanTips?.[row.id] ?? null) : null;
                const financing =
                  row.id === "loan" &&
                  financingTip != null &&
                  financingTip.loans.length > 0;
                const cashLine = row.id === "cashOnHand" && cashRow != null;
                const opensAccounts =
                  !cashLine && tip == null && !financing && !row.remainder;
                const helped =
                  opensAccounts && bitcoinWatchOnly && row.id === "bitcoin";
                const rowTarget = highlightTargetForAccountRow(row.id);
                const rowCrossActive = accountRowMatchesHighlight(
                  row.id,
                  highlightTarget,
                );
                const rowMinor =
                  Math.abs(shown.net) > 0 &&
                  Math.abs(row.value) / Math.abs(shown.net) < 0.01;
                const hoverHandlers = rowTarget
                  ? {
                      onPointerEnter: () =>
                        writeBridgeHighlightTarget(rowTarget),
                      onPointerLeave: () => {
                        if (readBridgeHighlightTarget() === rowTarget) {
                          writeBridgeHighlightTarget(null);
                        }
                      },
                      onFocus: () => writeBridgeHighlightTarget(rowTarget),
                      onBlur: () => {
                        if (readBridgeHighlightTarget() === rowTarget) {
                          writeBridgeHighlightTarget(null);
                        }
                      },
                    }
                  : undefined;
                const body = (
                  <AccountCardRowBody
                    row={row}
                    count={group.id === "illiquid" ? null : row.count}
                    countLabel={
                      cashLine || group.id === "illiquid"
                        ? null
                        : countLabel(row.count)
                    }
                    sub={
                      cashLine ? (
                        <BridgeCashKontoMeta rowValue={row.value} />
                      ) : null
                    }
                    amountText={money(row.value)}
                    disclose={
                      tip != null || financing || cashLine || opensAccounts
                    }
                    loanAria={
                      financing
                        ? copy.kpi.accountsObligations
                        : tip
                          ? copy.kpi.illiquidLoanAria
                          : null
                    }
                    amountsHidden={amountsHidden}
                    announcedByHitLink={cashLine || helped}
                    help={
                      helped ? (
                        <CaptainInfoTip
                          text={tNotices("btc.sentence")}
                          ariaLabel={tNotices("btc.title")}
                          className="bridge-account-card__help"
                        />
                      ) : null
                    }
                  />
                );
                if (cashLine) {
                  return (
                    <BridgeCashKontoRow
                      key={row.id}
                      rowValue={row.value}
                      minor={rowMinor}
                      crossActive={rowCrossActive}
                      onPointerEnter={hoverHandlers?.onPointerEnter}
                      onPointerLeave={hoverHandlers?.onPointerLeave}
                      onFocus={hoverHandlers?.onFocus}
                      onBlur={hoverHandlers?.onBlur}
                    >
                      {body}
                    </BridgeCashKontoRow>
                  );
                }
                if (helped) {
                  return (
                    <li
                      key={row.id}
                      className="bridge-account-card__row bridge-account-card__row--help"
                      data-minor={rowMinor ? "1" : undefined}
                      data-cross-active={rowCrossActive ? "1" : undefined}
                      {...hoverHandlers}
                    >
                      <Link
                        href={accountsSliceHref(row.id, person)}
                        className="bridge-account-card__help-hit captain-focus-ring"
                        aria-label={`${row.label}, ${countLabel(row.count)}, ${
                          amountsHidden ? amountHiddenLabel : money(row.value)
                        }`}
                        data-account-slice={row.id}
                      />
                      <div className="bridge-account-card__help-grid">
                        {body}
                      </div>
                    </li>
                  );
                }
                if (opensAccounts) {
                  return (
                    <li
                      key={row.id}
                      className="bridge-account-card__row bridge-account-card__row--link"
                      data-minor={rowMinor ? "1" : undefined}
                      data-cross-active={rowCrossActive ? "1" : undefined}
                      {...hoverHandlers}
                    >
                      <Link
                        href={accountsSliceHref(row.id, person)}
                        className="bridge-account-card__row-link captain-focus-ring"
                        data-account-slice={row.id}
                      >
                        {body}
                      </Link>
                    </li>
                  );
                }
                return (
                  <li
                    key={row.id}
                    className="bridge-account-card__row bridge-account-card__row--loan"
                  >
                    <button
                      type="button"
                      className="bridge-account-card__loan-tip captain-focus-ring"
                      data-illiquid-loan={tip ? row.id : undefined}
                      data-financing-loan={financing ? "" : undefined}
                      aria-haspopup="dialog"
                      aria-expanded={
                        financing ? financingOpen : openLoanId === row.id
                      }
                      onClick={() => {
                        if (financing) setFinancingOpen(true);
                        else setOpenLoanId(row.id);
                      }}
                    >
                      {body}
                    </button>
                  </li>
                );
              })}
            </ul>
            {group.id === "cash" ? <BridgeCashKontoTail /> : null}
          </div>
        ))}
        {hasCashGroup ? null : <BridgeCashKontoTail />}
        <footer className="bridge-account-card__foot">
          <span>{copy.kpi.accountsNet}</span>
          <span
            className={cn(
              "bridge-account-card__net font-semibold tabular-nums",
              !amountsHidden &&
                shown.net < 0 &&
                "bridge-account-card__net--down",
              amountsHidden && "text-muted-foreground",
            )}
          >
            {amountsHidden ? (
              <BridgePrivacyDots text={money(shown.net)} dots="••••••" />
            ) : (
              <FormattedAmount text={money(shown.net)} />
            )}
          </span>
        </footer>
        <IlliquidLoanSheet
          open={openTip != null && openRow != null}
          onOpenChange={(next) => {
            if (!next) setOpenLoanId(null);
          }}
          label={openRow?.label ?? ""}
          total={openRow?.value ?? 0}
          tip={openTip}
          person={person}
        />
        <FinancingLoanSheet
          open={financingOpen && financingRow != null}
          onOpenChange={setFinancingOpen}
          label={financingRow?.label ?? ""}
          total={financingRow?.value ?? 0}
          tip={financingTip}
          person={person}
        />
      </BridgeCashKontoScope>
    </section>
  );
}
