"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { BudgetRulesIntroArt } from "@/components/captain/budget/budget-rules-intro-art";
import { Button } from "@/components/ui/button";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  BUDGET_RULES_INTRO_SLIDES,
  type BudgetRulesIntroSlideId,
  budgetRulesIntroSlideIndex,
  readBudgetRulesIntroDismissed,
  subscribeBudgetRulesIntroDismissed,
  writeBudgetRulesIntroDismissed,
} from "@/lib/captain/budget/budget-rules-intro-shared";
import { formatEur } from "@/lib/captain/core/formatters";
import { CAPTAIN_EMPTY_BTN_GOLD } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

const SLIDE_COUNT = BUDGET_RULES_INTRO_SLIDES.length;

export function useBudgetRulesIntroDismissed(): boolean {
  return useSyncExternalStore(
    subscribeBudgetRulesIntroDismissed,
    readBudgetRulesIntroDismissed,
    () => false,
  );
}

type BudgetRulesIntroProps = {
  /** Empty library: the gold create action sits under the slides. */
  showCreate: boolean;
  onCreate: () => void;
  /** Quiet actions under the gold button, such as import. */
  children?: ReactNode;
};

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const SLIDE_GRID =
  "md:grid md:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)] md:items-center md:gap-10 xl:grid-cols-[minmax(18rem,26rem)_minmax(0,1fr)]";

