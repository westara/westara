import type { ReactNode } from "react";

import { LanguageToggle } from "@/components/captain/language-toggle";
import { ThemeToggle } from "@/components/captain/theme-toggle";
import { cn } from "@/lib/utils";

/** Matched EN/DE + display-mode selectors for auth and onboarding chrome. */
export function AuthFlowUtilities({
  className,
  /** Login/sign-up: EN|DE + single theme icon (not Dunkel/Hell/Auto bar). */
  compact = false,
  globe = false,
}: {
  className?: string;
  compact?: boolean;
  /** A globe before the language code. */
  globe?: boolean;
}) {
  return (
    <div
      className={cn(
        "marketing-header-utilities flex shrink-0 items-center gap-1.5",
        compact && "marketing-header-utilities--compact gap-2",
        className,
      )}
    >
      <LanguageToggle variant="marketing" globe={globe} />
      {/* Icon cycle dark → light → system — ghost icon, no bordered plate. */}
      <ThemeToggle
        variant="icon"
        className={cn(
          "marketing-header-theme shrink-0",
          compact
            ? "marketing-header-icon-btn captain-touch"
            : "size-9 rounded-full border border-border/70 bg-muted/20",
        )}
      />
    </div>
  );
}

type AuthFlowShellProps = {
  children: ReactNode;
  marketing?: ReactNode;
  /** Sovereign flows get a subtle amber wash on the form card border. */
  accent?: "default" | "sovereign";
  className?: string;
};

export type AuthFlowBackgroundProps = {
  className?: string;
};

/**
 * Clean Light page atmosphere — soft gold keylight + warm depth, no graph paper.
 * Static only (no looping motion). Used on welcome / plans / help marketing shells.
 */
export function AuthFlowBackground({
  className,
}: AuthFlowBackgroundProps = {}) {
  return (
    <div
      className={cn(
        "auth-flow-atmosphere pointer-events-none absolute inset-0",
        className,
      )}
      aria-hidden
    >
      <div className="auth-flow-atmosphere-glow" />
      <div className="auth-flow-atmosphere-bloom" />
      <div className="auth-flow-atmosphere-depth" />
    </div>
  );
}

export function AuthFormCard({
  children,
  accent = "default",
  variant = "default",
  className,
}: {
  children: ReactNode;
  accent?: "default" | "sovereign";
  /** Softer card for marketing-site sign-in surfaces. */
  variant?: "default" | "marketing";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "w-full rounded-2xl border p-6 sm:p-8",
        variant === "marketing"
          ? "captain-elevated-panel marketing-auth-card mx-auto max-w-md"
          : "max-w-[420px] border-border/70 bg-card/80 shadow-xl shadow-foreground/5 backdrop-blur-xl",
        accent === "sovereign" && "border-amber-500/25",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function AuthFlowShell({
  children,
  marketing,
  accent = "default",
  className,
}: AuthFlowShellProps) {
  return (
    <div
      className={cn(
        "relative min-h-screen overflow-hidden bg-background",
        accent === "sovereign" &&
          "bg-gradient-to-b from-amber-950/8 via-background to-background",
        className,
      )}
    >
      <AuthFlowBackground />

      <AuthFlowUtilities className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-20 sm:right-6" />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-6xl flex-col lg:flex-row">
        {marketing ? (
          <div className="flex flex-1 flex-col">{marketing}</div>
        ) : null}
        <section className="flex flex-1 items-center justify-center px-6 pb-12 lg:px-12 lg:pb-16">
          {children}
        </section>
      </div>
    </div>
  );
}

export function AuthAlert({
  children,
  variant = "error",
}: {
  children: ReactNode;
  variant?: "error" | "info" | "success";
}) {
  return (
    <p
      className={cn(
        "rounded-lg border px-3 py-2.5 text-sm",
        variant === "error" &&
          "border-destructive/30 bg-destructive/8 text-destructive",
        variant === "info" &&
          "border-border/60 bg-muted/30 text-muted-foreground",
        variant === "success" &&
          "border-emerald-500/30 bg-emerald-500/8 text-emerald-600 dark:text-emerald-400",
      )}
      role={variant === "error" ? "alert" : "status"}
    >
      {children}
    </p>
  );
}
