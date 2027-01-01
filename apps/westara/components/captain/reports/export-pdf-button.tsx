"use client";

import { FileDown, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps, ReactElement } from "react";

import { AccountsHubActionButton } from "@/components/captain/accounts/accounts-hub-action-button";
import { ReportsPlanNote } from "@/components/captain/reports/reports-plan-note";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CAPTAIN_HEADER_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";
import { useReportsAccess } from "@/providers/captain-reports-access";

type ExportPdfButtonProps = {
  onExport: () => void;
  busy?: boolean;
  disabled?: boolean;
  /** Defaults to "PDF" in a header and "Download PDF" elsewhere. */
  label?: string;
  /** What the PDF holds, for screen readers when the label is only "PDF". */
  ariaLabel?: string;
  /** `header` page header, `card` report card, `row` account sheet. */
  variant?: "header" | "card" | "row";
  testId: string;
  className?: string;
};

/**
 * The one PDF button of the app: page headers, the account sheet and the
 * Berichte cards. Without reports in the plan it opens the plan note instead
 * of exporting.
 */
export function ExportPdfButton({
  onExport,
  busy = false,
  disabled = false,
  label,
  ariaLabel,
  variant = "header",
  testId,
  className,
}: ExportPdfButtonProps) {
  const t = useTranslations("reports.hub");
  const allowed = useReportsAccess();
  const idleLabel =
    label ?? (variant === "header" ? t("pdf") : t("downloadPdf"));
  const shared = {
    type: "button" as const,
    "data-testid": testId,
    "aria-label": busy ? t("preparing") : ariaLabel,
    "aria-busy": busy || undefined,
  };
  const icon = busy ? (
    <Loader2
      className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
      aria-hidden
    />
  ) : (
    <FileDown className="size-4 shrink-0" aria-hidden />
  );

  const face = (props: ComponentProps<typeof Button>): ReactElement =>
    variant === "row" ? (
      <AccountsHubActionButton
        {...props}
        {...shared}
        actionVariant="secondary"
        leading={icon}
      >
        {idleLabel}
      </AccountsHubActionButton>
    ) : (
      <Button
        {...props}
        {...shared}
        variant="outline"
        size="sm"
        className={cn(
          CAPTAIN_HEADER_ACTION_CLASS,
          variant === "card" && "px-4",
          className,
        )}
      >
        {icon}
        <span>{busy && variant === "card" ? t("preparing") : idleLabel}</span>
      </Button>
    );

  if (allowed) {
    return face({ onClick: onExport, disabled: disabled || busy });
  }
  return (
    <Popover>
      <PopoverTrigger render={face({})} />
      <PopoverContent
        align="end"
        className="w-[min(20rem,calc(100vw-2rem))] p-4"
      >
        <ReportsPlanNote />
      </PopoverContent>
    </Popover>
  );
}
