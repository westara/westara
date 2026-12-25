"use client";

import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import type { AccountFormValues } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  isBtcExchangeAccountType,
  isBtcWalletAccountType,
  isCashAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import type { AccountType } from "@/lib/captain/core/types";
import { LOGBOOK_FORM_INPUT_CLS } from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

const FIELD = "space-y-2";
const FIELD_HINT = "captain-type-meta leading-snug text-muted-foreground";
const FORM_CONTROL = `${LOGBOOK_FORM_INPUT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;

export function accountHasIdentityDetails(values: AccountFormValues): boolean {
  return Boolean(
    values.institutionName.trim() ||
      values.iban.trim() ||
      values.externalRef.trim(),
  );
}

export function identitySectionTitle(
  accountType: AccountType,
  fields: {
    bankIdentity: string;
    brokerIdentity: string;
    exchangeIdentity: string;
    walletIdentity: string;
    identityOptional: string;
  },
): string {
  if (isCashAccountType(accountType)) return fields.bankIdentity;
  if (accountType === "bank_portfolio") return fields.brokerIdentity;
  if (isBtcExchangeAccountType(accountType)) return fields.exchangeIdentity;
  if (isBtcWalletAccountType(accountType)) return fields.walletIdentity;
  return fields.identityOptional;
}

export function identitySummaryLine(values: AccountFormValues): string | null {
  const parts: string[] = [];
  if (values.institutionName.trim()) parts.push(values.institutionName.trim());
  if (values.iban.trim()) {
    const iban = values.iban.replace(/\s+/g, "");
    parts.push(iban.length > 4 ? `···· ${iban.slice(-4)}` : values.iban.trim());
  }
  if (values.externalRef.trim()) parts.push(values.externalRef.trim());
  if (parts.length === 0) return null;
  return parts.join(" · ");
}

export function AccountFormIdentityFields({
  formId,
  values,
  saving,
  onChange,
  ibanRemoveAction,
}: {
  formId: string;
  values: AccountFormValues;
  saving: boolean;
  onChange: (patch: Partial<AccountFormValues>) => void;
  /** "Remove IBAN" under the hint; edit of a manual account with a stored full IBAN only. */
  ibanRemoveAction?: ReactNode;
}) {
  const copy = useAccountsCopy();
  const cash = isCashAccountType(values.accountType);
  const depot = values.accountType === "bank_portfolio";
  const exchange = isBtcExchangeAccountType(values.accountType);

  return (
    <>
      {cash || depot ? (
        <>
          <div className={FIELD}>
            <Label htmlFor={`${formId}-institution`}>
              {cash ? copy.form.fields.institution : copy.form.fields.broker}
            </Label>
            <Input
              id={`${formId}-institution`}
              value={values.institutionName}
              onChange={(event) =>
                onChange({ institutionName: event.target.value })
              }
              placeholder={
                cash
                  ? copy.form.fields.institutionPlaceholder
                  : copy.form.fields.brokerPlaceholder
              }
              maxLength={120}
              disabled={saving}
              autoComplete="organization"
              className={FORM_CONTROL}
            />
            <p className={FIELD_HINT}>
              {cash
                ? copy.form.fields.institutionHint
                : copy.form.fields.brokerHint}
            </p>
          </div>
          {cash ? (
            <div className={FIELD}>
              <Label htmlFor={`${formId}-iban`}>{copy.form.fields.iban}</Label>
              <Input
                id={`${formId}-iban`}
                value={values.iban}
                onChange={(event) => onChange({ iban: event.target.value })}
                placeholder={copy.form.fields.ibanPlaceholder}
                maxLength={42}
                disabled={saving}
                autoComplete="off"
                spellCheck={false}
                className={cn(FORM_CONTROL, "font-mono tracking-wide")}
              />
              <p id={`${formId}-iban-hint`} className={FIELD_HINT}>
                {copy.form.fields.ibanHint}
              </p>
              {ibanRemoveAction}
            </div>
          ) : null}
          {depot ? (
            <div className={FIELD}>
              <Label htmlFor={`${formId}-external-ref`}>
                {copy.form.fields.depotRef}
              </Label>
              <Input
                id={`${formId}-external-ref`}
                value={values.externalRef}
                onChange={(event) =>
                  onChange({ externalRef: event.target.value })
                }
                placeholder={copy.form.fields.depotRefPlaceholder}
                maxLength={128}
                disabled={saving}
                className={FORM_CONTROL}
              />
              <p className={FIELD_HINT}>{copy.form.fields.depotRefHint}</p>
            </div>
          ) : null}
        </>
      ) : null}

      {exchange ? (
        <>
          <div className={FIELD}>
            <Label htmlFor={`${formId}-exchange`}>
              {copy.form.fields.exchange}
            </Label>
            <Input
              id={`${formId}-exchange`}
              value={values.institutionName}
              onChange={(event) =>
                onChange({ institutionName: event.target.value })
              }
              placeholder={copy.form.fields.exchangePlaceholder}
              maxLength={120}
              disabled={saving}
              className={FORM_CONTROL}
            />
          </div>
          <div className={FIELD}>
            <Label htmlFor={`${formId}-exchange-uid`}>
              {copy.form.fields.exchangeUid}
            </Label>
            <Input
              id={`${formId}-exchange-uid`}
              value={values.externalRef}
              onChange={(event) =>
                onChange({ externalRef: event.target.value })
              }
              placeholder={copy.form.fields.exchangeUidPlaceholder}
              maxLength={128}
              disabled={saving}
              className={FORM_CONTROL}
            />
          </div>
        </>
      ) : null}
    </>
  );
}
