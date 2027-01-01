"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useSyncExternalStore } from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  firstNetWorthSnapshotRecord,
  getFirstNetWorthServerSnapshot,
  readFirstNetWorthSnapshot,
  subscribeFirstNetWorthRecord,
  writeFirstNetWorthRecord,
} from "@/lib/captain/bridge/first-net-worth-client-shared";
import {
  type FirstNetWorthFacts,
  resolveFirstNetWorthCardPhase,
} from "@/lib/captain/bridge/first-net-worth-progress-shared";
import { formatMoney } from "@/lib/captain/core/formatters";

type FirstNetWorthProgressCardProps = {
  facts: FirstNetWorthFacts;
  /** Under the total: the account it leaves out, or the day it stands for. */
  note?: ReactNode;
  /**
   * Haushalt: one line that opens Vermögen. Null on Vermögen itself, where the
   * wealth card marks the moment (FirstNetWorthMoment).
   */
  href?: string | null;
};

/**
 * Remembers that a captain started without a total, so the first one can be
 * marked. Haushalt then points to it; Vermögen shows it.
 */
export function FirstNetWorthProgressCard({
  facts,
  note = null,
  href = null,
}: FirstNetWorthProgressCardProps) {
  const t = useTranslations("familyWealth");
  const formatLocale = useFormatLocale();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const snapshot = useSyncExternalStore(
    subscribeFirstNetWorthRecord,
    readFirstNetWorthSnapshot,
    getFirstNetWorthServerSnapshot,
  );
  const { scoped, record } = firstNetWorthSnapshotRecord(snapshot);
  const phase = resolveFirstNetWorthCardPhase(facts, record);

  useEffect(() => {
    if (phase === "progress" && record === "none" && scoped) {
      writeFirstNetWorthRecord("active");
    }
  }, [phase, record, scoped]);

  if (phase !== "celebrate" || !href || facts.total == null) return null;

  const amount = formatMoney(facts.total, facts.currency, true, formatLocale);
  return (
    <section
      className="bridge-dashboard-card relative flex items-center gap-3 hover:bg-muted/30"
      aria-labelledby="first-net-worth-heading"
      data-testid="first-net-worth-progress"
      data-phase="line"
    >
      <div className="min-w-0 flex-1">
        <h2
          id="first-net-worth-heading"
          className="text-[0.875rem] text-muted-foreground"
        >
          {/* The link covers the card; the note may hold a button. */}
          <Link
            href={href}
            className="captain-focus-ring rounded-sm after:absolute after:inset-0"
          >
            {t("firstNetWorthCelebrateTitle")}
          </Link>
        </h2>
        <p
          className="mt-0.5 font-mono text-[1.75rem] leading-tight font-semibold tracking-tight text-foreground tabular-nums"
          data-testid="first-net-worth-total"
        >
          {amountsHidden ? (
            <BridgePrivacyDots text={amount} />
          ) : (
            <FormattedAmount text={amount} zero="figure" />
          )}
        </p>
        <div className="[&_button]:relative [&_button]:z-1">{note}</div>
      </div>
      <ChevronRight
        className="size-5 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </section>
  );
}
