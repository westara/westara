"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AccountTypeMark } from "@/components/captain/accounts/account-type-mark";
import {
  mapSheetLinkedAccountLabel,
  mapSheetPickerAccountTitle,
  mapSheetPickerOwnerGroups,
  mapSheetPickerScanOrder,
} from "@/lib/captain/accounts/accounts-picker-client-shared";
import {
  buildAisCaptainAccountName,
  formatBankAisRemoteHeading,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  type BankAisConnectionRow,
  bankAisIsDownloadFailedMarker,
  bankAisRemoteKindToCaptainType,
  refineAggregationAccountKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  type BankAisTypedAccountRow,
  bankAisIsTypedAccount,
  listTypedAccountsForAisRemote,
} from "@/lib/captain/bank-ais/bank-ais-typed-account-shared";
import {
  accountsForBankAisRemotePicker,
  type BankAisMapAction,
  type BankAisMapDraft,
  bankAisMapShouldSuggestMerge,
  bankAisMapTakenAccountIds,
  bankAisMapTakenByIban,
  bankAisMapTakenCashName,
  listCaptainCashMatchingAisRemote,
  resolveUnmappedBankAisMapDraft,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { cn } from "@/lib/utils";

type CashAccountOption = BankAisTypedAccountRow & {
  name: string;
  accountType: string;
};

const CHOICE_CLASS =
  "captain-touch captain-focus-ring flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-base leading-snug text-foreground sm:text-sm";

/** Kind · IBAN stays together, so a narrow row cannot leave the dot alone. */
function GluedMeta({ meta }: { meta: string }) {
  const [first, ...rest] = meta.split(" · ").filter((part) => part.length > 0);
  if (!first) return null;
  return (
    <p className="captain-type-meta text-muted-foreground">
      <span>{first}</span>
      {rest.map((part) => (
        <span key={part} className="whitespace-nowrap">
          {" · "}
          {part}
        </span>
      ))}
    </p>
  );
}

/**
 * The bank product is already the row title. Repeat it only when the
 * Westara account is a different name. Under another person's heading,
 * that person's name is already on screen.
 */
function linkedAssignmentScan(input: {
  product: string;
  label: string;
  owner: string;
  holder: string;
  groupedOther: boolean;
}): string | null {
  const owner = input.owner.trim();
  const product = input.product.trim();
  const sameProduct =
    input.label === product ||
    (owner.length > 0 && input.label === `${product} · ${owner}`);
  if (
    input.groupedOther &&
    owner.length > 0 &&
    input.holder.trim() === owner &&
    sameProduct
  ) {
    return null;
  }
  if (sameProduct && owner.length > 0) return owner;
  return input.label;
}

export function BankAisMapRemoteRow({
  row,
  item,
  siblings,
  cashAccounts,
  draft,
  showHolderHead,
  holderLabel,
  holderRelation,
  fallbackTitle,
  kindLabel,
  unclear,
  changeLabel,
  actionLabels,
  sentenceSkip,
  pickAccountLabel,
  noMatchLabel,
  accountsReady,
  downloadFailedLabel,
  alreadyAssigned,
  alreadyLinked,
  alreadyLinkedTo,
  twinHint,
  twinHintLink,
  holderCreateFor,
  grokHint,
  typedLinkedHint,
  typedAskHint,
  grokSuggested,
  closeSheet,
  editedRemoteIdsRef,
  setDraft,
  setGrokSuggestedIds,
}: {
  row: BankAisConnectionRow;
  item: BankAisMapDraft;
  siblings: readonly BankAisConnectionRow[];
  cashAccounts: readonly CashAccountOption[];
  draft: Record<string, BankAisMapDraft>;
  showHolderHead: boolean;
  holderLabel: string | null;
  holderRelation: string;
  fallbackTitle: string;
  kindLabel: string | null;
  unclear: string | null;
  changeLabel: string;
  actionLabels: { link: string; create: string; skip: string };
  sentenceSkip: string;
  pickAccountLabel: string;
  noMatchLabel: string;
  /** False while Westara accounts are still loading. An empty list is not "no match" yet. */
  accountsReady: boolean;
  downloadFailedLabel: string;
  alreadyAssigned: (iban: string) => string;
  alreadyLinked: string;
  alreadyLinkedTo: (name: string) => string;
  twinHint: (count: number) => string;
  twinHintLink: string;
  holderCreateFor: (name: string) => string;
  grokHint: string;
  typedLinkedHint: string;
  typedAskHint: string;
  grokSuggested: boolean;
  closeSheet: () => void;
  editedRemoteIdsRef: { current: Set<string> };
  setDraft: (
    update: (
      current: Record<string, BankAisMapDraft>,
    ) => Record<string, BankAisMapDraft>,
  ) => void;
  setGrokSuggestedIds: (update: (ids: string[]) => string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const kind = refineAggregationAccountKind(
    row.remoteKind,
    row.remoteDisplayName,
  );
  const captainType = bankAisRemoteKindToCaptainType(kind);
  const last4Hits = listCaptainCashMatchingAisRemote({
    ibanMasked: row.ibanMasked,
    kind: row.remoteKind,
    holderName: row.remoteHolderName,
    cash: cashAccounts,
  });
  const showMergeHint = bankAisMapShouldSuggestMerge(last4Hits, row.remoteKind);
  const takenIds = bankAisMapTakenAccountIds(draft, row.id);
  const alreadyLinkedName = bankAisMapTakenCashName({
    ibanMasked: row.ibanMasked,
    kind: row.remoteKind,
    holderName: row.remoteHolderName,
    cash: cashAccounts,
    takenIds,
  });
  const heading = formatBankAisRemoteHeading({
    displayName: row.remoteDisplayName,
    kindLabel,
    ibanMasked: row.ibanMasked,
    institutionName: row.institutionName,
    holderName: row.remoteHolderName,
    includeHolder: !showHolderHead,
  });
  const proposedName = buildAisCaptainAccountName({
    displayName: row.remoteDisplayName,
    institutionName: row.institutionName,
    institutionId: row.institutionId,
    ibanMasked: row.ibanMasked,
    ownerLabel: row.remoteHolderName,
    takenNames: cashAccounts
      .filter((account) => account.accountType === captainType)
      .map((account) => account.name),
  });
  const linkedAccount = cashAccounts.find(
    (account) => account.id === item.accountId,
  );
  const typedHint =
    item.action !== "link"
      ? null
      : linkedAccount
        ? bankAisIsTypedAccount(linkedAccount)
          ? typedLinkedHint
          : null
        : listTypedAccountsForAisRemote({
              remote: {
                kind,
                displayName: row.remoteDisplayName,
                holderName: row.remoteHolderName,
              },
              accounts: cashAccounts,
              takenIds,
            }).length > 0
          ? typedAskHint
          : null;
  const pickerAccounts = accountsForBankAisRemotePicker(cashAccounts, kind);
  const noHost = accountsReady && pickerAccounts.length === 0;
  const productTitle = heading.title || fallbackTitle;
  const linkedScan = linkedAccount
    ? linkedAssignmentScan({
        product: productTitle,
        label: mapSheetLinkedAccountLabel(linkedAccount),
        owner: linkedAccount.ownerLabel ?? "",
        holder: holderLabel ?? "",
        groupedOther:
          showHolderHead &&
          holderRelation !== "self" &&
          holderRelation !== "unknown",
      })
    : null;
  const showingNoMatch =
    item.action === "link" && linkedAccount == null && noHost;
  const linkDestination = linkedScan
    ? linkedScan
    : showingNoMatch
      ? open
        ? null
        : noMatchLabel
      : linkedAccount
        ? null
        : pickAccountLabel;
  const destination =
    item.action === "skip"
      ? sentenceSkip
      : item.action === "create"
        ? proposedName
        : item.action === "link"
          ? linkDestination
          : pickAccountLabel;
  const downloadFailed = bankAisIsDownloadFailedMarker(row.lastError);
  const showAssignment =
    destination != null ||
    item.action === "create" ||
    (item.action === "skip" && alreadyLinkedName !== null) ||
    (item.action === "link" && grokSuggested);

  function markEdited() {
    editedRemoteIdsRef.current.add(row.id);
    setGrokSuggestedIds((ids) => ids.filter((id) => id !== row.id));
  }

  function pickAction(action: BankAisMapAction) {
    markEdited();
    setDraft((current) => {
      if (action !== "link") {
        return {
          ...current,
          [row.id]: {
            action,
            accountId: current[row.id]?.accountId ?? null,
          },
        };
      }
      const taken = new Set(
        Object.entries(current)
          .filter(
            ([id, other]) =>
              id !== row.id && other.action === "link" && other.accountId,
          )
          .map(([, other]) => other.accountId as string),
      );
      const resolved = resolveUnmappedBankAisMapDraft({
        ibanMasked: row.ibanMasked,
        kind: row.remoteKind,
        holderName: row.remoteHolderName,
        cash: cashAccounts,
        takenIds: taken,
        householdAlreadyLinked: taken.size > 0,
      });
      const keepId = current[row.id]?.accountId;
      const accountId =
        keepId || (resolved.action === "link" ? resolved.accountId : null);
      return {
        ...current,
        [row.id]: { action: "link", accountId },
      };
    });
    if (action !== "link") setOpen(false);
  }

  function pickAccount(accountId: string) {
    markEdited();
    setDraft((current) => ({
      ...current,
      [row.id]: { action: "link", accountId },
    }));
    setOpen(false);
  }

  const choices: { action: BankAisMapAction; label: string }[] = [
    { action: "link", label: actionLabels.link },
    { action: "create", label: actionLabels.create },
    { action: "skip", label: actionLabels.skip },
  ];

  return (
    <div
      className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 py-3"
      data-testid="bank-ais-map-row"
      data-action={item.action}
    >
      <AccountTypeMark
        type={captainType}
        label={kindLabel || heading.title || fallbackTitle}
        card={kind === "card"}
        variant="well"
        className="col-start-1 row-start-1 mt-0.5"
      />
      <div className="col-start-2 row-start-1 min-w-0 space-y-0.5">
        <p className="text-base font-semibold leading-tight tracking-tight text-pretty text-foreground sm:text-sm">
          {productTitle}
        </p>
        {heading.meta ? <GluedMeta meta={heading.meta} /> : null}
        {kind === "unknown" && unclear ? (
          <p className="captain-type-meta text-pretty text-muted-foreground">
            {unclear}
          </p>
        ) : null}
        {downloadFailed ? (
          <p className="captain-type-meta text-pretty text-muted-foreground">
            {downloadFailedLabel}
          </p>
        ) : null}
        {showMergeHint ? (
          <p className="captain-type-meta leading-snug text-pretty text-muted-foreground">
            {twinHint(last4Hits.length)}
            {" · "}
            <Link
              href="/accounts"
              className="whitespace-nowrap underline-offset-2 hover:text-foreground hover:underline"
              onClick={closeSheet}
            >
              {twinHintLink}
            </Link>
          </p>
        ) : null}
      </div>
      {open ? (
        <div className="bank-ais-map-editor col-span-2 col-start-2 row-start-2 min-w-0">
          {choices.map((choice, index) => {
            const selected = item.action === choice.action;
            const showLinkChoices =
              choice.action === "link" && selected && pickerAccounts.length > 0;
            const showNoHost = choice.action === "link" && selected && noHost;
            const noHostId = `bank-ais-map-no-host-${row.id}`;
            const showCreateDetail = choice.action === "create" && selected;
            const showSkipDetail =
              choice.action === "skip" &&
              selected &&
              alreadyLinkedName !== null;
            return (
              <div
                key={choice.action}
                className={cn(index > 0 && "border-t border-border/40")}
              >
                <button
                  type="button"
                  className={cn(CHOICE_CLASS, selected && "font-medium")}
                  aria-pressed={selected}
                  aria-expanded={
                    choice.action === "link" ? showLinkChoices : undefined
                  }
                  aria-describedby={showNoHost ? noHostId : undefined}
                  onClick={() => pickAction(choice.action)}
                >
                  <span className="min-w-0 flex-1">{choice.label}</span>
                  <Check
                    className={cn(
                      "size-4 shrink-0 text-[var(--captain-gold)]",
                      !selected && "invisible",
                    )}
                    aria-hidden
                  />
                </button>
                {showCreateDetail ? (
                  <div className="space-y-0.5 px-3 pb-2.5">
                    <p className="text-base leading-snug text-pretty text-foreground sm:text-sm">
                      {proposedName}
                    </p>
                    {holderLabel &&
                    (holderRelation === "other" ||
                      holderRelation === "household") ? (
                      <p className="captain-type-meta text-pretty text-muted-foreground">
                        {holderCreateFor(holderLabel)}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {showSkipDetail ? (
                  <p className="captain-type-meta px-3 pb-2.5 text-pretty text-muted-foreground">
                    {alreadyLinkedName
                      ? alreadyLinkedTo(alreadyLinkedName)
                      : alreadyLinked}
                  </p>
                ) : null}
                {choice.action === "link" && selected && grokSuggested ? (
                  <p className="captain-type-meta px-3 pb-1 text-muted-foreground">
                    {grokHint}
                  </p>
                ) : null}
                {showNoHost ? (
                  <p
                    id={noHostId}
                    className="captain-type-meta px-3 pb-2.5 text-pretty text-muted-foreground"
                  >
                    {noMatchLabel}
                  </p>
                ) : null}
                {showLinkChoices ? (
                  <div className="bank-ais-map-editor__accounts">
                    {mapSheetPickerOwnerGroups(pickerAccounts, holderLabel).map(
                      (group, groupIndex) => (
                        <div key={group.owner ?? "none"}>
                          {group.owner ? (
                            <p
                              className={cn(
                                "px-3 pb-1 text-base font-semibold leading-6 text-foreground",
                                groupIndex === 0 ? "pt-2.5" : "pt-3.5",
                              )}
                            >
                              {group.owner}
                            </p>
                          ) : null}
                          <div className="divide-y divide-border/45">
                            {mapSheetPickerScanOrder(
                              group.rows,
                              productTitle,
                            ).map((account) => {
                              const takenBy = bankAisMapTakenByIban({
                                accountId: account.id,
                                exceptRowId: row.id,
                                draft,
                                remotes: siblings,
                              });
                              const title = mapSheetPickerAccountTitle(account);
                              const last4 = account.ibanLast4?.trim();
                              const accountSelected =
                                item.accountId === account.id;
                              return (
                                <button
                                  key={account.id}
                                  type="button"
                                  className={cn(
                                    CHOICE_CLASS,
                                    "items-start",
                                    accountSelected &&
                                      "bg-[color-mix(in_srgb,var(--captain-gold)_7%,transparent)] font-medium",
                                    takenBy &&
                                      !accountSelected &&
                                      "text-muted-foreground",
                                  )}
                                  aria-pressed={accountSelected}
                                  aria-label={
                                    takenBy
                                      ? `${title}${last4 ? `, ····${last4}` : ""}, ${alreadyAssigned(takenBy)}`
                                      : undefined
                                  }
                                  onClick={() => pickAccount(account.id)}
                                >
                                  <AccountTypeMark
                                    type={account.accountType}
                                    label={title}
                                    cashOnHand={account.isPortemonnaie === true}
                                    variant="well"
                                    className="mt-0.5"
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="flex items-baseline gap-3">
                                      <span className="min-w-0 flex-1 truncate">
                                        {title}
                                      </span>
                                      {last4 ? (
                                        <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                                          ····{last4}
                                        </span>
                                      ) : null}
                                    </span>
                                    {takenBy ? (
                                      <span className="captain-type-meta block text-muted-foreground">
                                        {alreadyLinked}
                                      </span>
                                    ) : null}
                                  </span>
                                  <Check
                                    className={cn(
                                      "mt-1 size-4 shrink-0 text-[var(--captain-gold)]",
                                      !accountSelected && "invisible",
                                    )}
                                    aria-hidden
                                  />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : showAssignment ? (
        <div className="bank-ais-map-choice col-span-2 col-start-2 row-start-2 min-w-0 space-y-0.5">
          {destination ? (
            <p
              className={cn(
                "text-base leading-snug text-pretty sm:text-sm",
                item.action === "skip" || showingNoMatch
                  ? "font-medium text-muted-foreground"
                  : "font-medium text-foreground",
              )}
            >
              {destination}
            </p>
          ) : null}
          {item.action === "create" ? (
            <p className="captain-type-meta text-muted-foreground">
              {actionLabels.create}
            </p>
          ) : null}
          {item.action === "skip" && alreadyLinkedName !== null ? (
            <p className="captain-type-meta text-pretty text-muted-foreground">
              {alreadyLinkedName
                ? alreadyLinkedTo(alreadyLinkedName)
                : alreadyLinked}
            </p>
          ) : null}
          {item.action === "create" &&
          holderLabel &&
          (holderRelation === "other" || holderRelation === "household") ? (
            <p className="captain-type-meta text-pretty text-muted-foreground">
              {holderCreateFor(holderLabel)}
            </p>
          ) : null}
          {typedHint ? (
            <p className="captain-type-meta text-pretty text-muted-foreground">
              {typedHint}
            </p>
          ) : null}
          {item.action === "link" && grokSuggested ? (
            <p className="captain-type-meta text-muted-foreground">
              {grokHint}
            </p>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        className="captain-touch captain-focus-ring col-start-3 row-start-1 inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        aria-expanded={open}
        aria-label={`${changeLabel} ${heading.title || fallbackTitle}`}
        onClick={() => setOpen((value) => !value)}
      >
        {changeLabel}
      </button>
    </div>
  );
}
