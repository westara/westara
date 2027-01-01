"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { CashBalanceField } from "@/components/captain/accounts/cash-balance-field";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useCashBalanceEntry } from "@/hooks/use-cash-balance-entry";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsMobile } from "@/hooks/use-mobile";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { bridgeNetWorthTodayYmd } from "@/lib/captain/bridge/family-wealth-window-shared";
import { formatDateDayLongMonth } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type CashBalanceSheetProps = {
  account: { id: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
};

/** Asks what is on one bank account today. Nothing else. */
export function CashBalanceSheet({
  account,
  open,
  onOpenChange,
  onSaved,
}: CashBalanceSheetProps) {
  const isMobile = useIsMobile();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        dismiss="drag"
        className={cn(
          "captain-sheet flex flex-col gap-0 overflow-hidden p-0",
          isMobile && "max-h-[95dvh] rounded-t-2xl",
        )}
      >
        {open ? (
          <CashBalanceForm
            key={account.id}
            account={account}
            onDone={() => {
              onOpenChange(false);
              onSaved?.();
            }}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function CashBalanceForm({
  account,
  onDone,
}: {
  account: { id: string; name: string };
  onDone: () => void;
}) {
  const t = useTranslations("accounts.balance");
  const tImport = useTranslations("import");
  const router = useRouter();
  const queryClient = useQueryClient();
  const formatLocale = useFormatLocale();
  const today = bridgeNetWorthTodayYmd();
  const entry = useCashBalanceEntry((done) => {
    toast.success(tImport("cash.savedTitle"), {
      description: done.message,
    });
    // The live total keeps its own copy and would hold the old amount.
    invalidateCaptainBarStats(queryClient);
    router.refresh();
    onDone();
  });
  const submit = () =>
    void entry.submit({ accountId: account.id, asOfDate: today });

  return (
    <>
      <SheetHeader className="shrink-0 space-y-1 px-6 pt-6 pb-2 pr-12 md:px-7">
        <SheetTitle className="font-[family-name:var(--font-captain-display)] text-lg font-semibold tracking-tight text-pretty">
          {t("sheetTitle")}
        </SheetTitle>
        <SheetDescription className="captain-type-meta text-pretty text-muted-foreground">
          {account.name}
        </SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4 md:px-7">
        <CashBalanceField
          entry={entry}
          variant="hero"
          label={t("fieldToday", {
            date: formatDateDayLongMonth(today, formatLocale),
          })}
          onSubmit={submit}
        />
        <p className="mx-auto max-w-xs text-center text-sm text-pretty text-muted-foreground">
          {t("sheetHint")}
        </p>
      </div>
      <div className="shrink-0 border-t border-border/30 bg-card px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-7">
        <Button
          type="button"
          variant="gold"
          className="captain-touch h-11 w-full gap-2 font-medium"
          disabled={entry.busy}
          aria-busy={entry.busy}
          onClick={submit}
          data-testid="cash-balance-save"
        >
          {entry.busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : null}
          {t("save")}
        </Button>
      </div>
    </>
  );
}
