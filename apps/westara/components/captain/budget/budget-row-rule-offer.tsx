"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetRowCategory } from "@/hooks/use-budget-row-category";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import {
  immerSoMismatchesClient,
  previewImmerSoClient,
} from "@/lib/captain/budget/budget-immer-so-client";
import { budgetRowRuleNames } from "@/lib/captain/budget/budget-row-rule-names-shared";
import {
  budgetRuleDuplicateFromUnknown,
  createBudgetRuleClient,
  fetchBudgetRules,
} from "@/lib/captain/budget/budget-rules-client-shared";
import {
  budgetRuleMatchPayee,
  budgetRulesPageHref,
  resolveBudgetMerkenCoverage,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  type BudgetTransactionRow,
  isBudgetTransactionTempId,
} from "@/lib/captain/budget/budget-transactions-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type Step =
  | { kind: "loading" }
  | { kind: "failed" }
  /** Ready to save. The rule belongs to whoever owns the booking. */
  | { kind: "ask"; ownerId: string }
  /** A rule for this name is already there. */
  | { kind: "exists"; ruleId: string }
  /** One is there, and it books another category. */
  | { kind: "other"; ownerId: string; booksAs: string }
  | { kind: "saved"; ownerId: string; ruleId: string; older: number };

/**
 * "Always": turn the category just picked into a rule, right at the booking.
 * Nothing is written before the captain presses save, and older bookings only
 * change when they say so.
 */
