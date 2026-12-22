"use client";

import Link from "next/link";
import { InstitutionLogoMark } from "@/components/captain/accounts/account-type-mark";
import type { CaptainPageMenuItem } from "@/components/captain/captain-page-overflow-menu";
import { CaptainPageOverflowMenu } from "@/components/captain/captain-page-overflow-menu";
import { useConnectionsCopy } from "@/hooks/use-connections-copy";
import type { ConnectionProviderDefinition } from "@/lib/captain/connections/connection-provider-registry-shared";
import type { ConnectionCatalogEntry } from "@/lib/captain/connections/connection-status-shared";
import { LOGBOOK_FORM_BTN_OUTLINE } from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

type ConnectionProviderCardProps = {
  definition: ConnectionProviderDefinition;
  entry: ConnectionCatalogEntry;
  /** Dev-only longer label. The registry name is the default. */
  displayName?: string;
  sandbox: boolean;
  onOpen: () => void;
  onAction: () => void;
  menuItems: CaptainPageMenuItem[];
};

export function ConnectionProviderCard({
  definition,
  entry,
  displayName,
  sandbox,
  onOpen,
  onAction,
  menuItems,
}: ConnectionProviderCardProps) {
  const copy = useConnectionsCopy();
  const name = displayName ?? definition.displayName;
  const actionDisabled =
    entry.action === "coming" || entry.action === "unavailable";
  const actionLabel = copy.actionLabel(entry.action);
  const actionName = `${name}, ${actionLabel}`;
  const category =
    definition.category === "bank" ? copy.categoryBank : copy.categoryBroker;
  const actionClass = cn(
    LOGBOOK_FORM_BTN_OUTLINE,
    "h-8 min-h-8 whitespace-nowrap px-2.5 text-[13px]",
  );

  const actions = (
    <div className="flex shrink-0 items-center gap-1">
      {entry.action === "import" ? (
        <Link
          href="/import"
          className={actionClass}
          aria-label={actionName}
          data-action={entry.action}
        >
          {actionLabel}
        </Link>
      ) : (
        <button
          type="button"
          className={actionClass}
          disabled={actionDisabled}
          aria-label={actionName}
          data-action={entry.action}
          onClick={onAction}
        >
          {actionLabel}
        </button>
      )}
      <CaptainPageOverflowMenu items={menuItems} label={copy.menuMore(name)} />
    </div>
  );

  return (
    <article
      data-testid={`connection-card-${definition.id}`}
      className="@container rounded-lg border border-border/70 bg-card/25 px-3 py-2"
    >
      {/*
        Narrow: name and chip on line 1, promise and status on line 2.
        Wide: status sits on the right of both lines. The name column is
        minmax(0, 1fr), so the button cannot paint over the name.
      */}
      <div className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 @min-[26rem]:grid-cols-[2rem_minmax(0,1fr)_auto]">
        <div className="row-span-2 flex size-8 items-center justify-center self-center overflow-hidden rounded-md border border-border/70 bg-muted/40">
          {definition.logoPath ? (
            <InstitutionLogoMark
              url={definition.logoPath}
              className="size-5 border-0 bg-transparent"
            />
          ) : (
            <span className="text-xs font-medium tracking-tight text-foreground">
              {definition.monogram}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <button
            type="button"
            data-testid={`connection-name-${definition.id}`}
            className="captain-focus-ring max-w-full rounded-sm text-left text-[15px] font-medium leading-5 text-foreground"
            onClick={onOpen}
          >
            {name}
          </button>
          <span className="captain-type-meta shrink-0 rounded-full border border-border/70 px-1.5 py-0.5 text-muted-foreground">
            {category}
          </span>
          {sandbox ? (
            <span className="captain-type-meta shrink-0 text-muted-foreground">
              {copy.sandboxMeta}
            </span>
          ) : null}
        </div>
        <div className="col-start-2 flex min-w-0 items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[13px] leading-5 text-muted-foreground">
            {copy.valueSentence(definition.id)}
          </p>
          <div className="@min-[26rem]:hidden">{actions}</div>
        </div>
        <div className="col-start-3 row-span-2 row-start-1 hidden self-center @min-[26rem]:flex">
          {actions}
        </div>
      </div>
    </article>
  );
}
