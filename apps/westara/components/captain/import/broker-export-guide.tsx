"use client";

import { ExternalLink, ListOrdered } from "lucide-react";

import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { useImportCopy } from "@/hooks/use-import-copy";
import { BUDGET_BANK_IMPORT_HELP_HREF } from "@/lib/captain/budget/budget-ui-shared";
import {
  type BrokerPresetId,
  brokerPresetById,
  brokerTemplateHref,
} from "@/lib/captain/import/parsers/broker-presets-shared";
import { cn } from "@/lib/utils";

type BrokerExportGuideProps = {
  broker: BrokerPresetId;
  className?: string;
};

/** Same three steps for every bank. CSV, or CAMT when the bank offers it. */
export function StatementExportGuide({ className }: { className?: string }) {
  const copy = useImportCopy();
  const steps = copy.wizard.statementExport.steps;

  return (
    <div className={cn("space-y-3", className)}>
      <ol className="space-y-2 captain-type-meta text-muted-foreground">
        {steps.map((step, index) => (
          <li key={step.label} className="flex gap-2">
            <span className="font-mono tabular-nums text-muted-foreground">
              {index + 1}.
            </span>
            <span className="text-pretty">
              <span className="font-medium text-foreground">{step.label}</span>
              {step.detail ? ` — ${step.detail}` : null}
            </span>
          </li>
        ))}
      </ol>
      <CaptainHelpTopicLink
        href={BUDGET_BANK_IMPORT_HELP_HREF}
        label={copy.wizard.statementExport.helpLink}
        ariaLabel={copy.wizard.statementExport.helpLinkAria}
      />
    </div>
  );
}

export function BrokerExportGuide({
  broker,
  className,
}: BrokerExportGuideProps) {
  const copy = useImportCopy();
  const preset = brokerPresetById(broker);
  const templateHref = brokerTemplateHref(broker);
  const exportSteps = copy.brokerExportSteps(broker);
  const hint = copy.brokerHint(broker);

  if (preset.exportStepCount === 0 && broker === "auto") {
    return <StatementExportGuide className={className} />;
  }

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center gap-2 text-sm font-medium text-foreground">
        <ListOrdered
          className="size-4 shrink-0 text-[var(--captain-gold)]"
          aria-hidden
        />
        {copy.brokerExportGuide.howToExport(copy.brokerLabel(broker))}
      </div>
      <ol className="space-y-2 captain-type-meta text-muted-foreground">
        {exportSteps.map((step, index) => (
          <li key={step.label} className="flex gap-2">
            <span className="font-mono tabular-nums text-muted-foreground">
              {index + 1}.
            </span>
            <span className="text-pretty">
              <span className="font-medium text-foreground">{step.label}</span>
              {step.detail ? ` — ${step.detail}` : null}
            </span>
          </li>
        ))}
      </ol>
      {hint ? (
        <p className="captain-type-meta text-muted-foreground text-pretty">
          {hint}
        </p>
      ) : null}
      {templateHref ? (
        <a
          href={templateHref}
          download
          className="inline-flex items-center gap-1.5 captain-type-meta font-medium text-[var(--captain-gold-dim)] hover:text-[var(--captain-gold)] hover:underline"
        >
          <ExternalLink className="size-3.5" aria-hidden />
          {copy.brokerExportGuide.downloadExample(
            copy.brokerShortLabel(broker),
          )}
        </a>
      ) : null}
    </div>
  );
}
