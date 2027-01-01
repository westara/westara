"use client";

import { ArrowRight } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";

import { CaptainProgress } from "@/components/captain/captain-progress";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatMoney, formatSignedMoney } from "@/lib/captain/core/formatters";
import type { IntroSceneBudgetTone } from "@/lib/captain/intro-scene/intro-scene-demo-data";
import { cn } from "@/lib/utils";

const IntroSceneCurrencyContext = createContext<string>("EUR");

export function IntroSceneCurrencyProvider({
  currency,
  children,
}: {
  currency?: string;
  children: ReactNode;
}) {
  const code = currency?.trim().toUpperCase() || "EUR";
  return (
    <IntroSceneCurrencyContext.Provider value={code}>
      {children}
    </IntroSceneCurrencyContext.Provider>
  );
}

export function useIntroSceneCurrency(): string {
  return useContext(IntroSceneCurrencyContext);
}

const CARD =
  "intro-scene-card relative z-[1] w-full max-w-[15.5rem] rounded-2xl border border-border/70 bg-card p-2.5 shadow-[0_12px_32px_-20px_rgba(0,0,0,0.45)]";

export function SceneCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn(CARD, className)}>{children}</div>;
}

export function SceneAmount({
  amount,
  signed = false,
  precise = true,
  className,
}: {
  amount: number;
  signed?: boolean;
  precise?: boolean;
  className?: string;
}) {
  const locale = useFormatLocale();
  const currency = useIntroSceneCurrency();
  const text = signed
    ? formatSignedMoney(amount, currency, locale)
    : formatMoney(amount, currency, precise, locale);
  return (
    <FormattedAmount
      text={text}
      announce={false}
      className={cn("shrink-0 text-sm tabular-nums text-foreground", className)}
    />
  );
}

const BAR_TONE: Record<IntroSceneBudgetTone, string> = {
  gold: "bg-[var(--captain-gold)]",
  amber: "bg-amber-700 dark:bg-amber-300",
  muted:
    "bg-[color-mix(in_srgb,var(--captain-navy)_55%,var(--background))] dark:bg-[color-mix(in_srgb,var(--captain-navy)_30%,hsl(210_55%_78%))]",
};

/** One fill on mount. CaptainProgress already moves the indicator with transform. */
export function SceneBar({
  value,
  tone,
}: {
  value: number;
  tone: IntroSceneBudgetTone;
}) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    // Next frame for reduced motion too. Sync setState here fails lint.
    const frame = window.requestAnimationFrame(() => setShown(value));
    return () => window.cancelAnimationFrame(frame);
  }, [value]);

  return (
    <CaptainProgress
      value={shown}
      variant="track"
      className="bg-foreground/10"
      indicatorClassName={BAR_TONE[tone]}
    />
  );
}

/** One product mark. Gold is the action. A category tile passes `bare`. */
export function SceneMark({
  children,
  gold = false,
  bare = false,
  label,
}: {
  children: ReactNode;
  gold?: boolean;
  bare?: boolean;
  label?: string;
}) {
  return (
    <span className="flex min-w-0 flex-1 flex-col items-center gap-1">
      {bare ? (
        children
      ) : (
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg",
            gold
              ? "bg-[var(--captain-gold)] text-[var(--captain-on-gold)]"
              : "bg-foreground/8 text-foreground",
          )}
        >
          {children}
        </span>
      )}
      {label ? (
        <span className="line-clamp-2 text-center text-xs leading-snug text-muted-foreground">
          {label}
        </span>
      ) : null}
    </span>
  );
}

export function SceneArrow() {
  return (
    <ArrowRight
      className="mt-2 size-3.5 shrink-0 text-muted-foreground"
      aria-hidden
    />
  );
}
