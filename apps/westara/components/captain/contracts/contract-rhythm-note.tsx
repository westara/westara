"use client";

import { useTranslations } from "next-intl";

import { ContractNote } from "@/components/captain/contracts/contract-note";
import { Button } from "@/components/ui/button";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { ContractRhythmFlag } from "@/lib/captain/contracts/contracts-rhythm-shared";
import type {
  ContractCadence,
  ContractStatus,
} from "@/lib/captain/contracts/contracts-shared";
import {
  formatDate,
  formatDateDayShortMonth,
} from "@/lib/captain/core/formatters";

const SHOWN_DEBITS = 4;

/** Under rhythm and status: why the pill is there, and the one-tap fix. */
export function ContractRhythmNote({
  flag,
  cadence,
  busy,
  onSet,
}: {
  flag: ContractRhythmFlag;
  cadence: ContractCadence;
  busy: boolean;
  onSet: (patch: {
    cadence?: ContractCadence;
    status?: ContractStatus;
  }) => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const formatLocale = useFormatLocale();
  const wrong = flag.kind === "cadence";
  return (
    <ContractNote
      testId="contract-rhythm-note"
      title={
        wrong
          ? t(`looksCadence.${flag.cadence}`)
          : t("noDebitSince", { date: formatDate(flag.lastIso, formatLocale) })
      }
      detail={
        wrong
          ? t("looksCadenceDetail", {
              cadence: t(`cadences.${cadence}`),
              dates: flag.debits
                .slice(0, SHOWN_DEBITS)
                .map((day) => formatDateDayShortMonth(day, formatLocale))
                .join(", "),
            })
          : t("noDebitDetail", {
              date: formatDate(flag.dueIso, formatLocale),
            })
      }
    >
      <Button
        type="button"
        size="sm"
        variant={wrong ? "default" : "outline"}
        className={
          wrong ? "captain-button-gold captain-touch" : "captain-touch"
        }
        disabled={busy}
        onClick={() =>
          onSet(wrong ? { cadence: flag.cadence } : { status: "ended" })
        }
      >
        {t("setTo", {
          value: wrong ? t(`cadences.${flag.cadence}`) : t("statuses.ended"),
        })}
      </Button>
    </ContractNote>
  );
}
