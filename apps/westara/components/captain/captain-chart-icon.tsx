/**
 * Product chart glyph — one sparkline on a quiet L-axis.
 * Stroke 1.5 · currentColor · 24 viewBox. Not Lucide TrendingUp.
 */
import { cn } from "@/lib/utils";

type CaptainChartIconProps = {
  className?: string;
};

export function CaptainChartIcon({ className }: CaptainChartIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-4 shrink-0", className)}
      role="presentation"
      focusable="false"
      aria-hidden
    >
      <path d="M5.5 4.75v13.75H20" opacity={0.35} />
      <path d="M8 15.25 11 11.5l2.25 1.75L18.25 7.5" />
    </svg>
  );
}
