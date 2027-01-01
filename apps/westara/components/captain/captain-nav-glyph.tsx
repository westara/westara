import {
  ArrowDownUp,
  ChartNoAxesColumn,
  ListChecks,
  type LucideIcon,
  TrendingUp,
} from "lucide-react";

import { cn } from "@/lib/utils";

/** Open lines have no body: a fill would close them into odd shapes. */
const LINES_ONLY = new Set<LucideIcon>([
  ArrowDownUp,
  ChartNoAxesColumn,
  ListChecks,
  TrendingUp,
]);

/**
 * Symbol of a navigation row, 18 px with the line of the category symbols.
 * The page that is open gets their soft fill, in light and dark.
 */
export function CaptainNavGlyph({
  icon: Icon,
  active = false,
  className,
}: {
  icon: LucideIcon;
  active?: boolean;
  className?: string;
}) {
  return (
    <Icon
      className={cn(
        "size-[1.125rem]",
        active && !LINES_ONLY.has(Icon) && "fill-current [fill-opacity:0.24]",
        className,
      )}
      strokeWidth={1.75}
      aria-hidden="true"
    />
  );
}
