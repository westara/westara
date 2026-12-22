"use client";

import { Building2, Check, Loader2, Search, X } from "lucide-react";
import type { RefObject } from "react";

import { InstitutionLogoMark } from "@/components/captain/accounts/account-type-mark";
import { PlanUpgradeRescueCard } from "@/components/captain/plan-upgrade-rescue-card";
import { Input } from "@/components/ui/input";
import type { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import type { CaptainSearchCompositionProps } from "@/hooks/use-captain-search-query";
import type { PlanUpgradeRescuePanel } from "@/lib/billing/plan-upgrade-rescue-shared";
import { institutionLogoDisplayUrl } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import type {
  BankAisInstitution,
  BankAisInstitutionConnectPlan,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  BANK_AIS_PICKER_RENDER_CAP,
  bankAisInstitutionPickerMeta,
  bankAisInstitutionSearchIsWide,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { CAPTAIN_SEARCH_INPUT_PROPS } from "@/lib/captain/core/toolbar-ui-shared";
import { CAPTAIN_ACTION_LINK_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

type BankAisCopy = ReturnType<typeof useBankAisCopy>;

/** The sheet scroller is the parent. Embedded mode scrolls the list itself. */
export function scrollConnectBankList(node: HTMLElement | null) {
  if (!node) return;
  const target =
    node.scrollHeight > node.clientHeight + 1 ? node : node.parentElement;
  if (target && target.scrollHeight > target.clientHeight + 1) {
    target.scrollTo({ top: 0 });
  }
}

export function BankAisConnectSearchField({
  searchId,
  query,
  listRefreshing,
  copy,
  onQueryChange,
  compositionProps,
  onFocus,
  onBlur,
}: {
  searchId: string;
  query: string;
  listRefreshing: boolean;
  copy: BankAisCopy;
  onQueryChange: (value: string) => void;
  compositionProps?: CaptainSearchCompositionProps;
  onFocus: () => void;
  onBlur: () => void;
}) {
  return (
    <div className="relative">
      <label className="sr-only" htmlFor={searchId}>
        {copy.searchPlaceholder}
      </label>
      {listRefreshing ? (
        <Loader2
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
          aria-hidden
        />
      ) : (
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
      )}
      <Input
        id={searchId}
        name="bank-ais-institution-search"
        type="search"
        inputMode="search"
        enterKeyHint="search"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={copy.searchPlaceholder}
        className={cn(
          "captain-input captain-touch h-11 pl-9",
          query.trim() ? "pr-11" : "pr-3",
        )}
        {...CAPTAIN_SEARCH_INPUT_PROPS}
        {...compositionProps}
      />
      {query.trim() ? (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onQueryChange("")}
          className="captain-touch captain-focus-ring absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          aria-label={copy.searchClearAria}
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

export function BankAisConnectScopeChoice({
  pressed,
  alreadyOn = false,
  alreadyOnLabel,
  title,
  meta,
  busy = false,
  onToggle,
}: {
  pressed: boolean;
  alreadyOn?: boolean;
  alreadyOnLabel?: string;
  title: string;
  meta?: string;
  busy?: boolean;
  /** Omit on a manage sheet for types that cannot be added. */
  onToggle?: () => void;
}) {
  const selected = pressed && !alreadyOn;
  const caption = alreadyOn ? alreadyOnLabel : meta;
  const rowClass = cn(
    "flex min-h-11 w-full gap-3 rounded-lg border px-3 py-2.5 text-left",
    caption ? "items-start" : "items-center",
  );
  const markClass = cn(
    "flex size-5 shrink-0 items-center justify-center rounded-full border",
    caption && "mt-0.5",
    alreadyOn
      ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
      : selected
        ? "border-[var(--captain-gold)]/45 bg-[var(--captain-gold)]/15 text-[var(--captain-gold)]"
        : "border-border",
  );
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-foreground sm:text-sm sm:font-medium">
          {title}
        </span>
        {caption ? (
          <span
            className={cn(
              "mt-0.5 block text-[0.8125rem] leading-snug sm:text-xs",
              alreadyOn
                ? "font-medium text-emerald-700 dark:text-emerald-300"
                : "captain-type-meta text-muted-foreground",
            )}
          >
            {caption}
          </span>
        ) : null}
      </span>
      <span aria-hidden className={markClass}>
        {busy ? (
          <Loader2 className="size-3 animate-spin" />
        ) : alreadyOn || selected ? (
          <Check className="size-3" strokeWidth={2.75} />
        ) : null}
      </span>
    </>
  );
  if (!onToggle) {
    return (
      <div
        role="status"
        data-connected={alreadyOn ? "true" : undefined}
        aria-label={
          alreadyOn && alreadyOnLabel ? `${title} · ${alreadyOnLabel}` : title
        }
        className={cn(
          rowClass,
          alreadyOn
            ? "border-emerald-500/30 bg-emerald-500/8"
            : "border-border/80",
        )}
      >
        {inner}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={busy}
      className={cn(
        "captain-touch captain-focus-ring transition-colors duration-captain-whisper ease-captain-calm",
        rowClass,
        selected
          ? "border-transparent bg-[color-mix(in_srgb,var(--captain-gold)_10%,transparent)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--captain-gold)_36%,transparent)]"
          : "border-border/80 hover:border-[color-mix(in_srgb,var(--captain-gold)_40%,var(--border))] hover:bg-[color-mix(in_srgb,var(--captain-gold)_8%,transparent)] active:bg-[color-mix(in_srgb,var(--captain-gold)_12%,transparent)]",
        busy && "opacity-70",
      )}
      onClick={onToggle}
    >
      {inner}
    </button>
  );
}

export function BankAisConnectInstitutionMark({
  name,
  logo,
}: {
  name: string;
  logo: string | null;
}) {
  const mark = institutionLogoDisplayUrl(logo, name);
  if (mark) {
    return (
      <InstitutionLogoMark url={mark} className="size-7 border-border/40" />
    );
  }
  return (
    <span
      className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border/40 bg-muted/30 text-muted-foreground"
      aria-hidden
    >
      <Building2 className="size-3.5" />
      <span className="sr-only">{name}</span>
    </span>
  );
}

export function BankAisConnectLeftoverTools({
  selected,
  plan,
  busyId,
  copy,
  onStartLink,
}: {
  selected: BankAisInstitution;
  plan: BankAisInstitutionConnectPlan;
  busyId: string | null;
  copy: BankAisCopy;
  onStartLink: (
    inst: BankAisInstitution,
    options?: { forceFreshImport?: boolean },
  ) => void;
}) {
  if (plan.mode !== "already-on") return null;
  return (
    <div className="space-y-0.5">
      <button
        type="button"
        className={cn(CAPTAIN_ACTION_LINK_CLASS, "disabled:opacity-50")}
        disabled={busyId != null}
        onClick={() => onStartLink(selected, { forceFreshImport: true })}
      >
        {copy.connectAnotherLogin}
      </button>
      <p className="captain-type-meta text-pretty text-muted-foreground">
        {copy.connectAnotherLoginHint}
      </p>
    </div>
  );
}

export function BankAisConnectInstitutionList({
  listRef,
  embedded,
  sheetInset,
  rescue,
  lockRescue,
  connectsEnabled,
  canPick,
  showEtoro,
  showIbkr = false,
  showInitialLoad,
  showEmpty,
  query,
  filtered,
  listRefreshing,
  institutions,
  selectedId,
  homeCountry,
  linkedInstitutionIds,
  copy,
  onDismissRescue,
  onCtaClick,
  searching,
  sandboxAvailable,
  onPickInstitution,
  onStartSandbox,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  embedded: boolean;
  sheetInset: string;
  rescue: PlanUpgradeRescuePanel | null;
  lockRescue: PlanUpgradeRescuePanel | null;
  connectsEnabled: boolean;
  canPick: boolean;
  showEtoro: boolean;
  showIbkr?: boolean;
  showInitialLoad: boolean;
  showEmpty: boolean;
  query: string;
  filtered: readonly BankAisInstitution[];
  listRefreshing: boolean;
  institutions: readonly BankAisInstitution[];
  selectedId: string | null;
  homeCountry: string;
  linkedInstitutionIds: ReadonlySet<string>;
  copy: BankAisCopy;
  onDismissRescue: () => void;
  onCtaClick: () => void;
  searching: boolean;
  sandboxAvailable: boolean;
  onPickInstitution: (inst: BankAisInstitution) => void;
  onStartSandbox: () => void;
}) {
  return (
    <div
      ref={listRef}
      className={cn(
        "flex flex-col gap-1 overscroll-y-contain",
        embedded
          ? "max-h-64 overflow-y-auto pt-1 pb-1 sm:max-h-72"
          : cn("pb-4", sheetInset),
      )}
    >
      {rescue ? (
        <PlanUpgradeRescueCard
          panel={rescue}
          onDismiss={onDismissRescue}
          onCtaClick={onCtaClick}
        />
      ) : null}

      {!connectsEnabled && !lockRescue ? (
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {copy.notAvailable}
        </p>
      ) : null}

      {lockRescue && !rescue ? (
        <PlanUpgradeRescueCard
          panel={lockRescue}
          persistent
          onCtaClick={onCtaClick}
        />
      ) : null}

      {canPick || showEtoro || showIbkr ? (
        <>
          {showInitialLoad ? (
            <p className="flex items-center gap-2 captain-type-meta text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {copy.loadingBanks}
            </p>
          ) : showEmpty ? (
            <p className="captain-type-meta text-muted-foreground">
              {query.trim() ? copy.searchNoMatch : copy.noBanks}
            </p>
          ) : filtered.length === 0 && listRefreshing ? (
            <p className="flex items-center gap-2 captain-type-meta text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {copy.loadingBanks}
            </p>
          ) : (
            <>
              <ul className="space-y-0.5">
                {filtered.slice(0, BANK_AIS_PICKER_RENDER_CAP).map((inst) => {
                  const active = selectedId === inst.id;
                  const meta = bankAisInstitutionPickerMeta(inst, {
                    alwaysShowCountry: bankAisInstitutionSearchIsWide(query),
                    homeCountry,
                  });
                  const alreadyOn = linkedInstitutionIds.has(inst.id);
                  const rowMeta = [
                    meta,
                    alreadyOn ? copy.alreadyLinkedChip : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li key={inst.id}>
                      <button
                        type="button"
                        aria-pressed={active}
                        className={cn(
                          "captain-touch captain-focus-ring flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors",
                          active
                            ? "bg-[color-mix(in_srgb,var(--captain-gold)_10%,transparent)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--captain-gold)_36%,transparent)]"
                            : "hover:bg-muted/40",
                        )}
                        onClick={() => onPickInstitution(inst)}
                      >
                        <BankAisConnectInstitutionMark
                          name={inst.name}
                          logo={inst.logo}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-base font-medium text-foreground sm:text-sm">
                            {inst.name}
                          </span>
                          {rowMeta ? (
                            <span className="block truncate captain-type-meta text-muted-foreground">
                              {rowMeta}
                            </span>
                          ) : null}
                        </span>
                        {active ? (
                          <Check
                            className="size-4 shrink-0 text-[var(--captain-gold)]"
                            aria-hidden
                          />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {filtered.length > BANK_AIS_PICKER_RENDER_CAP ? (
                <p className="captain-type-chrome text-muted-foreground">
                  {BANK_AIS_PICKER_RENDER_CAP} / {filtered.length}
                </p>
              ) : null}
              {listRefreshing &&
              institutions.length === 0 &&
              filtered.length > 0 ? (
                <p className="flex items-center gap-2 captain-type-meta text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  {copy.loadingBanks}
                </p>
              ) : null}
              {!searching &&
              institutions.length > 0 &&
              !bankAisInstitutionSearchIsWide(query) ? (
                <p className="px-2 py-2 captain-type-meta text-muted-foreground">
                  {copy.varietyMore}
                </p>
              ) : null}
            </>
          )}

          {!searching && sandboxAvailable ? (
            <p className="captain-type-meta text-muted-foreground">
              {copy.sandboxHint}{" "}
              <button
                type="button"
                className="font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
                onClick={onStartSandbox}
              >
                {copy.sandboxName}
              </button>
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
