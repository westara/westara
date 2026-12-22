import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type AuthConversionFormHeaderProps = {
  title: string;
  subtitle?: string;
  /** Optional icon / status disc above the H1 (verify email). */
  lead?: ReactNode;
  className?: string;
  subtitleClassName?: string;
};

/**
 * Shared H1 + subtitle for login / sign-up / verify form column.
 * Keeps optical rhythm identical across the conversion trio.
 */
export function AuthConversionFormHeader({
  title,
  subtitle,
  lead,
  className,
  subtitleClassName,
}: AuthConversionFormHeaderProps) {
  return (
    <header className={cn("text-center", className)}>
      {lead ? <div className="mb-4">{lead}</div> : null}
      <h1 className="auth-conversion-form-title text-balance">{title}</h1>
      {subtitle ? (
        <p
          className={cn(
            "auth-conversion-form-subtitle mx-auto mt-1.5 max-w-[20rem] text-pretty",
            subtitleClassName,
          )}
        >
          {subtitle}
        </p>
      ) : null}
    </header>
  );
}
