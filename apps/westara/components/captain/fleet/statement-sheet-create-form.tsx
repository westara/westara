"use client";

import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  DATE_CLASS,
  INPUT_CLASS,
  LABEL_CLASS,
  StatementSelect,
} from "@/components/captain/fleet/statement-select";
import {
  cadenceTranslationKey,
  type StatementFormFields,
} from "@/components/captain/fleet/statement-sheet-shared";
import { LocaleDateInput } from "@/components/ui/german-date-input";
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
  valuePlaceholder,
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
  valuePlaceholder: string | undefined;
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

  return (
    <>
      <div className="budget-form-field">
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
        <div className="space-y-3">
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="budget-form-field min-w-0">
          <Label htmlFor={ids.asOf} className={LABEL_CLASS}>
            {t("statement.asOf")}
          </Label>
          <LocaleDateInput
            id={ids.asOf}
            className={DATE_CLASS}
            value={asOf}
            onChange={setAsOf}
          />
        </div>
        <div className="budget-form-field min-w-0">
          <Label htmlFor={ids.value} className={LABEL_CLASS}>
            {t("statement.value")} ({valueCurrency})
          </Label>
          <Input
            id={ids.value}
            className={cn(INPUT_CLASS, "font-mono tabular-nums")}
            inputMode="decimal"
            placeholder={valuePlaceholder}
            value={displayValue}
            onChange={(event) => {
              setValueTouched(true);
              setValue(event.target.value);
            }}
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
              <div className="budget-form-field">
                <Label htmlFor={ids.cost} className={LABEL_CLASS}>
                  {t("statement.costTotal")} ({valueCurrency})
                </Label>
                <Input
                  id={ids.cost}
                  className={cn(INPUT_CLASS, "font-mono tabular-nums")}
                  inputMode="decimal"
                  value={cost}
                  onChange={(event) => {
                    setCostTouched(true);
                    setCost(event.target.value);
                  }}
                />
              </div>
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
                <Input
                  id={ids.shares}
                  className={cn(INPUT_CLASS, "font-mono tabular-nums")}
                  inputMode="decimal"
                  value={shares}
                  onChange={(event) => {
                    setSharesTouched(true);
                    setShares(event.target.value);
                  }}
                />
              </div>
              <div className="budget-form-field">
                <Label htmlFor={ids.nav} className={LABEL_CLASS}>
                  {t("statement.nav")} ({valueCurrency})
                </Label>
                <Input
                  id={ids.nav}
                  className={cn(INPUT_CLASS, "font-mono tabular-nums")}
                  inputMode="decimal"
                  value={nav}
                  onChange={(event) => {
                    setNavTouched(true);
                    setNav(event.target.value);
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </details>
    </>
  );
}
