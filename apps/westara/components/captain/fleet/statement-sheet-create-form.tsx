"use client";

import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  INPUT_CLASS,
  LABEL_CLASS,
  StatementSelect,
} from "@/components/captain/fleet/statement-select";
import {
  cadenceTranslationKey,
  STATEMENT_NAV_FORMAT,
  type StatementFormFields,
} from "@/components/captain/fleet/statement-sheet-shared";
import {
  MoneyAmountField,
  moneyCurrencySymbol,
} from "@/components/captain/money-amount-field";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { LocaleNumberInput } from "@/components/ui/german-number-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import {
  STATEMENT_CADENCES,
  type StatementCadence,
} from "@/lib/captain/statements/statement-shared";
import { cn } from "@/lib/utils";

/** Create-mode body of the statement sheet form. */
export function StatementSheetCreateForm({
  fields,
  depots,
  showDepot,
  accountId,
  setAccountId,
  newDepot,
  setNewDepot,
  asOf,
  setAsOf,
  displayValue,
  setValue,
  setValueTouched,
  createMoreOpen,
  setCreateMoreOpen,
}: {
  fields: StatementFormFields;
  depots: readonly FleetAccount[];
  showDepot: boolean;
  accountId: string;
  setAccountId: (value: string) => void;
  newDepot: string;
  setNewDepot: (value: string) => void;
  asOf: string;
  setAsOf: (value: string) => void;
  displayValue: string;
  setValue: (value: string) => void;
  setValueTouched: (value: boolean) => void;
  createMoreOpen: boolean;
  setCreateMoreOpen: (value: boolean) => void;
}) {
  const t = useTranslations("fleet");
  const {
    ids,
    valueCurrency,
    isStrategy,
    showMix,
    name,
    setName,
    manager,
    setManager,
    kennung,
    setKennung,
    cost,
    setCost,
    setCostTouched,
    cadence,
    setCadence,
    notes,
    setNotes,
    equity,
    setEquity,
    bond,
    setBond,
    other,
    setOther,
    shares,
    setShares,
    setSharesTouched,
    nav,
    setNav,
    setNavTouched,
  } = fields;

  const currencySymbol = moneyCurrencySymbol(valueCurrency);

  return (
    <>
      {/* North Star Hero Value */}
      <div className="flex flex-col items-center gap-2 pt-1 pb-2">
        <label
          htmlFor={ids.value}
          className="inline-flex cursor-text items-baseline justify-center gap-1.5 border-b border-transparent pb-0.5 transition-colors focus-within:border-[var(--captain-gold)]/55"
        >
          <input
            id={ids.value}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            aria-label={`${t("statement.value")} · ${valueCurrency}`}
            value={displayValue}
            placeholder="0,00"
            onChange={(event) => {
              setValueTouched(true);
              setValue(event.target.value);
            }}
            className="w-48 bg-transparent text-center font-mono text-3xl font-semibold tracking-tight text-foreground placeholder:text-placeholder outline-none sm:text-4xl"
          />
          <span
            aria-hidden
            className="font-mono text-xl font-medium text-muted-foreground/70 sm:text-2xl"
          >
            {currencySymbol}
          </span>
        </label>
        <span className="rounded-full bg-muted/45 px-3 py-1 text-xs font-medium text-muted-foreground">
          {t("statement.value")} · {valueCurrency}
        </span>
      </div>

      <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
        <div className="budget-form-field px-4 py-3 md:px-0">
          <Label htmlFor={ids.name} className={LABEL_CLASS}>
            {t("statement.name")}
          </Label>
          <Input
            id={ids.name}
            className={INPUT_CLASS}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        {showDepot ? (
          <div className="space-y-3 px-4 py-3 md:px-0">
            <div className="budget-form-field">
              <Label htmlFor={ids.depot} className={LABEL_CLASS}>
                {t("statement.depot")}
              </Label>
              <StatementSelect
                id={ids.depot}
                label={t("statement.depot")}
                value={accountId}
                options={[
                  ...depots.map((account) => ({
                    value: account.id,
                    label: account.name,
                  })),
                  { value: "", label: t("statement.newDepot") },
                ]}
                onChange={setAccountId}
              />
            </div>
            {accountId ? null : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="budget-form-field">
                  <Label htmlFor={ids.newDepot} className={LABEL_CLASS}>
                    {t("statement.newDepot")}
                  </Label>
                  <Input
                    id={ids.newDepot}
                    className={INPUT_CLASS}
                    value={newDepot}
                    placeholder={t("statement.newDepot")}
                    onChange={(event) => setNewDepot(event.target.value)}
                  />
                </div>
                <div className="budget-form-field">
                  <Label htmlFor={ids.manager} className={LABEL_CLASS}>
                    {t("statement.manager")}
                  </Label>
                  <Input
                    id={ids.manager}
                    className={INPUT_CLASS}
                    value={manager}
                    placeholder={t("statement.manager")}
                    onChange={(event) => setManager(event.target.value)}
                  />
                </div>
              </div>
            )}
          </div>
        ) : null}

        <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 md:px-0">
          <Label
            htmlFor={ids.asOf}
            className="shrink-0 text-xs font-medium text-muted-foreground"
          >
            {t("statement.asOf")}
          </Label>
          <LocaleDateInput
            id={ids.asOf}
            wrapperClassName="w-[10.5rem] shrink-0"
            className="budget-form-input budget-form-date h-9 w-full py-0 font-mono text-sm"
            value={asOf}
            onChange={setAsOf}
          />
        </div>
      </div>

      <p className="budget-form-note">{t("statement.createHint")}</p>

      <details
        className="budget-form-advanced captain-disclosure group"
        open={createMoreOpen}
        onToggle={(event) =>
          setCreateMoreOpen((event.target as HTMLDetailsElement).open)
        }
      >
        <summary className="captain-touch captain-type-meta flex min-h-11 cursor-pointer list-none items-center gap-1.5 py-2 font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 sm:min-h-10 [&::-webkit-details-marker]:hidden">
          <ChevronRight
            className="size-3.5 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            aria-hidden
          />
          <span>{t("statement.moreOptions")}</span>
        </summary>
        <div className="captain-disclosure__panel">
          <div className="budget-form-advanced__body space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="budget-form-field">
                <Label htmlFor={ids.kennung} className={LABEL_CLASS}>
                  {t("statement.kennung")}
                </Label>
                <Input
                  id={ids.kennung}
                  className={INPUT_CLASS}
                  value={kennung}
                  onChange={(event) => setKennung(event.target.value)}
                />
              </div>
              <MoneyAmountField
                id={ids.cost}
                label={t("statement.costTotal")}
                currencyCode={valueCurrency}
                currencySymbol={moneyCurrencySymbol(valueCurrency)}
                value={cost}
                onChange={(next) => {
                  setCostTouched(true);
                  setCost(next);
                }}
              />
            </div>

            {isStrategy ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="budget-form-field">
                  <Label htmlFor={ids.cadence} className={LABEL_CLASS}>
                    {t("statement.cadence")}
                  </Label>
                  <StatementSelect
                    id={ids.cadence}
                    label={t("statement.cadence")}
                    value={cadence}
                    options={STATEMENT_CADENCES.map((option) => ({
                      value: option,
                      label: t(cadenceTranslationKey(option)),
                    }))}
                    onChange={(next) => setCadence(next as StatementCadence)}
                  />
                </div>
                <div className="budget-form-field">
                  <Label htmlFor={ids.notes} className={LABEL_CLASS}>
                    {t("statement.notes")}
                  </Label>
                  <Input
                    id={ids.notes}
                    className={INPUT_CLASS}
                    value={notes}
                    placeholder={t("statement.notesPlaceholder")}
                    onChange={(event) => setNotes(event.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {showMix ? (
              <div className="budget-form-field">
                <span className={LABEL_CLASS}>{t("statement.mix")} (%)</span>
                <div className="grid grid-cols-3 gap-2">
                  <Input
                    className={cn(INPUT_CLASS, "font-mono tabular-nums")}
                    inputMode="decimal"
                    aria-label={`${t("statement.equities")} (%)`}
                    value={equity}
                    placeholder={t("statement.equities")}
                    onChange={(event) => setEquity(event.target.value)}
                  />
                  <Input
                    className={cn(INPUT_CLASS, "font-mono tabular-nums")}
                    inputMode="decimal"
                    aria-label={`${t("statement.bonds")} (%)`}
                    value={bond}
                    placeholder={t("statement.bonds")}
                    onChange={(event) => setBond(event.target.value)}
                  />
                  <Input
                    className={cn(INPUT_CLASS, "font-mono tabular-nums")}
                    inputMode="decimal"
                    aria-label={`${t("statement.other")} (%)`}
                    value={other}
                    placeholder={t("statement.other")}
                    onChange={(event) => setOther(event.target.value)}
                  />
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3">
              <div className="budget-form-field">
                <Label htmlFor={ids.shares} className={LABEL_CLASS}>
                  {t("statement.shares")}
                </Label>
                <LocaleNumberInput
                  id={ids.shares}
                  className={INPUT_CLASS}
                  grouping={false}
                  value={shares}
                  onChange={(next) => {
                    setSharesTouched(true);
                    setShares(next);
                  }}
                />
              </div>
              <MoneyAmountField
                id={ids.nav}
                label={t("statement.nav")}
                currencyCode={valueCurrency}
                currencySymbol={moneyCurrencySymbol(valueCurrency)}
                {...STATEMENT_NAV_FORMAT}
                value={nav}
                onChange={(next) => {
                  setNavTouched(true);
                  setNav(next);
                }}
              />
            </div>
          </div>
        </div>
      </details>
    </>
  );
}
