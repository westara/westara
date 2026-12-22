"use client";

import { Layers, Plus, ScrollText } from "lucide-react";
import Link from "next/link";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import { Button } from "@/components/ui/button";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { CAPTAIN_EMPTY_BTN_OUTLINE } from "@/lib/captain/core/ui-classes-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type LogbookFilterAccount = {
  id: string;
  name: string;
  color: string | null;
  accountType?: string | null;
};

type LogbookFilteredEmptyProps = {
  accountFilters: string[];
  filterAccounts: LogbookFilterAccount[];
  hasActiveFilters: boolean;
  onAddTransaction?: () => void;
  onClearFilters?: () => void;
};

export function LogbookFilteredEmpty({
  accountFilters,
  filterAccounts,
  hasActiveFilters,
  onAddTransaction,
  onClearFilters,
}: LogbookFilteredEmptyProps) {
  const logbookCopy = useLogbookCopy();
  const account =
    accountFilters.length === 1
      ? filterAccounts.find((entry) => entry.id === accountFilters[0])
      : undefined;

  if (account) {
    return (
      <CaptainEmptyState
        icon={ScrollText}
        title={formatMessage(logbookCopy.empty.accountEmptyTitle, {
          name: logbookCopy.accountDisplayName(account.name),
        })}
        description={logbookCopy.empty.accountEmptyDescription}
      >
        <Button
          variant="gold"
          className="captain-touch h-11 min-h-11 gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
          render={<Link href="/import" />}
        >
          {logbookCopy.empty.importFromBroker}
        </Button>
        {onAddTransaction ? (
          <Button
            variant="outline"
            type="button"
            className="captain-touch h-11 min-h-11 gap-1.5"
            onClick={onAddTransaction}
          >
            <Plus className="size-3.5" aria-hidden />
            {logbookCopy.empty.logTrade}
          </Button>
        ) : null}
        <Button
          variant="outline"
          className="captain-touch h-11 min-h-11 gap-1.5"
          render={<Link href={`/fleet?accountId=${account.id}`} />}
        >
          <Layers className="size-3.5 text-[var(--captain-gold)]" aria-hidden />
          {logbookCopy.empty.viewFleetPositions}
        </Button>
      </CaptainEmptyState>
    );
  }

  return (
    <CaptainEmptyState
      variant="calm"
      picture={<Illustration name="search-no-results" />}
      title={logbookCopy.empty.filteredEmptyTitle}
    >
      {hasActiveFilters && onClearFilters ? (
        <Button
          type="button"
          variant="outline"
          className={CAPTAIN_EMPTY_BTN_OUTLINE}
          onClick={onClearFilters}
        >
          {logbookCopy.empty.filteredEmptyClear}
        </Button>
      ) : null}
    </CaptainEmptyState>
  );
}
