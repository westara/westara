"use client";

import { Check, ChevronRight, HandCoins } from "lucide-react";
import type { Dispatch, Ref, SetStateAction } from "react";
import {
  withAccountFormType,
  withIlliquidFormPick,
  withPortemonnaieFormPick,
} from "@/components/captain/accounts/account-form-values-shared";
import { AccountTypeMark } from "@/components/captain/accounts/account-type-mark";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import {
  accountFormTypePickerKey,
  ILLIQUID_FORM_PICKS,
  illiquidFormPickId,
  PORTEMONNAIE_FORM_PICK,
  portemonnaieTakenLine,
} from "@/lib/captain/accounts/account-form-type-picker-shared";
import type { AccountFormValues } from "@/lib/captain/accounts/accounts-settings-shared";
import { isBtcExchangeAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import type { AccountType } from "@/lib/captain/core/types";
import { cn } from "@/lib/utils";

export type AccountFormTypeChoice = {
  value: string;
  title: string;
  line: string;
  /** Wallet mark. The stored type stays Bargeld. */
  cashOnHand?: boolean;
  disabled?: boolean;
};

/** Portemonnaie sits under Bargeld. Omitted when the flag is off. */
export function withPortemonnaieTypeChoice(
  options: readonly AccountFormTypeChoice[],
  choice: { title: string; line: string; disabled: boolean } | null,
): AccountFormTypeChoice[] {
  if (!choice) return [...options];
  const row: AccountFormTypeChoice = {
    value: PORTEMONNAIE_FORM_PICK,
    title: choice.title,
    line: choice.line,
    cashOnHand: true,
    disabled: choice.disabled,
  };
  const cashAt = options.findIndex((option) => option.value === "bank_cash");
  const next = [...options];
  next.splice(cashAt < 0 ? next.length : cashAt + 1, 0, row);
  return next;
}

/** Opens the given-loan sheet. Not a stored account type. */
export type AccountFormTypeLendAction = {
  title: string;
  line: string;
  onChoose: () => void;
};

export function accountFormTypeChoices(input: {
  illiquid: boolean;
  manualTypes: readonly string[];
  illiquidTitle: (pick: string) => string;
  illiquidLine: (pick: string) => string;
  manualTitle: (type: string) => string;
  manualLine: (type: string) => string;
  includeManual: (type: string) => boolean;
}): AccountFormTypeChoice[] {
  if (input.illiquid) {
    return ILLIQUID_FORM_PICKS.map((pick) => ({
      value: pick,
      title: input.illiquidTitle(pick),
      line: input.illiquidLine(pick),
    }));
  }
  return input.manualTypes.flatMap((type) =>
    input.includeManual(type)
      ? [
          {
            value: type,
            title: input.manualTitle(type),
            line: input.manualLine(type),
          },
        ]
      : [],
  );
}

type AccountFormTypeListProps = {
  name: string;
  label: string;
  labelId: string;
  /** Null until the captain picks a row. Nothing starts checked. */
  value: string | null;
  options: readonly AccountFormTypeChoice[];
  disabled?: boolean;
  hint?: string | null;
  /** Full catalog on open. A picked row folds to one line. */
  expanded?: boolean;
  changeLabel?: string;
  onExpand?: () => void;
  /** A row was clicked. Arrow keys keep the catalog open. */
  onCollapse?: (value: string) => void;
  listRef?: Ref<HTMLDivElement>;
  /** Last row. Closes this sheet and opens the given-loan form. */
  lend?: AccountFormTypeLendAction | null;
  onChange: (next: string) => void;
};

/**
 * Create-sheet type choice. One quiet row per book, with the everyday line
 * under the name. Edit keeps the compact select.
 */
export function AccountFormTypeList({
  name,
  label,
  labelId,
  value,
  options,
  disabled = false,
  hint,
  expanded = true,
  changeLabel,
  onExpand,
  onCollapse,
  listRef,
  lend = null,
  onChange,
}: AccountFormTypeListProps) {
  const hintId = hint ? `${name}-hint` : undefined;
  const picked = options.find((option) => option.value === value) ?? null;
  return (
    <div className="space-y-2">
      <p id={labelId} className="text-sm leading-none font-medium">
        {label}
      </p>
      {!expanded && picked ? (
        <div
          data-testid="account-type-summary"
          className="border-y border-border/60"
        >
          <button
            type="button"
            className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left focus-visible:shadow-[0_0_0_2px_var(--background),0_0_0_4px_color-mix(in_srgb,var(--captain-gold)_30%,transparent)] disabled:cursor-not-allowed disabled:opacity-60"
            aria-expanded={false}
            disabled={disabled}
            onClick={onExpand}
          >
            <AccountTypeMark
              type={picked.cashOnHand ? "bank_cash" : picked.value}
              cashOnHand={picked.cashOnHand === true}
              label={picked.title}
              variant="well"
            />
            <TypeRowText title={picked.title} line={picked.line} />
            <span className="shrink-0 text-sm font-medium text-muted-foreground">
              {changeLabel}
            </span>
          </button>
        </div>
      ) : (
        <div
          data-testid="account-type-list"
          className="divide-y divide-border/60 border-y border-border/60"
        >
          <div
            ref={listRef}
            role="radiogroup"
            aria-labelledby={labelId}
            aria-describedby={hintId}
            className="divide-y divide-border/60"
          >
            {options.map((option) => {
              const selected = value != null && option.value === value;
              const rowDisabled = disabled || option.disabled === true;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "flex min-h-14 cursor-pointer items-center gap-3 py-2.5",
                    "has-[:focus-visible]:shadow-[0_0_0_2px_var(--background),0_0_0_4px_color-mix(in_srgb,var(--captain-gold)_30%,transparent)]",
                    rowDisabled && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name={name}
                    value={option.value}
                    checked={selected}
                    disabled={rowDisabled}
                    onChange={() => {
                      if (!rowDisabled) onChange(option.value);
                    }}
                    onClick={() => {
                      if (!rowDisabled) onCollapse?.(option.value);
                    }}
                    className="sr-only"
                  />
                  <AccountTypeMark
                    type={option.cashOnHand ? "bank_cash" : option.value}
                    cashOnHand={option.cashOnHand === true}
                    label={option.title}
                    variant="well"
                  />
                  <TypeRowText title={option.title} line={option.line} />
                  <Check
                    className={cn(
                      "size-4 shrink-0 text-[var(--captain-gold)]",
                      !selected && "invisible",
                    )}
                    aria-hidden
                  />
                </label>
              );
            })}
          </div>
          {lend ? (
            <button
              type="button"
              className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left focus-visible:shadow-[0_0_0_2px_var(--background),0_0_0_4px_color-mix(in_srgb,var(--captain-gold)_30%,transparent)] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={disabled}
              onClick={lend.onChoose}
            >
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border/50 text-muted-foreground">
                <HandCoins className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base leading-tight font-semibold tracking-tight sm:text-sm">
                  {lend.title}
                </span>
                <span className="captain-type-meta mt-0.5 block text-muted-foreground">
                  {lend.line}
                </span>
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
            </button>
          ) : null}
        </div>
      )}
      {hint ? (
        <p
          id={hintId}
          className="captain-type-meta leading-snug text-muted-foreground"
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Create-sheet catalog. Edit keeps the compact select in the sheet.
 * Portemonnaie is a Bargeld row with the wallet flag, not a stored type.
 */
export function AccountFormCreateTypeList({
  formId,
  illiquid,
  typeChosen,
  values,
  manualTypes,
  saving,
  expanded,
  listRef,
  baseCode,
  showPortemonnaie,
  portemonnaieTaken,
  portemonnaieSubjectIsViewer,
  onOpenLent,
  onPick,
  onValues,
  onExpand,
  onCollapse,
}: {
  formId: string;
  illiquid: boolean;
  typeChosen: boolean;
  values: AccountFormValues;
  manualTypes: readonly string[];
  saving: boolean;
  expanded: boolean;
  listRef: Ref<HTMLDivElement>;
  baseCode: string;
  showPortemonnaie: boolean;
  portemonnaieTaken: boolean;
  /** True when the slot belongs to the signed-in captain. */
  portemonnaieSubjectIsViewer: boolean;
  onOpenLent?: () => void;
  onPick: () => void;
  onValues: Dispatch<SetStateAction<AccountFormValues>>;
  onExpand: () => void;
  onCollapse: (value: string) => void;
}) {
  const copy = useAccountsCopy();
  const options = withPortemonnaieTypeChoice(
    accountFormTypeChoices({
      illiquid,
      manualTypes,
      illiquidTitle: copy.illiquid.pickLabel,
      illiquidLine: copy.illiquid.typeLine,
      manualTitle: copy.form.typePicker.name,
      manualLine: copy.form.typePicker.line,
      includeManual: (type) => accountFormTypePickerKey(type) != null,
    }),
    showPortemonnaie && !illiquid
      ? {
          title: copy.form.typePicker.portemonnaieName,
          line: portemonnaieTaken
            ? portemonnaieTakenLine(portemonnaieSubjectIsViewer) === "you"
              ? copy.form.typePicker.portemonnaieTakenYou
              : copy.form.typePicker.portemonnaieTaken
            : copy.form.typePicker.portemonnaieLine,
          disabled: portemonnaieTaken,
        }
      : null,
  );
  const pickedValue = typeChosen
    ? illiquid
      ? illiquidFormPickId(values)
      : values.asPortemonnaie
        ? PORTEMONNAIE_FORM_PICK
        : values.accountType
    : null;
  const extra = values.asPortemonnaie
    ? null
    : copy.form.typePicker.extra(values.accountType);
  const hint =
    illiquid || !typeChosen
      ? null
      : expanded
        ? extra
        : [
            isBtcExchangeAccountType(values.accountType)
              ? copy.form.fields.btcAssetHint(baseCode)
              : null,
            extra,
          ]
            .filter((part) => part)
            .join(" ") || null;

  return (
    <AccountFormTypeList
      name={`${formId}-type`}
      label={copy.form.fields.type}
      labelId={`${formId}-type-label`}
      value={pickedValue}
      options={options}
      disabled={saving}
      expanded={expanded}
      changeLabel={copy.form.typePicker.change}
      listRef={listRef}
      hint={hint}
      onExpand={onExpand}
      onCollapse={onCollapse}
      lend={
        illiquid || !onOpenLent
          ? null
          : {
              title: copy.form.typePicker.lentName,
              line: copy.form.typePicker.lentLine,
              onChoose: onOpenLent,
            }
      }
      onChange={(nextType) => {
        const firstIlliquidPick = !typeChosen;
        onPick();
        onValues((prev) => {
          if (nextType === PORTEMONNAIE_FORM_PICK) {
            return withPortemonnaieFormPick(prev, baseCode);
          }
          return illiquid
            ? withIlliquidFormPick(prev, nextType, baseCode, {
                firstPick: firstIlliquidPick,
              })
            : withAccountFormType(prev, nextType as AccountType, baseCode);
        });
      }}
    />
  );
}

function TypeRowText({ title, line }: { title: string; line: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-base leading-tight font-semibold tracking-tight sm:text-sm">
        {title}
      </span>
      <span className="captain-type-meta mt-0.5 block text-muted-foreground">
        {line}
      </span>
    </span>
  );
}
