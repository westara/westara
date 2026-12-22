"use client";

import { Plus } from "lucide-react";
import Link from "next/link";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import { Button } from "@/components/ui/button";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import {
  isBtcExchangeAccountType,
  isBtcWalletAccountType,
  isCashAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type FleetFilteredEmptyProps = {
  accountFilters: string[];
  accounts: FleetAccount[];
  hasActiveFilters: boolean;
  onAddPosition?: () => void;
  onClearFilters?: () => void;
};

export function FleetFilteredEmpty({
  accountFilters,
  accounts,
  hasActiveFilters,
  onAddPosition,
  onClearFilters,
}: FleetFilteredEmptyProps) {
  const fleetCopy = useFleetCopy();
  const account =
    accountFilters.length === 1
      ? accounts.find((entry) => entry.id === accountFilters[0])
      : undefined;

  if (account) {
    const isCash = isCashAccountType(account.accountType);
    const isBtcWallet = isBtcWalletAccountType(account.accountType);
    const isBtcExchange = isBtcExchangeAccountType(account.accountType);
    const emptyDescription = isCash
      ? fleetCopy.accountEmptyDescriptionCash
      : isBtcWallet
        ? fleetCopy.accountEmptyDescriptionBtcWallet
        : isBtcExchange
          ? fleetCopy.accountEmptyDescriptionBtc
          : fleetCopy.accountEmptyDescription;
    const emptyCta = isCash
      ? fleetCopy.accountEmptyCtaCash
      : isBtcWallet
        ? fleetCopy.accountEmptyCtaBtcWallet
        : isBtcExchange
          ? fleetCopy.accountEmptyCtaBtc
          : fleetCopy.accountEmptyCtaTrade;
    return (
      <CaptainEmptyState
        variant="calm"
        title={formatMessage(fleetCopy.accountEmptyTitle, {
          name: account.name,
        })}
        description={emptyDescription}
      >
        <Button
          variant="gold"
          className="captain-touch h-11 min-h-11 gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
          render={<Link href="/import" />}
        >
          {fleetCopy.emptyCtaImport}
        </Button>
        {onAddPosition ? (
          <Button
            variant="outline"
            type="button"
            className="captain-touch h-11 min-h-11 gap-1.5"
            onClick={onAddPosition}
          >
            <Plus className="size-3.5" aria-hidden />
            {emptyCta}
          </Button>
        ) : null}
        <Button
          variant="outline"
          className="captain-touch h-11 min-h-11"
          render={<Link href={`/log?accountId=${account.id}`} />}
        >
          {fleetCopy.accountEmptyViewLogbook}
        </Button>
      </CaptainEmptyState>
    );
  }

  return (
    <CaptainEmptyState
      variant="calm"
      picture={<Illustration name="search-no-results" />}
      title={fleetCopy.filteredEmptyTitle}
    >
      {hasActiveFilters && onClearFilters ? (
        <Button
          type="button"
          variant="outline"
          className="captain-touch h-11 min-h-11"
          onClick={onClearFilters}
        >
          {fleetCopy.filteredEmptyClear}
        </Button>
      ) : null}
    </CaptainEmptyState>
  );
}
