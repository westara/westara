"use client";

import { ChartBarBig, LayoutList } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type CSSProperties, useId, useSyncExternalStore } from "react";

import { BridgeInstrumentModeToggle } from "@/components/captain/bridge/bridge-instrument-mode-toggle";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useMaxWidth } from "@/hooks/use-min-width";
import {
  BRIDGE_CATEGORY_UNASSIGNED,
  BRIDGE_CATEGORY_VIEW_DEFAULT,
  type BridgeCategoryViewMode,
  type BridgeCategoryWatch,
  readBridgeCategoryViewMode,
  subscribeBridgeCategoryViewMode,
  writeBridgeCategoryViewMode,
} from "@/lib/captain/bridge/bridge-category-plan-shared";
import {
  householdCategoryMatchesHighlight,
  readBridgeHouseholdCategoryHighlight,
  resolveHouseholdTachoCategoryTint,
  subscribeBridgeHouseholdCategoryHighlight,
  writeBridgeHouseholdCategoryHighlight,
} from "@/lib/captain/bridge/bridge-household-highlight-shared";
import { formatMessage } from "@/lib/i18n/message-format";

/**
 * Haushalt dashboard „Kategorien“ as „Wo es klemmt“ (2026-12-21,
 * mockup G). The table first: spending without a category is one action
 * line, only what is over plan gets a row (Ist, Plan, a gold chip), and
 * everything within plan is one line with its room in green. The header
 * toggle shows the same month as one deviation chart around the plan:
 * gold to the right for overspend, green to the left for room. Each row
 * opens that category's bookings. Hidden amounts hide figures and bars.
 */
