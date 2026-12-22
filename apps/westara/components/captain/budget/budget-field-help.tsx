"use client";

import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";
import { Label } from "@/components/ui/label";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { cn } from "@/lib/utils";

type BudgetFieldHelpProps = {
  label: string;
  htmlFor?: string;
  help: string;
  tip?: string;
  className?: string;
};

export function BudgetFieldHelp({
  label,
  htmlFor,
  help,
  tip,
  className,
}: BudgetFieldHelpProps) {
  const fieldHelp = useBudgetCopy().fieldHelp;

  return (
    <div className={cn("space-y-1", className)}>
      <div className="flex items-center gap-1.5">
        <Label htmlFor={htmlFor} className="captain-field-label">
          {label}
        </Label>
        <CaptainHelpInfotip
          ariaLabel={fieldHelp.helpAria(label)}
          help={help}
          triggerClassName="size-6"
        />
      </div>
      {tip ? (
        <p className="captain-type-meta text-muted-foreground">{tip}</p>
      ) : null}
    </div>
  );
}

type BudgetSectionHelpProps = {
  title: string;
  help: string;
};

export function BudgetSectionHelp({ title, help }: BudgetSectionHelpProps) {
  const fieldHelp = useBudgetCopy().fieldHelp;

  return (
    <span className="inline-flex items-center gap-1.5">
      {title}
      <CaptainHelpInfotip
        ariaLabel={fieldHelp.aboutAria(title)}
        help={help}
        triggerClassName="size-5 text-muted-foreground/80 hover:text-foreground"
        iconClassName="size-3"
        contentClassName="max-w-[14rem]"
      />
    </span>
  );
}

type BudgetTableHeadHelpProps = {
  /** Column header label (used for aria). */
  label: string;
  help: string;
  className?: string;
};

/**
 * Whisper-level ⓘ for dense table headers (Actuals category summary, etc.).
 * Stops click propagation so it never steals column-sort clicks.
 * Popover so touch users can open help (tooltips cannot).
 */
export function BudgetTableHeadHelp({
  label,
  help,
  className,
}: BudgetTableHeadHelpProps) {
  const fieldHelp = useBudgetCopy().fieldHelp;

  return (
    <CaptainHelpInfotip
      ariaLabel={fieldHelp.helpAria(label)}
      help={help}
      triggerClassName={cn(
        "size-4 text-muted-foreground/65 hover:bg-muted/50 hover:text-muted-foreground",
        "focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40",
        className,
      )}
      iconClassName="size-2.5"
      contentClassName="max-w-[16rem]"
      align="end"
      stopPropagation
    />
  );
}