export function BudgetRowRuleOffer({
  row,
  rowCategory,
  className,
}: {
  row: BudgetTransactionRow;
  rowCategory: BudgetRowCategory;
  className?: string;
}) {
  const t = useTranslations("budget.review");
  const copy = useBudgetCopy();
  const autopilot = useBudgetAutopilotCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const matchPayee = budgetRuleMatchPayee({
    payee: row.payee,
    bankPayee: row.bankPayee,
  });
  const { names, first } = budgetRowRuleNames(matchPayee);
  const [picked, setPicked] = useState<string | null>(null);
  const name = picked && names.includes(picked) ? picked : first;
  const category = copy.categoryLabel(row.category);
  // Without a pick the preview looks at the captain, so the rules do too.
  const person =
    rowCategory.person && rowCategory.person !== "all"
      ? rowCategory.person
      : null;

  if (!name || isBudgetTransactionTempId(row.id)) return null;

  async function prepare() {
    setStep({ kind: "loading" });
    try {
      const [preview, rules] = await Promise.all([
        previewImmerSoClient(row.id, person),
        fetchBudgetRules(person ?? "me"),
      ]);
      if (preview) {
        setStep({ kind: "ask", ownerId: preview.ownerId });
        return;
      }
      const { covering, coveringAgrees } = resolveBudgetMerkenCoverage({
        rules,
        payee: matchPayee,
        amount: row.amount,
        flow: row.flow,
        category: row.category,
        candidatePattern: name ?? "",
      });
      setStep(
        covering && coveringAgrees
          ? { kind: "exists", ruleId: covering.id }
          : { kind: "failed" },
      );
    } catch {
      setStep({ kind: "failed" });
    }
  }

  async function save(ownerId: string, replace = false) {
    setBusy(true);
    try {
      const { row: rule } = await createBudgetRuleClient(
        {
          payeeContains: name ?? "",
          amountMin: null,
          amountMax: null,
          category: row.category,
          flow: row.flow,
          source: "merken",
          ...(replace ? { onConflict: "update_existing" as const } : {}),
        },
        person,
      );
      // The rule is saved. Not knowing the older ones is no reason to fail.
      const older = await immerSoMismatchesClient(
        rule.id,
        ownerId,
        false,
        person,
      ).catch(() => 0);
      setStep({ kind: "saved", ownerId, ruleId: rule.id, older });
    } catch (error) {
      const duplicate = budgetRuleDuplicateFromUnknown(error);
      if (duplicate) {
        const ruleId = duplicate.existingRuleId;
        const rule = await fetchBudgetRules(person ?? "me")
          .then((rules) => rules.find((item) => item.id === ruleId))
          .catch(() => undefined);
        setStep(
          rule && rule.category !== row.category
            ? { kind: "other", ownerId, booksAs: rule.category }
            : { kind: "exists", ruleId },
        );
      } else {
        toastCaptainError(copy.toast.couldNotSave, error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function changeOlder(ownerId: string, ruleId: string) {
    setBusy(true);
    try {
      const changed = await immerSoMismatchesClient(
        ruleId,
        ownerId,
        true,
        person,
      );
      setStep({ kind: "saved", ownerId, ruleId, older: 0 });
      setOpen(false);
      toast.success(
        changed === 1
          ? autopilot.toast.appliedOne
          : autopilot.toast.appliedMany(changed),
      );
      if (changed > 0) rowCategory.refresh();
    } catch (error) {
      toastCaptainError(autopilot.toast.applyFailed, error);
    } finally {
      setBusy(false);
    }
  }

  const saved = step.kind === "saved";
  const purpose = t("alwaysAria", {
    label: rowCategory.labelFor(row),
    category,
  });
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && !saved) void prepare();
      }}
    >
      <PopoverTrigger
        className={cn(
          "captain-touch captain-focus-ring inline-flex shrink-0 items-center gap-1 rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground",
          saved ? "text-foreground" : "underline",
          className,
        )}
        aria-label={saved ? undefined : `${t("always")}: ${purpose}`}
        data-testid="budget-row-always"
      >
        {saved ? (
          <Check
            className="size-3.5 shrink-0 text-[var(--captain-gold)]"
            aria-hidden
          />
        ) : null}
        {saved ? t("alwaysOn") : t("always")}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        className="flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 p-4 text-sm"
        aria-label={purpose}
        data-budget-row-category
      >
        <RuleOfferStep
          step={step}
          names={names}
          name={name}
          category={category}
          busy={busy}
          onPick={setPicked}
          onSave={save}
          onChangeOlder={changeOlder}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

function RuleOfferStep({
  step,
  names,
  name,
  category,
  busy,
  onPick,
  onSave,
  onChangeOlder,
  onClose,
}: {
  step: Step;
  names: readonly string[];
  name: string;
  category: string;
  busy: boolean;
  onPick: (name: string) => void;
  onSave: (ownerId: string, replace?: boolean) => Promise<void>;
  onChangeOlder: (ownerId: string, ruleId: string) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations("budget.review");
  const { categoryLabel } = useBudgetCopy();
  switch (step.kind) {
    case "loading":
      return (
        <p className="text-muted-foreground" role="status">
          {t("alwaysLoading")}
        </p>
      );
    case "failed":
      return <p role="alert">{t("alwaysFailed")}</p>;
    case "exists":
      return (
        <>
          <p role="status">{t("alwaysExists")}</p>
          <a
            className="captain-touch captain-focus-ring inline-flex min-h-9 items-center rounded-sm font-medium underline underline-offset-4"
            href={budgetRulesPageHref(step.ruleId, { focus: true })}
          >
            {t("alwaysOpen")}
          </a>
        </>
      );
    case "other":
      return (
        <>
          <p className="font-medium text-foreground" role="status">
            {t("alwaysOther", {
              current: categoryLabel(step.booksAs),
              category,
            })}
          </p>
          <KeepOrChange
            busy={busy}
            onKeep={onClose}
            onChange={() => void onSave(step.ownerId, true)}
            testId="budget-row-always-replace"
          />
        </>
      );
    case "ask":
      return (
        <>
          <p className="font-medium text-foreground">
            {t("alwaysTitle", { category })}
          </p>
          <fieldset className="m-0 space-y-2 border-0 p-0">
            <legend className="mb-2 p-0 captain-type-meta text-muted-foreground">
              {t("alwaysName")}
            </legend>
            <div className="budget-merken-confirm__chips">
              {names.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={option === name}
                  data-active={option === name}
                  className="budget-merken-confirm__chip captain-type-meta"
                  onClick={() => onPick(option)}
                >
                  <span className="truncate">{option}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <Button
            type="button"
            className="captain-button-gold captain-touch h-11 w-full sm:h-10"
            disabled={busy}
            onClick={() => void onSave(step.ownerId)}
            data-testid="budget-row-always-save"
          >
            {t("alwaysSave")}
          </Button>
        </>
      );
    case "saved":
      return (
        <>
          <p
            className="flex items-center gap-1.5 font-medium text-foreground"
            role="status"
          >
            <Check
              className="size-4 shrink-0 text-[var(--captain-gold)]"
              aria-hidden
            />
            {t("alwaysSaved")}
          </p>
          {step.older > 0 ? (
            <>
              <p className="text-muted-foreground">
                {t("alwaysOlder", { count: step.older, category })}
              </p>
              <KeepOrChange
                busy={busy}
                onKeep={onClose}
                onChange={() => void onChangeOlder(step.ownerId, step.ruleId)}
                testId="budget-row-always-older"
              />
            </>
          ) : null}
        </>
      );
  }
}

function KeepOrChange({
  busy,
  onKeep,
  onChange,
  testId,
}: {
  busy: boolean;
  onKeep: () => void;
  onChange: () => void;
  testId: string;
}) {
  const t = useTranslations("budget.review");
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button
        type="button"
        variant="outline"
        className="captain-touch h-11 sm:h-10"
        disabled={busy}
        onClick={onKeep}
      >
        {t("alwaysKeep")}
      </Button>
      <Button
        type="button"
        className="captain-button-gold captain-touch h-11 sm:h-10"
        disabled={busy}
        onClick={onChange}
        data-testid={testId}
      >
        {t("alwaysChange")}
      </Button>
    </div>
  );
}
