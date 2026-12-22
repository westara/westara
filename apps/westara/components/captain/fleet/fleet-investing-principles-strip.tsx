"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  INVESTING_PRINCIPLE_IDS,
  INVESTING_PRINCIPLE_NUMERALS,
  INVESTING_PRINCIPLES_PRODUCT_NAME,
} from "@/lib/captain/fleet/investing-principles-shared";

export function FleetInvestingPrinciplesBody() {
  const t = useTranslations("fleet.investingPrinciples");

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-8 pr-14 pb-4 md:px-5 md:pt-6">
      <SheetHeader className="gap-1 p-0">
        <SheetTitle className="text-left text-base font-semibold leading-snug text-foreground md:text-lg">
          {t("sheetTitle")}
        </SheetTitle>
        <SheetDescription className="text-left text-sm !text-[var(--captain-gold-dim)]">
          {t("sheetSubtitle")}
        </SheetDescription>
      </SheetHeader>
      <ol className="mt-4 list-none">
        {INVESTING_PRINCIPLE_IDS.map((id, index) => (
          <li
            key={id}
            className="flex gap-3 border-b border-border/30 py-3 last:border-b-0"
          >
            <span className="w-8 shrink-0 pt-0.5 text-sm italic text-[var(--captain-gold-dim)]">
              {INVESTING_PRINCIPLE_NUMERALS[index]}
            </span>
            <div className="min-w-0">
              <p className="text-base font-semibold leading-snug text-foreground md:text-sm">
                {t(`rules.${id}.title`)}
              </p>
              <p className="captain-type-meta mt-0.5">
                {t(`rules.${id}.oneLiner`)}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-2 border-t border-border/40 pt-4">
        <p
          data-testid="fleet-investing-principles-credit"
          className="text-sm leading-relaxed text-muted-foreground"
        >
          {t("credit")}
        </p>
        <p
          data-testid="fleet-investing-principles-disclaimer"
          className="mt-2 text-sm leading-relaxed text-muted-foreground"
        >
          {t("disclaimer")}
        </p>
      </div>
    </div>
  );
}

/**
 * Quiet education entry on Anlagen and Alle, under the book.
 * The sheet stays inside Finanzwerte chrome: phone bottom sheet,
 * desktop centered dialog.
 */
export function FleetInvestingPrinciplesStrip() {
  const t = useTranslations("fleet.investingPrinciples");
  const [open, setOpen] = useState(false);

  return (
    <>
      <div data-testid="fleet-investing-principles" className="px-1 pt-6">
        <button
          type="button"
          className="group captain-focus-ring captain-touch inline-flex min-h-11 max-w-full flex-wrap items-baseline gap-x-1.5 rounded-sm py-1 text-left md:min-h-0 md:py-0"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <span className="text-sm text-muted-foreground underline decoration-border/60 underline-offset-4 transition-colors duration-captain-whisper ease-captain-calm group-hover:text-foreground">
            {t("entryLink")}
          </span>
          <span className="captain-type-meta">
            {t("entryHint")}
            <span className="text-border/80" aria-hidden>
              {" "}
              ·{" "}
            </span>
            <span data-testid="fleet-investing-principles-product">
              {INVESTING_PRINCIPLES_PRODUCT_NAME}
            </span>
          </span>
        </button>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          dismiss="drag"
          closeLabel={t("closeAria")}
          data-testid="fleet-investing-principles-sheet"
          // lg:! beats [data-side=bottom] inset. left:0 plus -translate-x-1/2
          // shoves the panel halfway off the viewport.
          className="flex max-h-[min(92dvh,44rem)] min-w-0 flex-col gap-0 overflow-hidden rounded-t-2xl p-0 lg:!inset-x-auto lg:!bottom-auto lg:!left-1/2 lg:!top-1/2 lg:!h-auto lg:!max-h-[min(85dvh,40rem)] lg:!w-[min(32rem,calc(100vw-2rem))] lg:!max-w-none lg:!-translate-x-1/2 lg:!-translate-y-1/2 lg:!rounded-2xl lg:!border lg:!border-border lg:!shadow-lg"
        >
          <FleetInvestingPrinciplesBody />
        </SheetContent>
      </Sheet>
    </>
  );
}
