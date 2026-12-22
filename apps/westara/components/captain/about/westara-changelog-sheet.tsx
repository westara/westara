"use client";

import { getChangelogEntries } from "@captain/marketing-shared/changelog-shared";
import { XIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { markChangelogSeen } from "@/lib/captain/about/westara-changelog-seen";
import { cn } from "@/lib/utils";

const PUBLIC_CHANGELOG_URL = "https://www.westara.io/changelog";

type WestaraChangelogSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function WestaraChangelogSheet({
  open,
  onOpenChange,
}: WestaraChangelogSheetProps) {
  const isMobile = useIsMobile();
  const locale = useLocale();
  const t = useTranslations("nav.userMenu.changelog");
  const entries = getChangelogEntries(locale, 5);

  useEffect(() => {
    if (!open) return;
    markChangelogSeen();
  }, [open]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        showCloseButton={false}
        data-testid="westara-changelog"
        className={cn(
          "captain-sheet flex max-h-[85dvh] flex-col gap-0 overflow-hidden",
          !isMobile && "sm:max-w-md",
        )}
      >
        <SheetClose
          data-testid="westara-changelog-close"
          render={
            <Button
              variant="ghost"
              size="icon"
              className="captain-sheet-dismiss captain-touch absolute top-2 right-2 z-30"
            />
          }
        >
          <XIcon />
          <span className="sr-only">{t("close")}</span>
        </SheetClose>
        <div className={cn("px-4 pr-14 pb-3", isMobile ? "pt-7" : "pt-4")}>
          <SheetTitle className="font-semibold">{t("title")}</SheetTitle>
          <SheetDescription className="mt-1">
            {t("description")}
          </SheetDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <ol className="m-0 list-none space-y-4 p-0">
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  className="border-t border-border/60 pt-4 first:border-t-0 first:pt-0"
                >
                  <p className="captain-type-meta text-muted-foreground">
                    <time dateTime={entry.date}>{entry.dateLabel}</time>
                  </p>
                  <h3 className="mt-1 text-base font-semibold leading-snug text-foreground">
                    {entry.headline}
                  </h3>
                  <p className="captain-type-meta mt-1 text-muted-foreground">
                    {entry.summary}
                  </p>
                  {entry.areas.length > 0 ? (
                    <ul className="mt-2 flex list-none flex-wrap gap-1.5 p-0">
                      {entry.areas.map((area) => (
                        <li
                          key={area.id}
                          className="rounded-full border border-border px-2 py-0.5 text-sm text-muted-foreground"
                        >
                          {area.label}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {entry.footnote ? (
                    <p className="captain-type-meta mt-2 text-muted-foreground">
                      {entry.footnote}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </div>
        <div className="border-t border-border/60 px-4 py-3">
          <a
            href={PUBLIC_CHANGELOG_URL}
            target="_blank"
            rel="noopener"
            data-testid="westara-changelog-all"
            className="captain-touch inline-flex min-h-11 items-center text-sm font-medium text-foreground underline decoration-[var(--captain-gold)]/50 underline-offset-4"
          >
            {t("allUpdates")}
          </a>
        </div>
      </SheetContent>
    </Sheet>
  );
}
