"use client";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import { useIntroSceneCopy } from "@/components/captain/intro-scene/intro-scene";
import { Button } from "@/components/ui/button";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { dispatchBankAisConnect } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
  CAPTAIN_EMPTY_LINK_CLASS,
} from "@/lib/captain/core/ui-classes-shared";

type BudgetActualsEmptyInboxProps = {
  onImport: () => void;
  onManualEntry: () => void;
  /** SSR AIS flag. When the bank path is off, import stays the gold action. */
  openBankingConfigured?: boolean;
};

/** Period with no bookings. Bank connect leads when it is available. */
export function BudgetActualsEmptyInbox({
  onImport,
  onManualEntry,
  openBankingConfigured = false,
}: BudgetActualsEmptyInboxProps) {
  const scene = useIntroSceneCopy();
  const spend = useBudgetCopy().spendPage;
  const bankAisCopy = useBankAisCopy();
  const bankAvailable = openBankingConfigured;

  return (
    <CaptainEmptyState
      picture={<Illustration name="no-bookings" />}
      title={scene.titles.s1}
      description={scene.bodies.s1}
    >
      {bankAvailable ? (
        <Button
          type="button"
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          onClick={() => dispatchBankAisConnect({ returnTo: "actuals" })}
        >
          {bankAisCopy.connectCta}
        </Button>
      ) : null}
      <Button
        type="button"
        variant={bankAvailable ? "outline" : "gold"}
        className={
          bankAvailable ? CAPTAIN_EMPTY_BTN_OUTLINE : CAPTAIN_EMPTY_BTN_GOLD
        }
        onClick={onImport}
      >
        {spend.importBankCsv}
      </Button>
      <button
        type="button"
        className={CAPTAIN_EMPTY_LINK_CLASS}
        onClick={onManualEntry}
      >
        {spend.addBooking}
      </button>
    </CaptainEmptyState>
  );
}
