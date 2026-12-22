import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Dismiss, then one commit.
 * A narrow footer stacks the commit on top. A wide footer is two equal
 * columns, dismiss on the left. One child spans the row. Three or more
 * stay in document order, full width.
 */
export function CaptainDecisionRow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("captain-decision-row", className)}>
      <div className="captain-decision-row__pair">{children}</div>
    </div>
  );
}
