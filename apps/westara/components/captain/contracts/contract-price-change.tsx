"use client";

import { useTranslations } from "next-intl";

import { ContractNote } from "@/components/captain/contracts/contract-note";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type {
  ContractFormerPrice,
  ContractPriceChange,
} from "@/lib/captain/contracts/contracts-price-change-shared";
import { formatDate, formatMoney } from "@/lib/captain/core/formatters";

/** Under the amount: the new price with its answer, and the price before. */
export function ContractPriceNote({
  change,
  former,
  currency,
  busy,
  onUpdate,
  onSeparate,
}: {
  change?: ContractPriceChange;
  former?: ContractFormerPrice;
  currency: string;
  busy: boolean;
  onUpdate: (amount: number) => void;
  /** Absent when the new price is already booked on this contract. */
  onSeparate?: () => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const formatLocale = useFormatLocale();
  const money = (amount: number) =>
    formatMoney(amount, currency, true, formatLocale);
  return (
    <>
      {former ? (
        <p className="budget-form-field__meta">
          <FormattedNumericText
            text={t("priceFormer", {
              amount: money(former.amount),
              date: formatDate(former.untilIso, formatLocale),
            })}
          />
        </p>
      ) : null}
      {change ? (
        <ContractNote
          className="mt-1.5"
          testId="contract-price-change"
          title={t("priceChanged")}
          detail={t("priceChangedSince", {
            from: money(change.from),
            to: money(change.to),
            date: formatDate(change.sinceIso, formatLocale),
          })}
        >
          <Button
            type="button"
            size="sm"
            className="captain-button-gold captain-touch"
            disabled={busy}
            onClick={() => onUpdate(change.to)}
          >
            {t("priceUpdate")}
          </Button>
          {onSeparate && change.suggestionIds.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="captain-touch"
              disabled={busy}
              onClick={onSeparate}
            >
              {t("priceSeparate")}
            </Button>
          ) : null}
        </ContractNote>
      ) : null}
    </>
  );
}
