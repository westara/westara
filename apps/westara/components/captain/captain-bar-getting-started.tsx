"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { CaptainSetupMenu } from "@/components/captain/captain-setup-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBridgeSetupProgress } from "@/hooks/use-bridge-setup-progress";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import {
  activationGoalLabel,
  activationStepsRemaining,
} from "@/lib/captain/bridge/bridge-activation-card-shared";
import {
  BRIDGE_SETUP_HREF,
  BRIDGE_SETUP_OPEN_EVENT,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { setupMenuKeepsHeader } from "@/lib/captain/bridge/bridge-activation-menu-shared";
import { setupChromeRingModel } from "@/lib/captain/bridge/setup-chrome-shared";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import { cn } from "@/lib/utils";

type CaptainBarGettingStartedProps = {
  /** Signed-in captain — enables progress fetch. */
  enabled?: boolean;
};

/** SVG geometry for the 20×20 progress ring (viewBox 0 0 20 20). */
const RING_SIZE = 20;
const RING_STROKE = 1.75;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Same breakpoint as the Hinweise bell: popover on desktop, sheet on phone. */
const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribeDesktop(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/**
 * Server and the hydration paint stay "pending" so the trigger matches.
 * The popover vs sheet choice lands on the next frame.
 */
function useSetupMenuSurface(): "pending" | "desktop" | "phone" {
  return useSyncExternalStore(
    subscribeDesktop,
    () => (window.matchMedia(DESKTOP_QUERY).matches ? "desktop" : "phone"),
    () => "pending",
  );
}

function openBridgeSetup(router: ReturnType<typeof useRouter>) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(BRIDGE_SETUP_OPEN_EVENT));
  }
  router.push(BRIDGE_SETUP_HREF);
}

function SetupRingGlyph({
  ratio,
  complete,
  remainingLabel,
  progressLabel,
}: {
  ratio: number;
  complete: boolean;
  remainingLabel: string;
  progressLabel: string;
}) {
  const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
  return (
    <span className="relative grid size-5 place-items-center" aria-hidden>
      <svg
        width={RING_SIZE}
        height={RING_SIZE}
        viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
        className="col-start-1 row-start-1 size-5 -rotate-90"
        role="presentation"
        focusable="false"
      >
        <title>{progressLabel}</title>
        <circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          fill="none"
          className="captain-bar-setup__track"
          stroke="currentColor"
          strokeWidth={RING_STROKE}
        />
        <circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          fill="none"
          stroke="var(--captain-gold-cta)"
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          className="motion-reduce:transition-none"
          style={{
            transition:
              "stroke-dashoffset var(--duration-captain-step, 200ms) var(--ease-captain-calm, ease)",
          }}
        />
      </svg>
      {complete ? (
        <Check
          className="relative col-start-1 row-start-1 size-2.5 text-[var(--captain-gold-dim)]"
          strokeWidth={2.75}
        />
      ) : (
        <span className="captain-bar-setup__count col-start-1 row-start-1">
          {remainingLabel}
        </span>
      )}
    </span>
  );
}

/**
 * CaptainsBar Getting started beacon.
 * Ring fill = % complete. Opens the Einrichten menu (popover / phone sheet).
 */
export function CaptainBarGettingStarted({
  enabled = true,
}: CaptainBarGettingStartedProps) {
  const copy = useFamilyWealthCopy();
  const router = useRouter();
  const surface = useSetupMenuSurface();
  const [open, setOpen] = useState(false);
  const { showNav, model, refetch } = useBridgeSetupProgress(enabled);

  function onMenuOpenChange(next: boolean) {
    setOpen(next);
    if (next) void refetch();
  }

  if (!enabled || !model) return null;
  if (!showNav && !setupMenuKeepsHeader(model.steps)) return null;

  const remaining =
    model.goalRemaining ?? activationStepsRemaining(model.steps);
  const progressLabel = activationGoalLabel(
    remaining,
    model.goalPromisesNumber ?? true,
    {
      promise: copy.activationGoal,
      promiseOne: copy.activationGoalOne,
      later: copy.activationGoalLater,
      laterOne: copy.activationGoalLaterOne,
      done: copy.activationCompleteTitle,
    },
    (template, count) => formatFamilyWealthMessage(template, { k: count }),
  );
  const goalTotal = model.goalTotal ?? model.total;
  const goalCompleted = model.goalCompleted ?? model.completed;
  const ring = setupChromeRingModel({
    completed: goalCompleted,
    total: goalTotal,
    allResolved: model.allResolved,
  });
  const remainingLabel = remaining > 9 ? "9+" : String(Math.max(0, remaining));
  const ariaLabel = `${copy.activationTitle}. ${progressLabel}`;

  const glyph = (
    <SetupRingGlyph
      ratio={ring.ratio}
      complete={ring.complete}
      remainingLabel={remainingLabel}
      progressLabel={progressLabel}
    />
  );

  const menu = (
    <CaptainSetupMenu
      model={model}
      copy={copy}
      progressLabel={progressLabel}
      clip={surface !== "phone"}
      onNavigate={() => setOpen(false)}
      onOpenOverview={() => {
        setOpen(false);
        openBridgeSetup(router);
      }}
    />
  );

  if (surface === "phone") {
    return (
      <div className="captain-bar-setup">
        <button
          type="button"
          data-testid="captain-bar-getting-started"
          className="captain-bar-action-btn"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => onMenuOpenChange(true)}
        >
          {glyph}
        </button>
        <Sheet open={open} onOpenChange={onMenuOpenChange}>
          <SheetContent
            side="bottom"
            dismiss="drag"
            showCloseButton={false}
            className="captain-setup-menu-sheet gap-0 rounded-t-[1.05rem] bg-card px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <SheetTitle className="sr-only">{copy.activationTitle}</SheetTitle>
            <SheetDescription className="sr-only">
              {progressLabel}
            </SheetDescription>
            {menu}
          </SheetContent>
        </Sheet>
      </div>
    );
  }

  return (
    <div className="captain-bar-setup">
      <Popover open={open} onOpenChange={onMenuOpenChange}>
        <PopoverTrigger
          type="button"
          data-testid="captain-bar-getting-started"
          className={cn("captain-bar-action-btn", open && "text-foreground")}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="dialog"
        >
          {glyph}
        </PopoverTrigger>
        <PopoverContent
          side="bottom"
          align="end"
          sideOffset={8}
          className="captain-setup-menu-popover w-[22.5rem] max-w-[calc(100vw-1.5rem)] rounded-[0.875rem] border-border/80 bg-card px-3 pt-2.5 pb-2 shadow-[0_16px_40px_color-mix(in_srgb,var(--foreground)_16%,transparent)]"
          aria-label={copy.activationTitle}
        >
          {menu}
        </PopoverContent>
      </Popover>
    </div>
  );
}
