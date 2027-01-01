import type { ReactNode } from "react";

import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { cn } from "@/lib/utils";

/** What the bookings say about a field of the sheet, with its answers. */
export function ContractNote({
  title,
  detail,
  testId,
  className,
  children,
}: {
  title: string;
  detail: string;
  testId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn("grid gap-3 rounded-lg bg-muted/50 p-3", className)}
      aria-label={title}
      data-testid={testId}
    >
      <div>
        <p className="text-sm font-medium text-foreground">
          <FormattedNumericText text={title} />
        </p>
        <p className="captain-type-meta text-pretty text-muted-foreground">
          <FormattedNumericText text={detail} />
        </p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}
