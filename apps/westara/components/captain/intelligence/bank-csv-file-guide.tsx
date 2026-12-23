import type { BankCsvCopy } from "@/hooks/use-bank-csv-copy";
import { cn } from "@/lib/utils";

/** How to get a readable file from the bank, and which banks are recognised. */
export function BankCsvFileGuide({
  copy,
  className,
}: {
  copy: BankCsvCopy["fileGuide"];
  className?: string;
}) {
  return (
    <div
      className={cn(
        "space-y-3 captain-type-meta text-muted-foreground text-pretty",
        className,
      )}
    >
      <ol className="list-decimal space-y-1.5 pl-5 text-foreground">
        {copy.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>
        {copy.banks} {copy.other}
      </p>
    </div>
  );
}
