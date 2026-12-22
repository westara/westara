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
  type StatementFormFields,
} from "@/components/captain/fleet/statement-sheet-shared";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  STATEMENT_CADENCES,
  type StatementCadence,
  type StatementLine,
} from "@/lib/captain/statements/statement-shared";
import { cn } from "@/lib/utils";

/** Details tab body of the statement sheet form (existing line). */
export function StatementSheetDetailsTab({
  fields,
  line,
  advancedOpen,
  setAdvancedOpen,
  busy,
  confirmRemove,
  onDelete,
}: {
  fields: StatementFormFields;
  line: StatementLine | null;
  advancedOpen: boolean;
  setAdvancedOpen: (value: boolean) => void;
  busy: boolean;
  confirmRemove: boolean;
  onDelete: () => Promise<void>;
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
      <section className="space-y-3.5">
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
        <div
          className={cn(
            "grid grid-cols-1 gap-3",
            isStrategy && "sm:grid-cols-2",
          )}
        >
          {isStrategy ? (
            <div className="budget-form-field">
              <Label htmlFor={ids.manager} className={LABEL_CLASS}>
                {t("statement.manager")}
              </Label>
              <Input
                id={ids.manager}
                className={INPUT_CLASS}
                value={manager}
                onChange={(event) => setManager(event.target.value)}
              />
            </div>
          ) : null}
          <div className="budget-form-field">
            <Label htmlFor={ids.kennung} className={LABEL_CLASS}>
              {t("statement.kennung")}
            </Label>
            <Input
              id={ids.kennung}
              className={INPUT_CLASS}
              value={kennung}
              disabled={line?.kind === "fund"}
              onChange={(event) => setKennung(event.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="space-y-3.5 border-t border-border/40 pt-4">
        <div
          className={cn(
            "grid grid-cols-1 gap-3",
            isStrategy && "sm:grid-cols-2",
          )}
        >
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
          {isStrategy ? (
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
          ) : null}
        </div>
        {isStrategy ? (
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
        ) : null}
      </section>

      <details
        className="budget-form-advanced captain-disclosure group"
        open={advancedOpen}
        onToggle={(event) =>
          setAdvancedOpen((event.target as HTMLDetailsElement).open)
        }
      >
        <summary className="captain-touch captain-type-meta flex min-h-11 cursor-pointer list-none items-center gap-1.5 py-2 font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 sm:min-h-10 [&::-webkit-details-marker]:hidden">
          <ChevronRight
            className="size-3.5 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            aria-hidden
          />
          <span>{t("statement.allocationAndShares")}</span>
        </summary>
        <div className="captain-disclosure__panel">
          <div className="budget-form-advanced__body space-y-4">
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

      {line ? (
        <div className="space-y-2 border-t border-border/40 pt-4">
          <button
            type="button"
            disabled={busy}
            className="captain-focus-ring inline-flex min-h-10 items-center text-sm font-medium text-[var(--captain-crimson)] hover:underline disabled:opacity-50"
            onClick={() => void onDelete()}
          >
            {t("statement.remove")}
          </button>
          {confirmRemove ? (
            <p className="captain-type-meta text-muted-foreground">
              {t("statement.confirmRemove")}
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