export function BridgeCategoryPlanCard({
  watch,
  categoryLabel,
  rowHref,
  planHref,
  amountsHidden,
}: {
  watch: BridgeCategoryWatch;
  categoryLabel: (category: string) => string;
  rowHref: (category: string) => string;
  planHref: string;
  amountsHidden: boolean;
}) {
  const headingId = useId();
  const charts = useBridgeCopy().charts;
  const tCommon = useTranslations("common");
  const { money } = useFormatBaseMoney();
  const isPhone = useMaxWidth(639);
  const view = useSyncExternalStore(
    subscribeBridgeCategoryViewMode,
    readBridgeCategoryViewMode,
    () => BRIDGE_CATEGORY_VIEW_DEFAULT,
  );
  const hoveredCategoryKey = useSyncExternalStore(
    subscribeBridgeHouseholdCategoryHighlight,
    readBridgeHouseholdCategoryHighlight,
    () => null,
  );
  const amount = (value: number) =>
    amountsHidden ? (
      <BridgePrivacyDots text={money(value)} />
    ) : (
      <FormattedAmount text={money(value)} />
    );

  const summary =
    watch.withinCount > 0
      ? watch.overCount > 0
        ? charts.categoriesWithinLine(
            watch.withinCount,
            money(watch.withinRoom),
          )
        : charts.categoriesAllWithin(watch.withinCount, money(watch.withinRoom))
      : null;

  return (
    <section
      className="bridge-category-plan bridge-category-watch"
      aria-labelledby={headingId}
      data-bridge-category-plan=""
      data-view={view}
    >
      <div className="bridge-category-plan__head">
        <h3 className="bridge-dash-title bridge-hh-title-help" id={headingId}>
          {charts.categoriesTitle}
          <CaptainHelpInfotip
            ariaLabel={formatMessage(tCommon.raw("aboutLabel") as string, {
              label: charts.categoriesTitle,
            })}
            help={charts.categoriesHelp}
            side="bottom"
            align="start"
            triggerClassName="bridge-hh-help captain-touch"
            iconClassName="size-3.5"
            contentClassName="max-w-[17rem]"
          />
        </h3>
        {watch.overCount > 0 ? (
          <span className="bridge-category-watch__count">
            {charts.categoriesOverCount(watch.overCount)}
          </span>
        ) : null}
        <div className="bridge-category-watch__mode">
          <BridgeInstrumentModeToggle<BridgeCategoryViewMode>
            ariaLabel={charts.categoriesViewAria}
            value={view}
            onChange={writeBridgeCategoryViewMode}
            options={[
              {
                id: "table",
                label: charts.categoriesViewTable,
                icon: isPhone ? LayoutList : undefined,
              },
              {
                id: "deviation",
                label: charts.categoriesViewDeviation,
                icon: isPhone ? ChartBarBig : undefined,
              },
            ]}
          />
        </div>
      </div>

      {watch.unassigned ? (
        <BridgeCategoryUnassignedLine
          actual={watch.unassigned.actual}
          href={rowHref(BRIDGE_CATEGORY_UNASSIGNED)}
          amountsHidden={amountsHidden}
        />
      ) : null}

      {view === "deviation" ? (
        <ul className="bridge-category-watch__deviation">
          {watch.deviation.rows.map((row) => {
            const label = categoryLabel(row.category);
            const over = row.overBy > 0;
            const width =
              watch.deviation.scale > 0
                ? ((over ? row.overBy : row.room) / watch.deviation.scale) * 46
                : 0;
            const valueText = over
              ? `+${money(row.overBy)}`
              : charts.categoriesLeft(money(row.room));
            /** The column shows the bare amount; side and colour say which. */
            const shownValue = over ? `+${money(row.overBy)}` : money(row.room);
            return (
              <li key={row.category}>
                <Link
                  href={rowHref(row.category)}
                  className="bridge-category-watch__dev-row captain-focus-ring"
                  data-side={over ? "over" : "room"}
                  aria-label={amountsHidden ? label : `${label}: ${valueText}`}
                >
                  <span className="bridge-category-watch__name">{label}</span>
                  <span className="bridge-category-watch__axis" aria-hidden>
                    {amountsHidden ? null : (
                      <span
                        className="bridge-category-watch__dev-bar"
                        style={{ inlineSize: `${width}%` }}
                      />
                    )}
                  </span>
                  {/* Its own column (2026-12-22): beside a long bar the
                      amount ran past the card edge on a phone. */}
                  {amountsHidden ? null : (
                    <span
                      className="bridge-category-watch__dev-value"
                      aria-hidden
                    >
                      {shownValue}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
          <li className="bridge-category-watch__dev-scale" aria-hidden>
            <span />
            <span>
              <span>{charts.categoriesDeviationRoom}</span>
              <span>{charts.categoriesKeyPlan}</span>
              <span>{charts.categoriesDeviationOver}</span>
            </span>
          </li>
        </ul>
      ) : watch.over.length > 0 ? (
        <div className="bridge-category-watch__table">
          {/* Column names for the eye; each row link speaks its own. */}
          <div
            className="bridge-category-watch__row bridge-category-watch__row--head"
            aria-hidden="true"
          >
            <span>{charts.categoriesColOver}</span>
            <span>{charts.categoriesColActual}</span>
            <span>{charts.categoriesColPlan}</span>
            <span>{charts.categoriesColDiff}</span>
          </div>
          <ul className="bridge-category-watch__rows">
            {watch.over.map((row) => {
              const label = categoryLabel(row.category);
              const planText =
                row.planned > 0 ? money(row.planned) : charts.categoriesNoPlan;
              // Without a plan: „Bargeld: Ausgaben ohne Plan, 59,30 €“.
              const spoken = amountsHidden
                ? label
                : row.planned > 0
                  ? charts.categoriesRowOverSpoken(
                      label,
                      money(row.actual),
                      planText,
                      money(row.overBy),
                    )
                  : `${charts.categoriesRowNoPlanAria(label)}, ${money(row.actual)}`;
              const isCrossActive = householdCategoryMatchesHighlight(
                row.category,
                hoveredCategoryKey,
              );
              const isNotableOverrun =
                row.overBy >= 100 ||
                (row.planned > 0 && row.overBy / row.planned >= 0.35);
              return (
                <li key={row.category}>
                  <Link
                    href={rowHref(row.category)}
                    className="bridge-category-watch__row captain-focus-ring"
                    aria-label={spoken}
                    data-cross-active={isCrossActive ? "1" : undefined}
                    onPointerEnter={() =>
                      writeBridgeHouseholdCategoryHighlight(row.category)
                    }
                    onPointerLeave={() => {
                      if (
                        householdCategoryMatchesHighlight(
                          row.category,
                          readBridgeHouseholdCategoryHighlight(),
                        )
                      ) {
                        writeBridgeHouseholdCategoryHighlight(null);
                      }
                    }}
                    onFocus={() =>
                      writeBridgeHouseholdCategoryHighlight(row.category)
                    }
                    onBlur={() => {
                      if (
                        householdCategoryMatchesHighlight(
                          row.category,
                          readBridgeHouseholdCategoryHighlight(),
                        )
                      ) {
                        writeBridgeHouseholdCategoryHighlight(null);
                      }
                    }}
                  >
                    <span className="bridge-category-watch__name">
                      <span
                        className="bridge-category-watch__dot"
                        style={
                          isCrossActive
                            ? ({
                                backgroundColor:
                                  resolveHouseholdTachoCategoryTint(
                                    row.category,
                                  ),
                              } as CSSProperties)
                            : undefined
                        }
                        aria-hidden
                      />
                      <span className="bridge-category-watch__name-text">
                        {label}
                      </span>
                    </span>
                    <span className="bridge-category-watch__ist">
                      {amount(row.actual)}
                    </span>
                    <span className="bridge-category-watch__plan">
                      {row.planned > 0 ? amount(row.planned) : planText}
                    </span>
                    <span>
                      {amountsHidden ? (
                        <BridgePrivacyDots />
                      ) : (
                        <span
                          className="bridge-category-watch__chip"
                          data-notable={isNotableOverrun ? "1" : undefined}
                        >
                          +<FormattedAmount text={money(row.overBy)} />
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {watch.overMore > 0 ? (
            <p className="bridge-category-watch__more">
              {charts.categoriesOverMore(watch.overMore)}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="bridge-category-watch__summary">
        {summary ? (
          <span>
            {amountsHidden ? (
              <BridgePrivacyDots text={summary} />
            ) : (
              <SummaryWithRoom text={summary} room={money(watch.withinRoom)} />
            )}
          </span>
        ) : (
          <span />
        )}
        <Link
          href={planHref}
          className="bridge-recent-activity-link bridge-recent-activity-link--all captain-focus-ring"
        >
          {charts.cashflowPlanCta} ›
        </Link>
      </div>
    </section>
  );
}

/** „… zusammen noch 640 € Luft“: the room amount in green, the rest quiet. */
function SummaryWithRoom({ text, room }: { text: string; room: string }) {
  const at = text.indexOf(room);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className="bridge-category-watch__room">
        <FormattedAmount text={room} />
      </span>
      {text.slice(at + room.length)}
    </>
  );
}

/** Spending without a category is one action line, with or without a plan. */
export function BridgeCategoryUnassignedLine({
  actual,
  href,
  amountsHidden,
}: {
  actual: number;
  href: string;
  amountsHidden: boolean;
}) {
  const charts = useBridgeCopy().charts;
  const { money } = useFormatBaseMoney();
  return (
    <Link
      href={href}
      className="bridge-category-watch__todo captain-focus-ring"
      data-bridge-category-unassigned=""
    >
      <span className="bridge-category-watch__todo-icon" aria-hidden>
        ?
      </span>
      <span className="bridge-category-watch__todo-text">
        {amountsHidden ? (
          <BridgePrivacyDots text={money(actual)} />
        ) : (
          <FormattedAmount
            text={money(actual)}
            className="bridge-category-watch__todo-amount"
          />
        )}{" "}
        {charts.categoriesUnassignedRest}
      </span>
      <span className="bridge-category-watch__todo-link">
        {charts.categoriesAssign} ›
      </span>
    </Link>
  );
}
