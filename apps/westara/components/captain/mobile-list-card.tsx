import type { ComponentPropsWithoutRef, KeyboardEvent, ReactNode } from "react";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { cn } from "@/lib/utils";

type MobileListCardProps = {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  as?: "article" | "div";
} & Omit<
  ComponentPropsWithoutRef<"article">,
  "children" | "className" | "onClick"
>;

/** Premium mobile row shell — thumb-friendly, brass border on hover */
export function MobileListCard({
  children,
  className,
  onClick,
  as: Tag = "article",
  ...rest
}: MobileListCardProps) {
  const interactive = onClick != null;

  return (
    <Tag
      {...rest}
      {...(interactive
        ? {
            role: "button",
            tabIndex: 0,
            onClick,
            onKeyDown: (e: KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            },
          }
        : {})}
      className={cn(
        "fleet-command-panel rounded-xl border border-card-line/70 bg-card p-4 shadow-sm sm:p-3.5",
        "transition-[border-color,box-shadow,background-color] duration-200",
        interactive &&
          "captain-touch cursor-pointer hover:border-[var(--captain-gold)]/30 hover:bg-card active:scale-[0.99] motion-reduce:active:scale-100",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

type MobileStatProps = {
  label: string;
  value: ReactNode;
  valueClassName?: string;
  align?: "left" | "right" | "center";
};

export function MobileStat({
  label,
  value,
  valueClassName,
  align = "left",
}: MobileStatProps) {
  return (
    <div
      className={cn(
        "min-w-0",
        align === "right" && "text-right",
        align === "center" && "text-center",
      )}
    >
      <p className="captain-type-label text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 font-mono text-base font-semibold tabular-nums tracking-tight sm:text-sm",
          valueClassName,
        )}
      >
        {typeof value === "string" ? <FormattedAmount text={value} /> : value}
      </p>
    </div>
  );
}
