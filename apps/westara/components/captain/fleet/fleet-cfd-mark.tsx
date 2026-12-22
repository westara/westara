import { Badge } from "@/components/ui/badge";
import { isCfdBookSymbol } from "@/lib/captain/bridge/treasury-shared";
import { cn } from "@/lib/utils";

type FleetCfdMarkProps = {
  symbol: string;
  label: string;
  className?: string;
};

/** Quiet CFD lot mark on Holdings — omitted when the book ticker is not a CFD. */
export function FleetCfdMark({ symbol, label, className }: FleetCfdMarkProps) {
  if (!isCfdBookSymbol(symbol)) return null;
  return (
    <Badge
      variant="outline"
      className={cn(
        "captain-type-label h-5 shrink-0 px-1.5 font-medium text-muted-foreground",
        className,
      )}
      title={label}
    >
      {label}
    </Badge>
  );
}
