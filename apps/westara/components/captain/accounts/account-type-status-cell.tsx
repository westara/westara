"use client";

import { Wallet } from "lucide-react";

import {
  AccountConnectionBadge,
  AccountDisconnectedIconMark,
} from "@/components/captain/accounts/account-connection-badge";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import {
  ACCOUNTS_TYPE_CELL_CLASS,
  ACCOUNTS_TYPE_STATUS_GUTTER_CLASS,
  accountTypeStatusMark,
} from "@/lib/captain/accounts/accounts-ui-shared";

type AccountTypeStatusCellProps = {
  typeLabel: string;
  connectionStatus?: string | null;
  accountType?: string | null;
  aisRemoteCount?: number;
  aisRemoteLabels?: readonly string[];
  /** Table type column keeps a fixed mark gutter. Lists sit the mark inline. */
  gutter?: boolean;
  /** Flagged tin. The type column shows the gold wallet in the status gutter. */
  portemonnaie?: boolean;
};

/** Status gutter + type label so Bargeld / Depot stack on one edge. */
export function AccountTypeStatusCell({
  typeLabel,
  connectionStatus,
  accountType,
  aisRemoteCount,
  aisRemoteLabels,
  gutter = true,
  portemonnaie = false,
}: AccountTypeStatusCellProps) {
  const copy = useAccountsCopy();
  const statusMark = accountTypeStatusMark({
    connectionStatus,
    portemonnaie,
  });
  const mark =
    statusMark === "wallet" ? (
      <Wallet
        className="size-4 shrink-0 text-[var(--captain-gold)]"
        aria-hidden
      />
    ) : statusMark === "link" ? (
      <AccountConnectionBadge
        connectionStatus={connectionStatus}
        accountType={accountType}
        aisRemoteCount={aisRemoteCount}
        aisRemoteLabels={aisRemoteLabels}
        compact
      />
    ) : (
      <AccountDisconnectedIconMark
        ariaLabel={copy.table.sourceManual}
        whisper
      />
    );
  return (
    <span className={ACCOUNTS_TYPE_CELL_CLASS}>
      {gutter ? (
        <span className={ACCOUNTS_TYPE_STATUS_GUTTER_CLASS}>{mark}</span>
      ) : (
        mark
      )}
      <span className="captain-type-meta leading-none text-muted-foreground">
        {typeLabel}
      </span>
    </span>
  );
}
