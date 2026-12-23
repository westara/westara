"use client";

import {
  ChevronDown,
  ChevronRight,
  type LucideIcon,
  MessageSquareText,
  Signpost,
  Upload,
} from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { useOptionalFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import { BankCsvFileGuide } from "@/components/captain/intelligence/bank-csv-file-guide";
import { Button } from "@/components/ui/button";
import type { BankCsvCopy } from "@/hooks/use-bank-csv-copy";
import {
  type BankCsvReadProblem,
  reportableReadProblem,
} from "@/lib/captain/ai/bank-csv-read-problem-shared";
import { cn } from "@/lib/utils";

type BankCsvReadProblemPanelProps = {
  problems: readonly BankCsvReadProblem[];
  copy: Pick<BankCsvCopy, "readProblem" | "fileGuide">;
  /** The sheet carries this action in its footer. Pages show it here. */
  onChooseOther?: () => void;
  onDropFiles: (files: FileList) => void;
};

function WayOutRow({
  icon: Icon,
  title,
  hint,
  trailing,
  ...button
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  trailing: ReactNode;
} & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="captain-touch captain-focus-ring flex w-full items-center gap-3 rounded-md py-3 text-left transition-colors hover:bg-muted/20"
      {...button}
    >
      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium text-foreground sm:text-sm">
          {title}
        </span>
        <span className="mt-0.5 block captain-type-meta text-muted-foreground">
          {hint}
        </span>
      </span>
      {trailing}
    </button>
  );
}

/** What is wrong with the file, and three ways on: another file, help, report. */
export function BankCsvReadProblemPanel({
  problems,
  copy,
  onChooseOther,
  onDropFiles,
}: BankCsvReadProblemPanelProps) {
  const feedback = useOptionalFeedbackSheet();
  const [guideOpen, setGuideOpen] = useState(false);
  const guideId = useId();
  const report = reportableReadProblem(problems);

  return (
    <section
      aria-label={
        copy.readProblem.problem(problems[0]?.code ?? "no_table").title
      }
      className="space-y-4"
      data-testid="bank-import-read-problem"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        onDropFiles(event.dataTransfer.files);
      }}
    >
      <div
        role="alert"
        className="space-y-4 rounded-xl bg-muted/40 px-4 py-3.5"
      >
        {problems.map((problem, index) => {
          const text = copy.readProblem.problem(problem.code);
          return (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: two dropped files may share a name
              key={`${problem.fileName ?? ""}-${index}`}
              className="space-y-1"
              data-problem={problem.code}
            >
              {problems.length > 1 && problem.fileName ? (
                <p className="truncate captain-type-meta text-muted-foreground">
                  {problem.fileName}
                </p>
              ) : null}
              <h3 className="text-base font-semibold text-foreground text-pretty">
                {text.title}
              </h3>
              <p className="text-[0.9375rem] leading-relaxed text-muted-foreground text-pretty sm:text-sm">
                {text.body}
              </p>
            </div>
          );
        })}
      </div>

      {onChooseOther ? (
        <Button
          type="button"
          variant="gold"
          className="captain-touch h-11 w-full gap-2 sm:h-10 sm:w-auto"
          onClick={onChooseOther}
        >
          <Upload className="size-4" aria-hidden />
          {copy.readProblem.chooseOther}
        </Button>
      ) : null}

      <div className="divide-y divide-border/40">
        <div>
          <WayOutRow
            icon={Signpost}
            title={copy.fileGuide.title}
            hint={copy.fileGuide.hint}
            aria-expanded={guideOpen}
            aria-controls={guideId}
            onClick={() => setGuideOpen((open) => !open)}
            data-testid="bank-import-file-guide-toggle"
            trailing={
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out motion-reduce:transition-none",
                  guideOpen && "rotate-180",
                )}
                aria-hidden
              />
            }
          />
          <div id={guideId} hidden={!guideOpen}>
            <BankCsvFileGuide copy={copy.fileGuide} className="pb-4 pl-8" />
          </div>
        </div>
        {feedback && report ? (
          <WayOutRow
            icon={MessageSquareText}
            title={copy.readProblem.reportTitle}
            hint={copy.readProblem.reportHint}
            onClick={() =>
              feedback.openFeedback({
                topic: "bug",
                body: copy.readProblem.reportBody(report.columns.join("; ")),
              })
            }
            data-testid="bank-import-report-format"
            trailing={
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
            }
          />
        ) : null}
      </div>
    </section>
  );
}
