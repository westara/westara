import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Circle, two swooshes, two dots. Decorative. The headline beside it speaks. */
export function IntroSceneStage({
  children,
  className,
  ...rest
}: {
  children: ReactNode;
  compact?: boolean;
  /** Picture only. No circle, swooshes, or dots. */
  plain?: boolean;
  className?: string;
}) {
  // Read from rest (not a defaulted destructure). Safari Fast Refresh has
  // dropped boolean bindings mid-update (JAVASCRIPT-NEXTJS-6W / sibling of plain).
  const plainStage = rest.plain === true;
  const compact = rest.compact === true;
  return (
    <div
      className={cn(
        "intro-scene-stage mx-auto w-full max-w-[16rem]",
        compact && "intro-scene-stage--compact",
        plainStage && "intro-scene-stage--plain",
        className,
      )}
      aria-hidden
    >
      {plainStage ? null : (
        <>
          <div className="intro-scene-circle" />
          <span className="intro-scene-swoosh intro-scene-swoosh--tr" />
          <span className="intro-scene-swoosh intro-scene-swoosh--bl" />
          <span className="intro-scene-dot intro-scene-dot--gold intro-scene-dot--a" />
          <span className="intro-scene-dot intro-scene-dot--b" />
        </>
      )}
      {children}
    </div>
  );
}
