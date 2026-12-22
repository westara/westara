"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  firstNetWorthSnapshotRecord,
  getFirstNetWorthServerSnapshot,
  readFirstNetWorthSnapshot,
  subscribeFirstNetWorthRecord,
  writeFirstNetWorthRecord,
} from "@/lib/captain/bridge/first-net-worth-client-shared";
import {
  type FirstNetWorthFacts,
  type FirstNetWorthRecord,
  resolveFirstNetWorthCardPhase,
} from "@/lib/captain/bridge/first-net-worth-progress-shared";
import { formatMoney } from "@/lib/captain/core/formatters";

type FirstNetWorthProgressCardProps = {
  facts: FirstNetWorthFacts;
};

const ACTIVATION_HEADING_ID = "bridge-activation-heading";
const MAIN_CONTENT_ID = "main-content";

function focusWithoutShift(element: HTMLElement) {
  if (!element.hasAttribute("tabindex")) {
    element.tabIndex = -1;
  }
  element.focus({ preventScroll: true });
}

/** Checklist heading when it is on the page, otherwise the main landmark. */
function focusAfterFirstNetWorthCard(doc: Document) {
  const heading = doc.getElementById(ACTIVATION_HEADING_ID);
  if (heading instanceof HTMLElement) {
    focusWithoutShift(heading);
    return;
  }
  const main = doc.getElementById(MAIN_CONTENT_ID);
  if (main instanceof HTMLElement) {
    focusWithoutShift(main);
  }
}

export function FirstNetWorthProgressCard({
  facts,
}: FirstNetWorthProgressCardProps) {
  const t = useTranslations("familyWealth");
  const formatLocale = useFormatLocale();
  const restoreFocus = useRef(false);
  const snapshot = useSyncExternalStore(
    subscribeFirstNetWorthRecord,
    readFirstNetWorthSnapshot,
    getFirstNetWorthServerSnapshot,
  );
  const { scoped, record } = firstNetWorthSnapshotRecord(snapshot);
  const phase = resolveFirstNetWorthCardPhase(facts, record);

  useEffect(() => {
    if (phase === "progress" && record === "none" && scoped) {
      writeFirstNetWorthRecord("active");
    }
  }, [phase, record, scoped]);

  useEffect(() => {
    if (phase !== "hidden" || !restoreFocus.current) return;
    restoreFocus.current = false;
    focusAfterFirstNetWorthCard(document);
  }, [phase]);

  function hide(next: Exclude<FirstNetWorthRecord, "none">) {
    const before = readFirstNetWorthSnapshot();
    restoreFocus.current = true;
    writeFirstNetWorthRecord(next);
    if (readFirstNetWorthSnapshot() === before) {
      restoreFocus.current = false;
    }
  }

  if (phase === "hidden" || phase === "progress") return null;

  if (facts.total != null) {
    const amount = formatMoney(
      facts.total,
      facts.currency,
      false,
      formatLocale,
    );
    return (
      <section
        className="bridge-activation-panel"
        aria-labelledby="first-net-worth-heading"
        data-testid="first-net-worth-progress"
        data-phase="celebrate"
      >
        <header className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h2
              id="first-net-worth-heading"
              className="font-[family-name:var(--font-captain-display)] text-base font-semibold leading-snug tracking-tight text-foreground"
            >
              {t("firstNetWorthCelebrateTitle")}
            </h2>
            <p className="captain-type-meta text-pretty text-muted-foreground">
              {t("firstNetWorthCelebrateBody")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => hide("celebrated")}
            className="captain-focus-ring captain-touch -mr-1 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/40 hover:text-foreground"
            aria-label={t("firstNetWorthDismiss")}
            data-testid="first-net-worth-dismiss"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>
        <p className="mt-4 text-foreground" data-testid="first-net-worth-total">
          <FormattedAmount text={amount} surface="hero" />
        </p>
        <Button
          variant="gold"
          type="button"
          className="captain-touch mt-4 h-11"
          data-testid="first-net-worth-continue"
          onClick={() => hide("celebrated")}
        >
          {t("firstNetWorthCelebrateClose")}
        </Button>
      </section>
    );
  }

  return null;
}
