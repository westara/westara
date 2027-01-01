"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import type { AccountFormValues } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  isBtcExchangeAccountType,
  isCashAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  LOGBOOK_FORM_INPUT_CLS,
  LOGBOOK_FORM_SELECT_CLS,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

const FIELD = "space-y-2";
const FIELD_HINT = "captain-type-meta leading-snug text-muted-foreground";
const FORM_CONTROL = `${LOGBOOK_FORM_INPUT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;
const FORM_SELECT = `${LOGBOOK_FORM_SELECT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;

type AccountFormBookFieldsProps = {
  formId: string;
  values: AccountFormValues;
  saving: boolean;
  baseCode: string;
  currencyHintId: string;
  currencyOptions: readonly string[];
  currencyDiffers: boolean;
  isBtcAccount: boolean;
  isIlliquid: boolean;
  flaggedTin: boolean;
  showTypeList: boolean;
  showOwner?: boolean;
  /** Set when the ending-value mark cannot change. */
  statementBookLock?: "activity" | "keep" | "connected" | null;
  onChange: (patch: Partial<AccountFormValues>) => void;
};

/** Currency, owner, and the end-value mark under the account type. */
export function AccountFormBookFields({
  formId,
  values,
  saving,
  baseCode,
  currencyHintId,
  currencyOptions,
  currencyDiffers,
  isBtcAccount,
  isIlliquid,
  flaggedTin,
  showTypeList,
  showOwner = true,
  statementBookLock = null,
  onChange,
}: AccountFormBookFieldsProps) {
  const copy = useAccountsCopy();

  return (
    <>
      {isBtcExchangeAccountType(values.accountType) && !showTypeList ? (
        <div className={FIELD}>
          <Label htmlFor={`${formId}-btc-asset`}>
            {copy.form.fields.btcAsset}
          </Label>
          <div
            id={`${formId}-btc-asset`}
            className="flex h-11 min-h-11 items-center gap-2 px-0.5 sm:h-10 sm:min-h-10"
          >
            <span className="font-mono text-sm font-semibold tracking-tight text-foreground">
              BTC
            </span>
            <span className="text-sm text-muted-foreground">
              {copy.form.fields.btcAssetName}
            </span>
          </div>
          <p id={currencyHintId} className={FIELD_HINT}>
            {copy.form.fields.btcAssetHint(baseCode)}
          </p>
        </div>
      ) : null}
      {isBtcAccount || isIlliquid || flaggedTin ? null : (
        <div className={FIELD}>
          <Label htmlFor={`${formId}-currency`}>
            {isCashAccountType(values.accountType)
              ? copy.form.fields.accountCurrency
              : values.accountType === "bank_portfolio"
                ? copy.form.fields.statementCurrency
                : copy.form.fields.nativeCurrency}
          </Label>
          <select
            id={`${formId}-currency`}
            value={
              currencyOptions.includes(values.nativeCurrency)
                ? values.nativeCurrency
                : (currencyOptions[0] ?? baseCode)
            }
            onChange={(event) =>
              onChange({ nativeCurrency: event.target.value })
            }
            disabled={saving}
            aria-describedby={currencyDiffers ? currencyHintId : undefined}
            className={FORM_SELECT}
          >
            {currencyOptions.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          {currencyDiffers ? (
            <p id={currencyHintId} className={FIELD_HINT}>
              {values.accountType === "bank_portfolio"
                ? copy.form.fields.statementCurrencyFxHint(
                    values.nativeCurrency,
                    baseCode,
                  )
                : copy.form.fields.accountCurrencyFxHint(
                    values.nativeCurrency,
                    baseCode,
                  )}
            </p>
          ) : null}
        </div>
      )}

      {showOwner ? (
        <div className={FIELD}>
          <Label htmlFor={`${formId}-owner`}>{copy.form.fields.owner}</Label>
          <Input
            id={`${formId}-owner`}
            value={values.ownerLabel}
            onChange={(event) => onChange({ ownerLabel: event.target.value })}
            placeholder={copy.form.fields.ownerPlaceholder}
            maxLength={64}
            disabled={saving}
            className={FORM_CONTROL}
          />
        </div>
      ) : null}

      {values.accountType === "bank_portfolio" ? (
        <label
          htmlFor={`${formId}-statement-book`}
          className={cn(
            "captain-touch captain-focus-ring flex min-h-11 items-start gap-3 rounded-md py-2",
            statementBookLock ? "cursor-not-allowed" : "cursor-pointer",
          )}
        >
          <input
            id={`${formId}-statement-book`}
            type="checkbox"
            checked={values.statementBook}
            data-testid="account-statement-book"
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? { statementBook: true, savingsAccount: false }
                  : { statementBook: false },
              )
            }
            disabled={saving || statementBookLock != null}
            className="mt-1 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
          />
          <span className="min-w-0 space-y-0.5">
            <span className="block text-sm font-medium leading-snug">
              {copy.form.fields.statementBook}
            </span>
            <span className="captain-type-meta block leading-snug text-muted-foreground">
              {statementBookLock === "connected"
                ? copy.form.fields.statementBookLockedConnected
                : statementBookLock === "keep"
                  ? copy.form.fields.statementBookLockedKeep
                  : statementBookLock === "activity"
                    ? copy.form.fields.statementBookLockedActivity
                    : copy.form.fields.statementBookHint}
            </span>
          </span>
        </label>
      ) : null}
    </>
  );
}
