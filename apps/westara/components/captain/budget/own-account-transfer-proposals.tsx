"use client";

import { ArrowLeftRight } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import {
  BudgetRulesReviewRow,
  REVIEW_ROW_ACTION_PRIMARY,
  REVIEW_ROW_TILE,
  useReviewActionLabel,
} from "@/components/captain/budget/budget-rules-review-block";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { BudgetRuleApplyChange } from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import type {
  OwnTransferProposalCard,
  OwnTransferProposalLine,
} from "@/lib/captain/budget/own-account-transfer-proposal-shared";
import { formatDate, formatEur } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type ListResponse = { groups: OwnTransferProposalCard[] };

type DetailResponse = OwnTransferProposalCard & {
  lines: OwnTransferProposalLine[];
};

type AcceptResponse = {
  applied: number;
  remaining: number;
  changes: BudgetRuleApplyChange[];
};

type OwnAccountTransferProposalsProps = {
  onApplied: (changes: BudgetRuleApplyChange[]) => void;
  onChanged: () => void;
  /** Open pairs, for the shared "To review" total. */
  /** null until the first answer, so "To review" can hold its space. */
  onCountChange: (count: number | null) => void;
};

function withPerson(path: string, person: string | null): string {
  if (!person) return path;
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}${HOUSEHOLD_PERSON_QUERY}=${encodeURIComponent(person)}`;
}

function linesDomId(pairKey: string): string {
  return `own-transfer-lines-${pairKey.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

function OwnTransferProposalRow({
  group,
  pending,
  open,
  lines,
  onAccept,
  onDismiss,
  onToggle,
}: {
  group: OwnTransferProposalCard;
  pending: "accept" | "dismiss" | "view" | null;
  open: boolean;
  lines: OwnTransferProposalLine[] | undefined;
  onAccept: () => void;
  onDismiss: () => void;
  onToggle: () => void;
}) {
  const t = useTranslations("budget.autopilot.ownTransfers");
  const review = useTranslations("budget.autopilot.review");
  const actionLabel = useReviewActionLabel();
  const budgetCopy = useBudgetCopy();
  const formatLocale = useFormatLocale();
  const accountDisplayName = useAccountDisplayName();
  const fromName = accountDisplayName(group.fromAccountName);
  const toName = accountDisplayName(group.toAccountName);
  const linesId = linesDomId(group.pairKey);
  const target = formatMessage(review.raw("pairTarget"), {
    from: fromName,
    to: toName,
  });

  return (
    <BudgetRulesReviewRow
      tile={
        <span className={REVIEW_ROW_TILE} aria-hidden>
          <ArrowLeftRight className="size-4" />
        </span>
      }
      title={
        <>
          <span className="font-medium">{fromName}</span>
          <span className="px-1 font-normal text-muted-foreground" aria-hidden>
            →
          </span>
          <span className="sr-only">{t("toPrefix")} </span>
          <span className="font-medium">{toName}</span>
        </>
      }
      data-testid="own-transfer-proposals"
      meta={review("transferMeta", { count: group.count })}
      primary={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={REVIEW_ROW_ACTION_PRIMARY}
          disabled={pending != null}
          aria-label={
            pending === "accept"
              ? t("working")
              : actionLabel(t("accept"), target)
          }
          onClick={onAccept}
        >
          {pending === "accept" ? t("working") : t("accept")}
        </Button>
      }
      menuLabel={actionLabel(review("more"), target)}
      menu={[
        {
          label: open ? t("lessAria") : t("viewAria"),
          onSelect: onToggle,
          disabled: pending != null,
        },
        {
          label: review("notNow"),
          note: review("notNowHint"),
          onSelect: onDismiss,
          disabled: pending != null,
        },
      ]}
    >
      {open && lines && lines.length > 0 ? (
        <ul id={linesId} className="mt-2 ms-11 border-t border-border/30">
          {lines.map((line) => (
            <li
              key={line.id}
              className="flex items-baseline justify-between gap-3 border-b border-border/25 py-2 last:border-b-0"
            >
              <div className="min-w-0">
                <p className="text-base text-foreground md:text-sm">
                  <FormattedDate text={formatDate(line.date, formatLocale)} />
                </p>
                <p className="captain-type-meta truncate text-muted-foreground">
                  {accountDisplayName(line.accountName)}
                  {" · "}
                  {budgetCopy.categoryLabel(line.category)}
                </p>
              </div>
              <FormattedAmount
                text={formatEur(line.amount, false, formatLocale)}
                className="shrink-0 text-base md:text-sm"
              />
            </li>
          ))}
        </ul>
      ) : null}
      {open && !lines && pending === "view" ? (
        <p className="mt-2 ms-11 captain-type-meta text-muted-foreground">
          {t("working")}
        </p>
      ) : null}
    </BudgetRulesReviewRow>
  );
}

/**
 * Possible own-account transfer rows inside the Rules page "To review"
 * panel. Marking relabels existing bookings; it creates no rule.
 */
export function OwnAccountTransferProposals({
  onApplied,
  onChanged,
  onCountChange,
}: OwnAccountTransferProposalsProps) {
  const t = useTranslations("budget.autopilot.ownTransfers");
  const searchParams = useSearchParams();
  const person = searchParams.get(HOUSEHOLD_PERSON_QUERY);
  const [groups, setGroups] = useState<OwnTransferProposalCard[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [linesByPair, setLinesByPair] = useState<
    Record<string, OwnTransferProposalLine[]>
  >({});
  const [pending, setPending] = useState<{
    key: string;
    action: "accept" | "dismiss" | "view";
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const generation = reloadToken;
    void captainFetchJson<ListResponse>(
      withPerson("/api/budget/own-transfers", person),
    )
      .then((data) => {
        if (cancelled || generation !== reloadToken) return;
        setGroups(data.groups ?? []);
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled || generation !== reloadToken) return;
        setGroups([]);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [person, reloadToken]);

  useEffect(() => {
    onCountChange(loaded ? groups.length : null);
  }, [groups.length, loaded, onCountChange]);

  if (groups.length === 0) return null;

  async function reload() {
    setOpenKey(null);
    setLinesByPair({});
    setReloadToken((token) => token + 1);
  }

  async function viewPair(pairKey: string) {
    if (openKey === pairKey) {
      setOpenKey(null);
      return;
    }
    setOpenKey(pairKey);
    if (linesByPair[pairKey]) return;
    setPending({ key: pairKey, action: "view" });
    try {
      const detail = await captainFetchJson<DetailResponse>(
        withPerson(
          `/api/budget/own-transfers?pair=${encodeURIComponent(pairKey)}`,
          person,
        ),
      );
      setLinesByPair((current) => ({ ...current, [pairKey]: detail.lines }));
    } catch {
      toast.error(t("failed"));
      setOpenKey(null);
    } finally {
      setPending(null);
    }
  }

  async function postPair(pairKey: string, action: "accept" | "dismiss") {
    setPending({ key: pairKey, action });
    try {
      if (action === "dismiss") {
        await captainFetchJson(
          withPerson("/api/budget/own-transfers", person),
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ pairKey, action }),
          },
        );
        toast.success(t("dismissed"));
        await reload();
        return;
      }
      const result = await captainFetchJson<AcceptResponse>(
        withPerson("/api/budget/own-transfers", person),
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ pairKey, action: "accept" }),
        },
      );
      if (result.changes.length > 0) onApplied(result.changes);
      onChanged();
      toast.success(
        result.applied === 1
          ? t("acceptedOne")
          : formatMessage(t.raw("accepted"), { count: result.applied }),
      );
      await reload();
    } catch {
      toast.error(t("failed"));
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      {groups.map((group) => (
        <OwnTransferProposalRow
          key={group.pairKey}
          group={group}
          pending={pending?.key === group.pairKey ? pending.action : null}
          open={openKey === group.pairKey}
          lines={linesByPair[group.pairKey]}
          onAccept={() => void postPair(group.pairKey, "accept")}
          onDismiss={() => void postPair(group.pairKey, "dismiss")}
          onToggle={() => void viewPair(group.pairKey)}
        />
      ))}
    </>
  );
}
