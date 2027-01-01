"use client";

import { AccountFormCollapsibleSection } from "@/components/captain/accounts/account-form-collapsible-section";
import {
  parseFinenessInput,
  parseWeightInput,
} from "@/components/captain/accounts/account-form-values-shared";
import {
  MoneyAmountField,
  moneyCurrencySymbol,
} from "@/components/captain/money-amount-field";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { LocaleNumberInput } from "@/components/ui/german-number-input";
import { Label } from "@/components/ui/label";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import type {
  AccountFormValues,
  AccountSettingsRow,
} from "@/lib/captain/accounts/accounts-settings-shared";
import {
  illiquidCurrencyFieldVisible,
  LAND_USES,
  type LandAreaUnit,
  landAreaInputForUnit,
  MISC_KINDS,
} from "@/lib/captain/accounts/illiquid-shared";
import {
  PHYSICAL_PRECIOUS_METAL_FORMS,
  PRECIOUS_METALS,
} from "@/lib/captain/bridge/precious-metal-class-shared";
import { parseGermanMoneyInput } from "@/lib/captain/core/number-input-shared";
import {
  LOGBOOK_FORM_INPUT_CLS,
  LOGBOOK_FORM_SELECT_CLS,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

const FIELD = "space-y-2";
const FIELD_HINT = "captain-type-meta leading-snug text-muted-foreground";
const FORM_CONTROL = `${LOGBOOK_FORM_INPUT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;
const FORM_SELECT = `${LOGBOOK_FORM_SELECT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;

export type IlliquidCurrencyField = {
  options: readonly string[];
  hint: string | null;
  hintId: string;
};

export function illiquidHasMoreDetails(values: AccountFormValues): boolean {
  const misc = values.itemKind === "misc";
  return Boolean(
    values.purchaseAmount.trim() ||
      values.purchaseDate.trim() ||
      values.linkedLoanAccountId.trim() ||
      values.livingSpaceM2.trim() ||
      values.yearBuilt.trim() ||
      values.mileageKm.trim() ||
      (!misc &&
        (values.metal.trim() ||
          values.form.trim() ||
          values.weightGrams.trim() ||
          values.fineness.trim())) ||
      (misc && values.miscKind.trim()) ||
      values.landUse.trim() ||
      values.landArea.trim() ||
      values.valueAsOf.trim() ||
      illiquidCurrencyFieldVisible("EUR", values.nativeCurrency),
  );
}

export function illiquidMoreSummaryLine(
  values: AccountFormValues,
  loanName: string | null,
  notes?: {
    metal?: string | null;
    form?: string | null;
    landUse?: string | null;
    landArea?: string | null;
    miscKind?: string | null;
  },
): string | null {
  const parts: string[] = [];
  if (values.purchaseAmount.trim()) parts.push(values.purchaseAmount.trim());
  if (loanName) parts.push(loanName);
  if (values.livingSpaceM2.trim()) {
    parts.push(`${values.livingSpaceM2.trim()} m²`);
  }
  if (values.yearBuilt.trim()) parts.push(values.yearBuilt.trim());
  if (values.mileageKm.trim()) parts.push(`${values.mileageKm.trim()} km`);
  if (notes?.metal) parts.push(notes.metal);
  if (notes?.form) parts.push(notes.form);
  if (notes?.landUse) parts.push(notes.landUse);
  if (notes?.landArea) parts.push(notes.landArea);
  if (notes?.miscKind) parts.push(notes.miscKind);
  if (values.weightGrams.trim()) parts.push(`${values.weightGrams.trim()} g`);
  if (values.fineness.trim()) parts.push(values.fineness.trim());
  const currency = values.nativeCurrency.trim().toUpperCase();
  if (currency && currency !== "EUR") parts.push(currency);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function AccountFormIlliquidMoreSection({
  formId,
  values,
  eligibleLoans,
  saving,
  open,
  panelId,
  loanName,
  currency,
  onOpenChange,
  onChange,
}: {
  formId: string;
  values: AccountFormValues;
  eligibleLoans: readonly AccountSettingsRow[];
  saving: boolean;
  open: boolean;
  panelId: string;
  loanName: string | null;
  currency: IlliquidCurrencyField | null;
  onOpenChange: (open: boolean) => void;
  onChange: (patch: Partial<AccountFormValues>) => void;
}) {
  const copy = useAccountsCopy();
  return (
    <AccountFormCollapsibleSection
      title={copy.illiquid.moreDetails}
      open={open}
      onToggle={() => onOpenChange(!open)}
      panelId={panelId}
      toggleShow={copy.form.fields.identityShow}
      toggleHide={copy.form.fields.identityHide}
      summary={illiquidMoreSummaryLine(values, loanName, {
        metal:
          values.itemKind === "misc"
            ? null
            : values.metal
              ? copy.illiquid.metalLabel(values.metal)
              : null,
        form:
          values.itemKind === "misc"
            ? null
            : values.form
              ? copy.illiquid.formLabel(values.form)
              : null,
        landUse: values.landUse
          ? copy.illiquid.landUseLabel(values.landUse)
          : null,
        landArea: values.landArea.trim()
          ? `${values.landArea.trim()} ${values.landAreaUnit === "ha" ? "ha" : "m²"}`
          : null,
        miscKind:
          values.itemKind === "misc" && values.miscKind
            ? copy.illiquid.miscKindLabel(values.miscKind)
            : null,
      })}
    >
      <AccountFormIlliquidFields
        formId={formId}
        values={values}
        eligibleLoans={eligibleLoans}
        saving={saving}
        section="more"
        currency={currency}
        onChange={onChange}
      />
    </AccountFormCollapsibleSection>
  );
}

export function AccountFormIlliquidFields({
  formId,
  values,
  eligibleLoans,
  saving,
  onChange,
  section = "all",
  currency = null,
}: {
  formId: string;
  values: AccountFormValues;
  eligibleLoans: readonly AccountSettingsRow[];
  saving: boolean;
  onChange: (patch: Partial<AccountFormValues>) => void;
  /** `core` = value / include; `more` = date, currency, purchase, meta. */
  section?: "core" | "more" | "all";
  currency?: IlliquidCurrencyField | null;
}) {
  const copy = useAccountsCopy();
  const showCore = section === "core" || section === "all";
  const showMore = section === "more" || section === "all";
  const currencyCode = values.nativeCurrency.trim().toUpperCase() || "EUR";
  const currencySymbol = moneyCurrencySymbol(currencyCode);
  return (
    <div className="space-y-5">
      {showCore ? (
        <>
          <div className="flex flex-col items-center gap-2 pt-1 pb-1">
            <label
              htmlFor={`${formId}-your-value`}
              className="inline-flex cursor-text items-baseline justify-center gap-1.5 border-b border-transparent pb-0.5 transition-colors focus-within:border-[var(--captain-gold)]/55"
            >
              <input
                id={`${formId}-your-value`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label={`${copy.form.fields.yourValue} · ${currencyCode}`}
                aria-describedby={`${formId}-your-value-hint`}
                value={values.yourValue}
                placeholder="0,00"
                disabled={saving}
                onChange={(event) =>
                  onChange({ yourValue: event.target.value })
                }
                className="w-48 bg-transparent text-center font-mono text-3xl font-semibold tracking-tight text-foreground placeholder:text-placeholder outline-none disabled:opacity-50 sm:text-4xl"
              />
              <span
                aria-hidden
                className="font-mono text-xl font-medium text-muted-foreground/70 sm:text-2xl"
              >
                {currencySymbol}
              </span>
            </label>
            <p
              id={`${formId}-your-value-hint`}
              className="rounded-full bg-muted/45 px-3 py-1 text-center text-xs font-medium text-muted-foreground"
            >
              {copy.form.fields.yourValue} · {currencyCode}
              {" — "}
              {copy.form.fields.illiquidTypeHint}
            </p>
          </div>
          <label
            htmlFor={`${formId}-include`}
            className="captain-touch flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-3.5 py-2.5 md:rounded-none md:border-x-0 md:border-y md:bg-transparent md:px-0"
          >
            <span className="text-sm font-medium leading-snug text-foreground">
              {copy.form.fields.includeInTotal}
            </span>
            <span className="relative inline-flex shrink-0 items-center">
              <input
                id={`${formId}-include`}
                type="checkbox"
                role="switch"
                aria-checked={values.includeInTotal}
                checked={values.includeInTotal}
                onChange={(event) =>
                  onChange({ includeInTotal: event.target.checked })
                }
                disabled={saving}
                className="peer sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  "h-6 w-10 rounded-full p-0.5 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--captain-gold)]/50",
                  values.includeInTotal
                    ? "bg-[var(--captain-gold)]"
                    : "bg-muted-foreground/25",
                )}
              >
                <span
                  className={cn(
                    "block size-5 rounded-full bg-white shadow-xs transition-transform",
                    values.includeInTotal ? "translate-x-4" : "translate-x-0",
                  )}
                />
              </span>
            </span>
          </label>
        </>
      ) : null}
      {showMore ? (
        <>
          <div className={FIELD}>
            <Label htmlFor={`${formId}-value-as-of`}>
              {copy.form.fields.valueAsOf}
            </Label>
            <LocaleDateInput
              id={`${formId}-value-as-of`}
              value={values.valueAsOf}
              onChange={(value) => onChange({ valueAsOf: value })}
              disabled={saving}
              className={FORM_CONTROL}
            />
          </div>
          {currency ? (
            <div className={FIELD}>
              <Label htmlFor={`${formId}-currency`}>
                {copy.illiquid.nativeCurrency}
              </Label>
              <select
                id={`${formId}-currency`}
                value={
                  currency.options.includes(values.nativeCurrency)
                    ? values.nativeCurrency
                    : (currency.options[0] ?? currencyCode)
                }
                onChange={(event) =>
                  onChange({ nativeCurrency: event.target.value })
                }
                disabled={saving}
                aria-describedby={currency.hint ? currency.hintId : undefined}
                className={FORM_SELECT}
              >
                {currency.options.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              {currency.hint ? (
                <p id={currency.hintId} className={FIELD_HINT}>
                  {currency.hint}
                </p>
              ) : null}
            </div>
          ) : null}
          <MoneyAmountField
            id={`${formId}-purchase-amount`}
            label={copy.form.fields.purchaseAmount}
            currencyCode={currencyCode}
            currencySymbol={currencySymbol}
            labelClassName="captain-field-label"
            value={values.purchaseAmount}
            onChange={(value) => onChange({ purchaseAmount: value })}
            placeholder=""
            disabled={saving}
          />
          <div className={FIELD}>
            <Label htmlFor={`${formId}-purchase-date`}>
              {copy.form.fields.purchaseDate}
            </Label>
            <LocaleDateInput
              id={`${formId}-purchase-date`}
              value={values.purchaseDate}
              onChange={(value) => onChange({ purchaseDate: value })}
              disabled={saving}
              className={FORM_CONTROL}
            />
          </div>
          {eligibleLoans.length > 0 ? (
            <div className={FIELD}>
              <Label htmlFor={`${formId}-loan`}>
                {copy.form.fields.linkedLoan}
              </Label>
              <select
                id={`${formId}-loan`}
                value={values.linkedLoanAccountId}
                onChange={(event) =>
                  onChange({ linkedLoanAccountId: event.target.value })
                }
                disabled={saving}
                className={FORM_SELECT}
              >
                <option value="">{copy.form.fields.linkedLoanNone}</option>
                {eligibleLoans.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {values.siteKind === "land" ? (
            <>
              <div className={FIELD}>
                <Label htmlFor={`${formId}-land-use`}>
                  {copy.illiquid.landUse}
                </Label>
                <select
                  id={`${formId}-land-use`}
                  value={values.landUse}
                  onChange={(event) =>
                    onChange({ landUse: event.target.value })
                  }
                  disabled={saving}
                  className={FORM_SELECT}
                >
                  <option value="">{copy.illiquid.landUseNone}</option>
                  {LAND_USES.map((use) => (
                    <option key={use} value={use}>
                      {copy.illiquid.landUseLabel(use)}
                    </option>
                  ))}
                </select>
              </div>
              <div className={FIELD}>
                <Label htmlFor={`${formId}-land-area`}>
                  {copy.illiquid.landArea}
                </Label>
                <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
                  <LocaleNumberInput
                    id={`${formId}-land-area`}
                    value={values.landArea}
                    onChange={(value) => onChange({ landArea: value })}
                    disabled={saving}
                    className={FORM_CONTROL}
                    allowNegative={false}
                    grouping={false}
                    maxFractionDigits={2}
                    parseValue={parseGermanMoneyInput}
                  />
                  <select
                    aria-label={copy.illiquid.landArea}
                    value={values.landAreaUnit}
                    onChange={(event) => {
                      const unit = event.target.value as LandAreaUnit;
                      onChange({
                        landAreaUnit: unit,
                        landArea: landAreaInputForUnit(
                          parseGermanMoneyInput(values.landArea),
                          values.landAreaUnit,
                          unit,
                        ),
                      });
                    }}
                    disabled={saving}
                    className={FORM_SELECT}
                  >
                    <option value="ha">ha</option>
                    <option value="m2">m²</option>
                  </select>
                </div>
              </div>
              <p className="captain-type-meta text-muted-foreground">
                {copy.illiquid.landFactsHint}
              </p>
            </>
          ) : values.accountType === "home" ||
            values.accountType === "property" ? (
            <>
              <div className={FIELD}>
                <Label htmlFor={`${formId}-living-space`}>
                  {copy.illiquid.livingSpaceM2}
                </Label>
                <LocaleNumberInput
                  id={`${formId}-living-space`}
                  value={values.livingSpaceM2}
                  onChange={(value) => onChange({ livingSpaceM2: value })}
                  disabled={saving}
                  className={FORM_CONTROL}
                  allowNegative={false}
                  grouping={false}
                  maxFractionDigits={2}
                  parseValue={parseGermanMoneyInput}
                />
              </div>
              <div className={FIELD}>
                <Label htmlFor={`${formId}-year-built`}>
                  {copy.illiquid.yearBuilt}
                </Label>
                <LocaleNumberInput
                  id={`${formId}-year-built`}
                  value={values.yearBuilt}
                  onChange={(value) => onChange({ yearBuilt: value })}
                  disabled={saving}
                  className={FORM_CONTROL}
                  allowNegative={false}
                  grouping={false}
                  maxFractionDigits={0}
                  parseValue={parseGermanMoneyInput}
                />
              </div>
            </>
          ) : null}
          {values.accountType === "vehicle" ? (
            <div className={FIELD}>
              <Label htmlFor={`${formId}-mileage`}>
                {copy.illiquid.mileageKm}
              </Label>
              <LocaleNumberInput
                id={`${formId}-mileage`}
                value={values.mileageKm}
                onChange={(value) => onChange({ mileageKm: value })}
                disabled={saving}
                className={FORM_CONTROL}
                allowNegative={false}
                grouping={false}
                maxFractionDigits={0}
                parseValue={parseGermanMoneyInput}
              />
            </div>
          ) : null}
          {values.itemKind === "misc" ? (
            <>
              <div className={FIELD}>
                <Label htmlFor={`${formId}-misc-kind`}>
                  {copy.illiquid.miscKind}
                </Label>
                <select
                  id={`${formId}-misc-kind`}
                  value={values.miscKind}
                  onChange={(event) =>
                    onChange({ miscKind: event.target.value })
                  }
                  disabled={saving}
                  className={FORM_SELECT}
                >
                  <option value="">{copy.illiquid.miscKindNone}</option>
                  {MISC_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {copy.illiquid.miscKindLabel(kind)}
                    </option>
                  ))}
                </select>
              </div>
              <p className="captain-type-meta text-muted-foreground">
                {copy.illiquid.miscFactsHint}
              </p>
            </>
          ) : values.accountType === "valuable" ? (
            <>
              <div className={FIELD}>
                <Label htmlFor={`${formId}-metal`}>{copy.illiquid.metal}</Label>
                <select
                  id={`${formId}-metal`}
                  value={values.metal}
                  onChange={(event) => onChange({ metal: event.target.value })}
                  disabled={saving}
                  className={FORM_SELECT}
                >
                  <option value="">{copy.illiquid.metalNone}</option>
                  {PRECIOUS_METALS.map((metal) => (
                    <option key={metal} value={metal}>
                      {copy.illiquid.metalLabel(metal)}
                    </option>
                  ))}
                </select>
              </div>
              <div className={FIELD}>
                <Label htmlFor={`${formId}-form`}>{copy.illiquid.form}</Label>
                <select
                  id={`${formId}-form`}
                  value={values.form}
                  onChange={(event) => onChange({ form: event.target.value })}
                  disabled={saving}
                  className={FORM_SELECT}
                >
                  <option value="">{copy.illiquid.formNone}</option>
                  {PHYSICAL_PRECIOUS_METAL_FORMS.map((form) => (
                    <option key={form} value={form}>
                      {copy.illiquid.formLabel(form)}
                    </option>
                  ))}
                </select>
              </div>
              <div className={FIELD}>
                <Label htmlFor={`${formId}-weight`}>
                  {copy.illiquid.weightGrams}
                </Label>
                <LocaleNumberInput
                  id={`${formId}-weight`}
                  value={values.weightGrams}
                  onChange={(value) => onChange({ weightGrams: value })}
                  disabled={saving}
                  className={FORM_CONTROL}
                  allowNegative={false}
                  grouping={false}
                  maxFractionDigits={3}
                  parseValue={parseWeightInput}
                />
              </div>
              <div className={FIELD}>
                <Label htmlFor={`${formId}-fineness`}>
                  {copy.illiquid.fineness}
                </Label>
                <LocaleNumberInput
                  id={`${formId}-fineness`}
                  value={values.fineness}
                  onChange={(value) => onChange({ fineness: value })}
                  disabled={saving}
                  className={FORM_CONTROL}
                  allowNegative={false}
                  grouping={false}
                  maxFractionDigits={0}
                  parseValue={parseFinenessInput}
                />
              </div>
              <p className="captain-type-meta text-muted-foreground">
                {copy.illiquid.factsHint}
              </p>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function AccountFormLoanPrincipalFields({
  formId,
  values,
  saving,
  connected,
  onChange,
}: {
  formId: string;
  values: AccountFormValues;
  saving: boolean;
  connected: boolean;
  onChange: (patch: Partial<AccountFormValues>) => void;
}) {
  const copy = useAccountsCopy();
  const disabled = saving || connected;
  const currencyCode = values.nativeCurrency.trim().toUpperCase() || "EUR";
  return (
    <div className="space-y-5">
      <MoneyAmountField
        id={`${formId}-remaining`}
        label={copy.form.fields.remainingPrincipal}
        currencyCode={currencyCode}
        currencySymbol={moneyCurrencySymbol(currencyCode)}
        labelClassName="captain-field-label"
        value={values.remainingPrincipal}
        onChange={(value) => onChange({ remainingPrincipal: value })}
        disabled={disabled}
      />
      <div className={FIELD}>
        <Label htmlFor={`${formId}-remaining-as-of`}>
          {copy.form.fields.remainingAsOf}
        </Label>
        <LocaleDateInput
          id={`${formId}-remaining-as-of`}
          value={values.remainingPrincipalAsOf}
          onChange={(value) => onChange({ remainingPrincipalAsOf: value })}
          disabled={disabled}
          className={FORM_CONTROL}
        />
      </div>
      {values.accountType === "loan" ? (
        <div className="space-y-1.5">
          {/* The captain knows the loan amount even when the bank sets Restschuld. */}
          <MoneyAmountField
            id={`${formId}-original`}
            label={copy.form.fields.originalPrincipal}
            currencyCode={currencyCode}
            currencySymbol={moneyCurrencySymbol(currencyCode)}
            labelClassName="captain-field-label"
            value={values.originalPrincipal}
            onChange={(value) => onChange({ originalPrincipal: value })}
            disabled={saving}
            aria-describedby={`${formId}-original-hint`}
          />
          <p
            id={`${formId}-original-hint`}
            className="captain-type-meta leading-snug text-muted-foreground"
          >
            {copy.form.fields.originalPrincipalHint}
          </p>
        </div>
      ) : null}
    </div>
  );
}
