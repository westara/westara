"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type SmartFormSectionProps = {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  variant?: "default" | "minimal";
};

export function SmartFormSection({
  title,
  description,
  action,
  children,
  className,
  contentClassName,
  variant = "default",
}: SmartFormSectionProps) {
  const isMinimal = variant === "minimal";

  return (
    <section
      className={cn(
        isMinimal
          ? "captain-form-section--minimal flex flex-col gap-5"
          : "captain-form-section space-y-4",
        className,
      )}
    >
      {title || action ? (
        <div
          className={cn(
            "flex items-center justify-between gap-4",
            isMinimal && "captain-form-section__head",
          )}
        >
          <div className="min-w-0">
            {title ? (
              <h3
                className={cn(
                  isMinimal
                    ? "captain-type-label font-medium text-muted-foreground"
                    : "text-sm font-semibold tracking-tight text-foreground",
                )}
              >
                {title}
              </h3>
            ) : null}
            {!isMinimal && description ? (
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      <div
        className={cn(isMinimal ? "space-y-5" : "space-y-4", contentClassName)}
      >
        {children}
      </div>
    </section>
  );
}