export function BudgetRulesIntro({
  showCreate,
  onCreate,
  children,
}: BudgetRulesIntroProps) {
  const autopilotCopy = useBudgetAutopilotCopy();
  const budgetCopy = useBudgetCopy();
  const formatLocale = useFormatLocale();
  const intro = autopilotCopy.guide;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef(0);
  const programmaticRef = useRef(false);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [index, setIndex] = useState(0);

  const rememberLabel = autopilotCopy.saveButton.label;
  const amountLabel = `−${formatEur(150, true, formatLocale)}`;
  const slides: { id: BudgetRulesIntroSlideId; title: string; body: string }[] =
    [
      {
        id: "categories",
        title: intro.categoriesTitle,
        body: intro.categoriesBody,
      },
      {
        id: "transfers",
        title: intro.transfersTitle,
        body: intro.transfersBody,
      },
      {
        id: "booking",
        title: intro.bookingTitle,
        body: intro.bookingBody(rememberLabel),
      },
    ];

  const go = useCallback((next: number) => {
    const el = scrollerRef.current;
    const current = indexRef.current;
    const clamped = Math.min(SLIDE_COUNT - 1, Math.max(0, next));
    indexRef.current = clamped;
    setIndex(clamped);
    if (!el || el.clientWidth <= 0) return;
    const left = clamped * el.clientWidth;
    if (Math.abs(el.scrollLeft - left) < 1) return;
    programmaticRef.current = true;
    const reduced = prefersReducedMotion();
    const distance = Math.abs(clamped - current);
    el.scrollTo({
      left,
      behavior: reduced || distance > 1 ? "auto" : "smooth",
    });
    if (unlockTimerRef.current != null) clearTimeout(unlockTimerRef.current);
    unlockTimerRef.current = setTimeout(
      () => {
        programmaticRef.current = false;
        unlockTimerRef.current = null;
      },
      reduced ? 40 : 520,
    );
  }, []);

  const onScroll = useCallback(() => {
    if (programmaticRef.current) return;
    const el = scrollerRef.current;
    if (!el) return;
    const next = budgetRulesIntroSlideIndex(
      el.scrollLeft,
      el.clientWidth,
      SLIDE_COUNT,
    );
    indexRef.current = next;
    setIndex((current) => (current === next ? current : next));
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const unlock = () => {
      programmaticRef.current = false;
    };
    el.addEventListener("scrollend", unlock);
    return () => {
      el.removeEventListener("scrollend", unlock);
      if (unlockTimerRef.current != null) clearTimeout(unlockTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      const nextWidth = el.clientWidth;
      if (nextWidth === width || nextWidth <= 0) return;
      width = nextWidth;
      el.scrollTo({
        left: indexRef.current * nextWidth,
        behavior: "auto",
      });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  function onKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    go(indexRef.current + (event.key === "ArrowRight" ? 1 : -1));
  }

  return (
    <section
      className="relative w-full min-w-0"
      aria-roledescription="carousel"
      aria-label={intro.regionAria}
      data-testid="budget-rules-intro"
      onKeyDown={onKeyDown}
    >
      <div className="min-w-0 pr-12">
        <div
          ref={scrollerRef}
          onScroll={onScroll}
          className="flex w-full min-w-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-smooth motion-reduce:scroll-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          {slides.map((slide, slideIndex) => {
            const active = slideIndex === index;
            return (
              <div
                key={slide.id}
                className={cn(
                  "flex w-full min-w-full max-w-full shrink-0 snap-start snap-always flex-col items-center gap-4 overflow-x-clip py-1 text-center md:text-left",
                  SLIDE_GRID,
                )}
                aria-hidden={active ? undefined : true}
                inert={active ? undefined : true}
              >
                <BudgetRulesIntroArt
                  slide={slide.id}
                  sheetTitle={budgetCopy.miniSheet.editTitle}
                  expenseLabel={budgetCopy.flowLabel("expense")}
                  incomeLabel={budgetCopy.flowLabel("income")}
                  rememberLabel={rememberLabel}
                  amountLabel={amountLabel}
                />
                <div className="flex min-h-[7.25rem] w-full min-w-0 max-w-2xl flex-col">
                  <h2 className="text-xl leading-snug font-semibold tracking-tight break-words text-foreground md:text-[1.375rem]">
                    {slide.title}
                  </h2>
                  <p className="mt-1.5 text-[0.9375rem] leading-relaxed break-words text-muted-foreground">
                    {slide.body}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={cn("mt-1 grid min-w-0 grid-cols-1 pr-12", SLIDE_GRID)}>
        <div className="hidden md:block" aria-hidden />
        <div className="flex w-full min-w-0 flex-col items-center gap-3 md:items-start">
          <div className="flex items-center">
            <button
              type="button"
              className="captain-focus-ring captain-touch hidden size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-35 md:inline-flex"
              aria-label={intro.prevAria}
              disabled={index === 0}
              onClick={() => go(index - 1)}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <div className="flex items-center">
              {slides.map((slide, slideIndex) => {
                const active = slideIndex === index;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    className="captain-focus-ring captain-touch inline-flex size-11 items-center justify-center rounded-md"
                    aria-label={intro.dotAria(
                      slideIndex + 1,
                      SLIDE_COUNT,
                      slide.title,
                    )}
                    aria-current={active ? "true" : undefined}
                    data-testid="budget-rules-intro-dot"
                    onClick={() => go(slideIndex)}
                  >
                    <span
                      className={cn(
                        "block h-1.5 rounded-full bg-foreground/25 transition-[width,background-color] duration-200 ease-[var(--ease-captain-calm)] motion-reduce:transition-none",
                        active && "w-4 bg-[var(--captain-gold)]",
                        !active && "w-1.5",
                      )}
                    />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="captain-focus-ring captain-touch hidden size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-35 md:inline-flex"
              aria-label={intro.nextAria}
              disabled={index === SLIDE_COUNT - 1}
              onClick={() => go(index + 1)}
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
          {showCreate || children ? (
            <div className="flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-2 md:justify-start">
              {showCreate ? (
                <Button
                  type="button"
                  variant="gold"
                  className={CAPTAIN_EMPTY_BTN_GOLD}
                  onClick={onCreate}
                  data-testid="budget-rules-empty-add"
                >
                  {intro.cta}
                </Button>
              ) : null}
              {children}
            </div>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        className="captain-focus-ring captain-touch absolute top-0 right-0 z-20 inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
        aria-label={intro.dismissAria}
        data-testid="budget-rules-intro-dismiss"
        onClick={() => writeBudgetRulesIntroDismissed()}
      >
        <X className="size-4" aria-hidden />
      </button>
      <p className="sr-only" aria-live="polite">
        {slides[index]?.title}
      </p>
    </section>
  );
}
