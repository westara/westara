import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

export function OptionalDetailsSection({
  open,
  onOpenChange,
  summary,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: string;
  children: ReactNode;
}) {
  return (
    <details
      className="captain-form-section--minimal group"
      open={open}
      onToggle={(event) => onOpenChange(event.currentTarget.open)}
    >
      <summary className="captain-type-label cursor-pointer list-none font-medium text-muted-foreground marker:content-none [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-1.5">
          <ChevronRight
            className="size-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-200 group-open:rotate-90"
            aria-hidden
          />
          {summary}
        </span>
      </summary>
      <div className="mt-5 space-y-5">{children}</div>
    </details>
  );
}
