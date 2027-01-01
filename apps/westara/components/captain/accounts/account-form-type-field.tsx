"use client";

import { Wallet } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";

import {
  withAccountFormType,
  withIlliquidFormPick,
} from "@/components/captain/accounts/account-form-values-shared";
import { Label } from "@/components/ui/label";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import {
  accountTypeSelectLabel,
  ILLIQUID_FORM_PICKS,
  illiquidFormPickId,
} from "@/lib/captain/accounts/account-form-type-picker-shared";
import type {
  AccountFormValues,
  accountTypeChangeLock,
} from "@/lib/captain/accounts/accounts-settings-shared";
import type { AccountType } from "@/lib/captain/core/types";
import { LOGBOOK_FORM_SELECT_CLS } from "@/lib/captain/reports/logbook-form-ui-shared";

const FIELD = "space-y-2";
const FIELD_HINT = "captain-type-meta leading-snug text-muted-foreground";
const FORM_SELECT = `${LOGBOOK_FORM_SELECT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;

type AccountFormTypeFieldProps = {
  formId: string;
  values: AccountFormValues;
  /** Types this account may still change to. */
  typeValues: readonly AccountType[];
  lockReason: ReturnType<typeof accountTypeChangeLock>;
  /** What the type is for; a lock reason takes its place. */
  hint: string | null;
  isIlliquid: boolean;
  /** The one Portemonnaie: its type is fixed. */
  flaggedTin: boolean;
  baseCode: string;
  saving: boolean;
  onValues: Dispatch<SetStateAction<AccountFormValues>>;
};

/** The account type as a select, where the form shows no type list. */
export function AccountFormTypeField({
  formId,
  values,
  typeValues,
  lockReason,
  hint,
  isIlliquid,
  flaggedTin,
  baseCode,
  saving,
  onValues,
}: AccountFormTypeFieldProps) {
  const copy = useAccountsCopy();
  const id = `${formId}-type`;
  if (flaggedTin) {
    return (
      <div className={FIELD}>
        <Label htmlFor={id}>{copy.form.fields.type}</Label>
        <div
          id={id}
          className="flex h-11 min-h-11 items-center gap-2 sm:h-10 sm:min-h-10"
        >
          <Wallet
            className="size-4 shrink-0 text-[var(--captain-gold)]"
            aria-hidden
          />
          <span className="text-sm text-foreground">
            {copy.form.typePicker.portemonnaieName}
          </span>
        </div>
        <p className={FIELD_HINT}>{copy.form.fields.portemonnaieLocked}</p>
      </div>
    );
  }
  const note =
    lockReason === "connected"
      ? copy.form.fields.typeLockedConnected
      : lockReason === "has_actuals"
        ? copy.form.fields.typeLockedActuals
        : lockReason === "has_activity"
          ? copy.form.fields.typeLockedActivity
          : hint;
  return (
    <div className={FIELD}>
      <Label htmlFor={id}>{copy.form.fields.type}</Label>
      <select
        id={id}
        value={isIlliquid ? illiquidFormPickId(values) : values.accountType}
        onChange={(event) => {
          const nextType = event.target.value;
          onValues((prev) =>
            isIlliquid
              ? withIlliquidFormPick(prev, nextType, baseCode)
              : withAccountFormType(prev, nextType as AccountType, baseCode),
          );
        }}
        disabled={saving || lockReason != null}
        className={FORM_SELECT}
      >
        {(isIlliquid
          ? ILLIQUID_FORM_PICKS.map((value) => ({
              value,
              label: copy.illiquid.pickLabel(value),
            }))
          : copy.accountTypeOptions.filter((option) =>
              typeValues.includes(option.value),
            )
        ).map((option) => (
          <option key={option.value} value={option.value}>
            {accountTypeSelectLabel({
              value: option.value,
              label: option.label,
              network: values.network,
              xbtWalletLabel: copy.accountRowTypeLabel({
                accountType: "btc_wallet",
                network: "xbt",
              }),
            })}
          </option>
        ))}
      </select>
      {note ? <p className={FIELD_HINT}>{note}</p> : null}
    </div>
  );
}
