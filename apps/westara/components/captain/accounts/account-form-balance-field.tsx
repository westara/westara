"use client";

import { useTranslations } from "next-intl";

import { MoneyAmountField } from "@/components/captain/money-amount-field";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { bridgeNetWorthTodayYmd } from "@/lib/captain/bridge/family-wealth-window-shared";
import { formatDateDayLongMonth } from "@/lib/captain/core/formatters";

type AccountFormBalanceFieldProps = {
  formId: string;
  value: string;
  error: string | null;
  disabled: boolean;
  onChange: (value: string) => void;
};

/** What is on the new account today. May stay empty. */
export function AccountFormBalanceField({
  formId,
  value,
  error,
  disabled,
  onChange,
}: AccountFormBalanceFieldProps) {
  const t = useTranslations("accounts.balance");
  const formatLocale = useFormatLocale();
  const id = `${formId}-balance`;
  const noteId = `${id}-note`;
  return (
    <div className="space-y-2">
      <MoneyAmountField
        id={id}
        label={t("fieldToday", {
          date: formatDateDayLongMonth(bridgeNetWorthTodayYmd(), formatLocale),
        })}
        showCurrencyInLabel={false}
        allowNegative
        value={value}
        onChange={onChange}
        disabled={disabled}
        aria-invalid={error != null}
        aria-describedby={noteId}
        labelClassName="text-sm font-medium text-foreground"
        data-testid="account-balance-input"
      />
      <p
        id={noteId}
        role={error ? "alert" : undefined}
        className={
          error
            ? "captain-type-meta text-pretty text-destructive"
            : "captain-type-meta text-pretty text-muted-foreground"
        }
      >
        {error ?? t("sheetHint")}
      </p>
    </div>
  );
}
