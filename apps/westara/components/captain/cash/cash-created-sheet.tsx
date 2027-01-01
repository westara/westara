"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import {
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CashFormSheet } from "@/components/captain/cash/cash-form-sheet";
import { CashLedgerSheet } from "@/components/captain/cash/cash-ledger-sheet";
import { CashSpendSheet } from "@/components/captain/cash/cash-spend-sheet";
import { Illustration } from "@/components/captain/illustration";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { formatCashCardFullDate } from "@/lib/captain/bridge/bridge-cash-card-state-shared";
import type { CashArrivalEntry } from "@/lib/captain/budget/budget-cash-tape-shared";
import {
  type CashOverviewClient,
  type CashWalletUndoClient,
  getCashOverviewClient,
  getCashTapeClient,
  undoCashWalletClient,
} from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

export type CashCreatedWallet = {
  /** Known when an account became the wallet. Else the member's own tin. */
  accountId: string | null;
  /** Only a wallet made from a withdrawal can be taken back in one step. */
  undo: CashWalletUndoClient | null;
};

type CashCreatedSheetProps = {
  created: CashCreatedWallet;
  actorUserId?: string;
  person: string | null;
  onOpenChange: (open: boolean) => void;
  /** The wallet or its balance changed behind this sheet. */
  onChanged: () => Promise<void> | void;
};

type Loaded = {
  wallet: CashOverviewClient["wallets"][number];
  opening: CashArrivalEntry | null;
  suggestions: readonly string[];
};

/** The new wallet with its opening balance, read once and again on request. */
function useCreatedWallet(
  accountId: string | null,
  actorUserId: string | undefined,
  person: string | null,
) {
  const [data, setData] = useState<Loaded | null>(null);

  const load = useCallback(async (): Promise<Loaded | null> => {
    const [overview, tape] = await Promise.all([
      getCashOverviewClient(person),
      getCashTapeClient(person).catch(() => []),
    ]);
    const wallet =
      overview.wallets.find((row) => row.id === accountId) ??
      overview.wallets.find((row) => row.userId === actorUserId) ??
      overview.wallets[0];
    if (!wallet) return null;
    return {
      wallet,
      opening: tape.find((entry) => entry.origin === "opening") ?? null,
      suggestions: overview.suggestions,
    };
  }, [person, accountId, actorUserId]);

  useEffect(() => {
    let alive = true;
    load()
      .then((next) => {
        if (alive) setData(next);
      })
      // The wallet exists. Without figures the sheet still confirms it.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [load]);

  const reload = async () => {
    const next = await load().catch(() => null);
    if (next) setData(next);
  };
  return { data, reload };
}

/** The wallet that was just made, in what the captain can check at a glance. */
export function CashCreatedSheet({
  created,
  actorUserId,
  person,
  onOpenChange,
  onChanged,
}: CashCreatedSheetProps) {
  const t = useTranslations("cash");
  const { data, reload } = useCreatedWallet(
    created.accountId,
    actorUserId,
    person,
  );
  const [step, setStep] = useState<"summary" | "opening" | "spend">("summary");
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    await reload();
    await onChanged();
  };

  const undo = () => {
    const token = created.undo;
    if (!token) return;
    void withBusy(setBusy, async () => {
      try {
        await undoCashWalletClient(token, person);
      } catch {
        toast.error(t("toast.error"));
        return;
      }
      onOpenChange(false);
      await onChanged();
    });
  };

  const balance = data?.wallet.balance ?? 0;
  const needsOpening = data != null && !data.opening && balance <= 0;
  const canSpend = data != null && balance > 0;

  if (step === "opening" && data) {
    return (
      <CashLedgerSheet
        mode={{ kind: "add" }}
        walletAccountId={data.wallet.id}
        person={person}
        stand={balance}
        onOpenChange={(open) => {
          if (!open) setStep("summary");
        }}
        onSaved={refresh}
      />
    );
  }
  if (step === "spend" && data) {
    return (
      <CashSpendSheet
        stand={balance}
        person={person}
        recentCategories={data.suggestions}
        onOpenChange={(open) => {
          if (!open) onOpenChange(false);
        }}
        onSaved={onChanged}
      />
    );
  }

  return (
    <CashFormSheet
      open
      onOpenChange={onOpenChange}
      aria-label={t("toast.created")}
      closeLabel={t("aria.closeSheet")}
      data-cash-created-sheet
    >
      <BudgetSheetHeader title={t("toast.created")} />
      <BudgetSheetBody>
        <div className="flex flex-col gap-4">
          <Illustration name="no-cash" className="max-w-36" />
          <p className="text-center text-sm text-pretty text-muted-foreground">
            {t(needsOpening ? "created.hintEmpty" : "created.hintReady")}
          </p>
          {data ? <CreatedFacts data={data} /> : null}
        </div>
      </BudgetSheetBody>
      <BudgetSheetFooter className="gap-3">
        <CreatedActions
          person={person}
          next={needsOpening ? "opening" : canSpend ? "spend" : null}
          onNext={setStep}
        />
        {created.undo ? (
          <button
            type="button"
            className="bridge-cash-line__link captain-touch captain-focus-ring self-center"
            onClick={undo}
            disabled={busy}
            data-cash-created-undo
          >
            {t("actions.undo")}
          </button>
        ) : null}
      </BudgetSheetFooter>
    </CashFormSheet>
  );
}

/** Open the wallet, and the one step that makes sense next. */
function CreatedActions({
  person,
  next,
  onNext,
}: {
  person: string | null;
  next: "opening" | "spend" | null;
  onNext: (step: "opening" | "spend") => void;
}) {
  const t = useTranslations("cash");
  return (
    <CaptainDecisionRow>
      <Button
        variant={next ? "outline" : "gold"}
        className="captain-touch min-h-11"
        render={<Link href={withHouseholdPersonQuery("/cash", person)} />}
      >
        {t("created.open")}
      </Button>
      {next ? (
        <Button
          type="button"
          variant="gold"
          className="captain-touch min-h-11"
          onClick={() => onNext(next)}
        >
          {t(next === "opening" ? "opening.add" : "created.firstExpense")}
        </Button>
      ) : null}
    </CaptainDecisionRow>
  );
}

/** Name, opening balance and what is in the wallet now. */
function CreatedFacts({ data: { wallet, opening } }: { data: Loaded }) {
  const t = useTranslations("cash");
  const { money, formatLocale } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const figure = (value: number): ReactNode =>
    amountsHidden ? (
      <BridgePrivacyDots text={money(value)} />
    ) : (
      <FormattedNumericText text={money(value)} zero="figure" />
    );
  return (
    <dl className="cash-surface divide-y divide-border/60 px-4">
      <CreatedRow label={t("created.name")}>{wallet.name}</CreatedRow>
      {opening ? (
        <CreatedRow label={t("history.opening")}>
          {figure(opening.signed)}
          <span className="block captain-type-meta font-normal text-muted-foreground">
            {formatCashCardFullDate(opening.date, formatLocale)}
          </span>
        </CreatedRow>
      ) : null}
      <CreatedRow label={t("created.stand")}>
        {figure(wallet.balance)}
      </CreatedRow>
    </dl>
  );
}

function CreatedRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-4 py-3 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words tabular-nums">
        {children}
      </dd>
    </div>
  );
}
