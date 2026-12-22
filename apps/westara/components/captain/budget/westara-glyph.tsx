/**
 * Shared Westara symbol frame.
 * viewBox 24 · live art inside 3–21 · stroke 1.5 · round caps · currentColor.
 * No fills except a dot a metaphor needs (coin, pin, tag hole).
 */

import type { ReactNode, SVGProps } from "react";

import { cn } from "@/lib/utils";

export type WestaraSymbolProps = {
  className?: string;
  "aria-hidden"?: boolean | "true";
};

export type WestaraGlyphProps = {
  className?: string;
  children: ReactNode;
} & Omit<SVGProps<SVGSVGElement>, "children" | "viewBox" | "fill" | "stroke">;

export function WestaraGlyph({
  className,
  children,
  ...rest
}: WestaraGlyphProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-[1.375rem] shrink-0", className)}
      role="presentation"
      focusable="false"
      aria-hidden
      {...rest}
    >
      {children}
    </svg>
  );
}
