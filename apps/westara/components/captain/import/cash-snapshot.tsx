"use client";

import { CheckCircle2, ChevronDown, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { MoneyAmountField } from "@/components/captain/money-amount-field";
import {
  PROFILE_POPUP_CONTENT_CLASS,
  PROFILE_POPUP_ITEM_CLASS,
  PROFILE_POPUP_TRIGGER_CLASS,
} from "@/components/captain/settings/profile-popup-shared";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Label } from "@/components/ui/label";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useImportCopy } from "@/hooks/use-import-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { isCashSnapshotStaleRefusal } from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import { parseSignedGermanMoneyInput } from "@/lib/captain/core/number-input-shared";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import type { ImportAccountOption } from "@/lib/captain/import/import-transaction-accounts-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_INPUT_CLS,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { ONBOARDING_POST_IMPORT_PATH } from "@/lib/onboarding/onboarding-handoff-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type CashSnapshotProps = {
  cashAccounts: ImportAccountOption[];
  onSaved?: () => void;
  /** Day-0 handoff — after save, land on calm Overview. */
  fromOnboarding?: boolean;
  className?: string;
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const BTN_GOLD = `${LOGBOOK_FORM_BTN_GOLD} captain-focus-ring captain-touch h-11 min-h-11 gap-2 px-4 font-cta sm:h-10 sm:min-h-10`;

export function CashSnapshot({
  cashAccounts,
  onSaved,
  fromOnboarding = false,
  className,
}: CashSnapshotProps) {
  const copy = useImportCopy();
  const router = useRouter();
  const { toastCaptainError } = useCaptainErrorToast();
  const [accountId, setAccountId] = useState(cashAccounts[0]?.id ?? "");
  const [balance, setBalance] = useState("");
  const [asOfDate, setAsOfDate] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  /** Server refused an older as-of (409). Retry with force only on confirm. */
  const [staleMessage, setStaleMessage] = useState<string | null>(null);

  const handleSave = async (force = false) => {
    const balanceEur = parseSignedGermanMoneyInput(balance);
    if (!accountId) {
      toast.error(copy.cash.pickAccount);
      return;
    }
    if (balanceEur == null) {
      toast.error(copy.cash.invalidBalance);
      return;
    }

    await withBusy(setBusy, async () => {
      try {
        const body = await captainFetchJson<{
          ok?: boolean;
          result?: { message: string };
        }>(withHouseholdPersonQuery("/api/import/cash"), {
          method: "POST",
          body: JSON.stringify({
            accountId,
            balanceEur,
            asOfDate,
            ...(force ? { force: true } : {}),
          }),
        });
        setSaved(true);
        toast.success(copy.cash.savedTitle, {
          description: body.result?.message,
        });
        onSaved?.();
        if (fromOnboarding) {
          router.refresh();
          router.push(ONBOARDING_POST_IMPORT_PATH);
        }
      } catch (err) {
        if (
          !force &&
          err instanceof CaptainFetchError &&
          isCashSnapshotStaleRefusal(err)
        ) {
          setStaleMessage(err.message.trim() || copy.cash.staleConfirm);
          return;
        }
        toastCaptainError(copy.cash.saveFailed, err);
      }
    });
  };

  if (cashAccounts.length === 0) {
    return (
      <CaptainEmptyState
        className={className}
        icon={Wallet}
        title={copy.cash.emptyTitle}
        description={copy.cash.emptyDescription}
      >
        <Button
          variant="outline"
          className="captain-touch h-11 min-h-11"
          render={<Link href="/accounts" />}
        >
          {copy.cash.addAccountCta}
        </Button>
      </CaptainEmptyState>
    );
  }

  return (
    <div className={cn("space-y-4", className)}>
      <p className="captain-type-meta text-muted-foreground text-pretty">
        {copy.cash.description}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label
            htmlFor="cash-account-select"
            className="captain-type-meta font-medium text-muted-foreground"
          >
            {copy.cash.accountLabel}
          </Label>
          <DropdownMenu>
            <DropdownMenuTrigger
              id="cash-account-select"
              data-testid="cash-account-select"
              aria-label={`${copy.cash.accountLabel}: ${
                cashAccounts.find((account) => account.id === accountId)
                  ?.name ?? ""
              }`}
              className={cn(
                PROFILE_POPUP_TRIGGER_CLASS,
                "h-11 min-h-11 rounded-lg border-border/65 bg-background px-3.5 text-base sm:h-10 sm:min-h-10 sm:text-sm dark:bg-[var(--surface-2)]",
              )}
            >
              <span className="min-w-0 truncate">
                {cashAccounts.find((account) => account.id === accountId)
                  ?.name ?? copy.cash.pickAccount}
              </span>
              <ChevronDown
                className="size-4 shrink-0 text-muted-foreground"
                strokeWidth={1.75}
                aria-hidden
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={6}
              collisionPadding={8}
              className={cn(
                PROFILE_POPUP_CONTENT_CLASS,
                "w-(--anchor-width) min-w-[14rem] max-w-[calc(100vw-2rem)]",
              )}
            >
              <DropdownMenuRadioGroup
                value={accountId}
                onValueChange={(next) => {
                  setAccountId(next);
                  setSaved(false);
                }}
              >
                {cashAccounts.map((account) => (
                  <DropdownMenuRadioItem
                    key={account.id}
                    value={account.id}
                    className={PROFILE_POPUP_ITEM_CLASS}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {account.name}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <MoneyAmountField
          id="cash-balance-input"
          data-testid="cash-balance-input"
          label={copy.cash.balanceLabel}
          allowNegative
          currencyCode="EUR"
          currencySymbol="€"
          placeholder={copy.cash.balancePlaceholder}
          value={balance}
          onChange={(next) => {
            setBalance(next);
            setSaved(false);
          }}
          labelClassName="captain-type-meta font-medium text-muted-foreground"
        />
        <div className="min-w-0 space-y-2 sm:col-span-2">
          <Label
            htmlFor="cash-date-input"
            className="captain-type-meta font-medium text-muted-foreground"
          >
            {copy.cash.dateLabel}
          </Label>
          <LocaleDateInput
            id="cash-date-input"
            value={asOfDate}
            onChange={(next) => {
              setAsOfDate(next);
              setSaved(false);
            }}
            className={cn(LOGBOOK_FORM_INPUT_CLS, "captain-focus-ring w-full")}
          />
        </div>
      </div>

      <Button
        type="button"
        data-testid="cash-snapshot-save"
        variant="gold"
        className={cn(BTN_GOLD, "w-full sm:w-auto")}
        disabled={busy}
        aria-busy={busy}
        onClick={() => void handleSave()}
      >
        {busy ? copy.cash.saving : copy.cash.saveBalance}
      </Button>

      <AlertDialog
        open={staleMessage != null}
        onOpenChange={(next) => {
          if (!next && !busy) setStaleMessage(null);
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.cash.staleTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {staleMessage ?? copy.cash.staleConfirm}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={busy}
              className={CAPTAIN_DIALOG_ACTION_CLASS}
            >
              {copy.cash.staleCancel}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              className={CAPTAIN_DIALOG_ACTION_CLASS}
              disabled={busy}
              aria-busy={busy}
              data-testid="cash-snapshot-stale-confirm"
              onClick={(event) => {
                event.preventDefault();
                setStaleMessage(null);
                void handleSave(true);
              }}
            >
              {copy.cash.staleForce}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {saved ? (
        <p
          role="status"
          className="flex items-center gap-2 captain-type-meta text-emerald-600 dark:text-emerald-400"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          {copy.cash.savedMessage}
        </p>
      ) : null}
    </div>
  );
}
