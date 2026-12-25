"use client";

import { Loader2 } from "lucide-react";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";

import { CashBalanceField } from "@/components/captain/accounts/cash-balance-field";
import { Button } from "@/components/ui/button";
import { useCashBalanceEntry } from "@/hooks/use-cash-balance-entry";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { readAccountSettingsRow } from "@/lib/captain/accounts/accounts-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { bridgeNetWorthTodayYmd } from "@/lib/captain/bridge/family-wealth-window-shared";
import { formatDateDayLongMonth } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";

/** Bookings but no balance: say so and ask for it, only the owner can. */
export function AccountHubMissingBalance({
  account,
  onSaved,
}: {
  account: AccountSettingsRow;
  onSaved: (account: AccountSettingsRow) => void;
}) {
  const t = useTranslations("accounts.balance");
  const tImport = useTranslations("import");
  const formatLocale = useFormatLocale();
  const { data: session } = useSession();
  const today = bridgeNetWorthTodayYmd();
  const entry = useCashBalanceEntry(async (done) => {
    toast.success(tImport("cash.savedTitle"), {
      description: done.message,
    });
    const next = await readAccountSettingsRow(account.id);
    if (next) onSaved(next);
  });
  const mine = account.userId == null || account.userId === session?.user?.id;
  const submit = () =>
    void entry.submit({ accountId: account.id, asOfDate: today });

  return (
    <div className="space-y-4" data-testid="account-balance-missing">
      <p className="text-2xl font-semibold tracking-tight text-foreground">
        {t("unknown")}
      </p>
      {mine ? (
        <>
          <CashBalanceField
            entry={entry}
            label={t("fieldToday", {
              date: formatDateDayLongMonth(today, formatLocale),
            })}
            onSubmit={submit}
          />
          <Button
            type="button"
            variant="outline"
            className="captain-touch h-11 w-full gap-2 sm:w-auto"
            disabled={entry.busy}
            aria-busy={entry.busy}
            onClick={submit}
          >
            {entry.busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {t("save")}
          </Button>
        </>
      ) : null}
    </div>
  );
}
