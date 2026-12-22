"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  type AccountMergePreview,
  accountMergeChoicesReady,
  accountMergeErrorCopyKey,
} from "@/lib/captain/accounts/account-merge-preview-shared";
import type { AccountMergeResolution } from "@/lib/captain/accounts/account-merge-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { formatDate, formatSignedMoney } from "@/lib/captain/core/formatters";
import { LOGBOOK_FORM_BTN_GOLD } from "@/lib/captain/reports/logbook-form-ui-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type AccountMergeSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: AccountSettingsRow | null;
  candidates: readonly AccountSettingsRow[];
  preferredPartnerId?: string | null;
  onCompleted: (result?: {
    keepAccountId: string;
    dropAccountId: string;
  }) => void;
};

type Step = "pick" | "preview" | "confirm";

function yearOf(iso: string | null | undefined): string | null {
  return iso && /^\d{4}/.test(iso) ? iso.slice(0, 4) : null;
}

function dayOf(iso: string | null | undefined): string | null {
  return iso ? iso.slice(0, 10) : null;
}

function preferredPartnerOf(
  candidates: readonly AccountSettingsRow[],
  preferredPartnerId: string | null,
): string | null {
  if (
    preferredPartnerId &&
    candidates.some((row) => row.id === preferredPartnerId)
  ) {
    return preferredPartnerId;
  }
  return candidates[0]?.id ?? null;
}

type PreviewResult = {
  key: string;
  preview: AccountMergePreview | null;
  errorKey: ReturnType<typeof accountMergeErrorCopyKey> | null;
};

export function AccountMergeSheet(props: AccountMergeSheetProps) {
  const { open, onOpenChange, source, preferredPartnerId = null } = props;
  const isMobile = useIsMobile();
  // The popup unmounts while closed, so every open mounts a fresh flow.
  // A partner-list reload must not restart the open step or selection.
  // A different source or preferred partner still starts over.
  const flowKey = `${source?.id ?? ""}|${preferredPartnerId ?? ""}`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn(
          "captain-sheet flex w-full flex-col overflow-hidden border-[var(--captain-gold)]/15 bg-card p-0",
          isMobile
            ? "max-h-[95dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]"
            : "border-l sm:max-w-md",
        )}
      >
        <AccountMergeFlow key={flowKey} {...props} />
      </SheetContent>
    </Sheet>
  );
}

function AccountMergeFlow({
  open,
  onOpenChange,
  source,
  candidates,
  preferredPartnerId = null,
  onCompleted,
}: AccountMergeSheetProps) {
  const copy = useAccountsCopy().merge;
  const displayName = useAccountDisplayName();
  const formatLocale = useFormatLocale();
  const sourceId = source?.id ?? null;
  const [step, setStep] = useState<Step>("pick");
  const [partnerId, setPartnerId] = useState<string | null>(() =>
    sourceId ? preferredPartnerOf(candidates, preferredPartnerId) : null,
  );
  const [keepOverride, setKeepOverride] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<PreviewResult | null>(
    null,
  );
  const [resolutions, setResolutions] = useState<
    Record<string, AccountMergeResolution>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [submitErrorKey, setSubmitErrorKey] = useState<ReturnType<
    typeof accountMergeErrorCopyKey
  > | null>(null);

  const previewKey =
    open && sourceId && partnerId
      ? `${sourceId}|${partnerId}|${keepOverride ?? ""}`
      : null;

  useEffect(() => {
    if (!previewKey || !sourceId || !partnerId) return;
    let cancelled = false;
    void captainFetchJson<AccountMergePreview>("/api/accounts/merge/preview", {
      method: "POST",
      body: JSON.stringify({
        accountId: sourceId,
        partnerAccountId: partnerId,
        ...(keepOverride ? { keepAccountId: keepOverride } : {}),
      }),
    })
      .then((data) => {
        if (cancelled) return;
        setPreviewResult({ key: previewKey, preview: data, errorKey: null });
        setResolutions({});
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const code = err instanceof CaptainFetchError ? err.code : undefined;
        setPreviewResult({
          key: previewKey,
          preview: null,
          errorKey: accountMergeErrorCopyKey(code),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [previewKey, sourceId, partnerId, keepOverride]);

  // While a new preview loads the previous one stays visible (inputs disabled).
  const preview = previewResult?.preview ?? null;
  const previewLoading =
    previewKey !== null && previewResult?.key !== previewKey;
  const busy = previewLoading || submitting;
  const errorKey =
    submitErrorKey ??
    (previewResult && previewResult.key === previewKey
      ? previewResult.errorKey
      : null);

  function choosePartner(id: string) {
    setSubmitErrorKey(null);
    setKeepOverride(null);
    setPartnerId(id);
  }

  function chooseKeep(id: string) {
    setSubmitErrorKey(null);
    setKeepOverride(id);
  }

  const rowsById = useMemo(() => {
    const map = new Map<string, AccountSettingsRow>();
    if (source) map.set(source.id, source);
    for (const row of candidates) map.set(row.id, row);
    return map;
  }, [source, candidates]);

  const currency = source?.nativeCurrency ?? "EUR";
  const ambiguousIds = preview?.ambiguous.map((row) => row.id) ?? [];
  const choicesReady = accountMergeChoicesReady(ambiguousIds, resolutions);
  const selectedKeep = keepOverride ?? preview?.keepAccountId ?? sourceId;

  async function undo(batchId: string) {
    try {
      await captainFetchJson("/api/accounts/merge/undo", {
        method: "POST",
        body: JSON.stringify({ batchId }),
      });
      captainToast.success(copy.undoDone);
      onCompleted();
    } catch (err: unknown) {
      const code = err instanceof CaptainFetchError ? err.code : undefined;
      captainToast.error(copy[accountMergeErrorCopyKey(code)]);
    }
  }

  async function confirmMerge() {
    if (!preview || !choicesReady) return;
    setSubmitting(true);
    setSubmitErrorKey(null);
    try {
      const result = await captainFetchJson<{
        batchId: string;
        keepAccountId: string;
        dropAccountId: string;
        restoreUntil: string;
      }>("/api/accounts/merge", {
        method: "POST",
        body: JSON.stringify({
          keepAccountId: preview.keepAccountId,
          dropAccountId: preview.dropAccountId,
          resolutions,
        }),
      });
      captainToast.success(copy.toast, {
        action: {
          label: copy.undo,
          onClick: () => {
            void undo(result.batchId);
          },
        },
      });
      onOpenChange(false);
      onCompleted({
        keepAccountId: result.keepAccountId,
        dropAccountId: result.dropAccountId,
      });
    } catch (err: unknown) {
      const code = err instanceof CaptainFetchError ? err.code : undefined;
      setSubmitErrorKey(accountMergeErrorCopyKey(code));
    } finally {
      setSubmitting(false);
    }
  }

  function money(cents: number): string {
    return formatSignedMoney(cents / 100, currency, formatLocale);
  }

  function stayChoice(accountId: string) {
    const row = rowsById.get(accountId);
    const created =
      preview?.keepAccountId === accountId
        ? preview.keepCreatedAt
        : preview?.dropAccountId === accountId
          ? preview.dropCreatedAt
          : null;
    const count =
      preview?.keepAccountId === accountId
        ? preview.keepBookingCount
        : preview?.dropAccountId === accountId
          ? preview.dropBookingCount
          : (row?.actualsCount ?? 0);
    const year = yearOf(created);
    const live =
      preview?.keepAccountId === accountId
        ? preview.keepHasLiveLink
        : preview?.dropAccountId === accountId
          ? preview.dropHasLiveLink
          : Boolean(row?.hasBankLink);
    const last4 =
      row?.ibanLast4 && !row.name.includes(row.ibanLast4)
        ? row.ibanLast4
        : null;
    const name = displayName(row?.name ?? accountId);
    return (
      <label
        key={accountId}
        className={cn(
          "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-border/50 px-3 py-2.5 captain-touch captain-focus-ring",
          selectedKeep === accountId &&
            "border-[var(--captain-gold)]/45 bg-[var(--captain-gold)]/5",
        )}
      >
        <input
          type="radio"
          name="account-merge-keep"
          className="mt-1 size-4 shrink-0 accent-[var(--captain-gold)]"
          checked={selectedKeep === accountId}
          disabled={busy || !preview}
          onChange={() => chooseKeep(accountId)}
        />
        <span className="min-w-0">
          <span className="block text-base font-medium leading-snug text-foreground">
            {preview
              ? `${selectedKeep === accountId ? copy.stays : copy.arrives}: `
              : ""}
            {name}
            {last4 ? ` · ${last4}` : ""}
          </span>
          <span className="mt-0.5 block captain-type-meta leading-snug text-muted-foreground">
            {copy.bookings(count)}
            {year ? ` · ${copy.since(year)}` : ""}
            {` · ${live ? copy.liveLink : copy.noLink}`}
          </span>
        </span>
      </label>
    );
  }

  const stepLabel =
    step === "pick"
      ? copy.stepPick
      : step === "preview"
        ? copy.stepPreview
        : copy.stepConfirm;

  return (
    <>
      <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12 text-left">
        <p className="captain-type-label text-muted-foreground">{stepLabel}</p>
        <SheetTitle className="font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
          {copy.title}
        </SheetTitle>
        <SheetDescription className="sr-only">{copy.title}</SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        {errorKey ? (
          <p className="text-base leading-snug text-destructive" role="alert">
            {copy[errorKey]}
          </p>
        ) : null}

        {candidates.length === 0 ? (
          <p className="text-base leading-snug text-muted-foreground">
            {copy.noPartner}
          </p>
        ) : null}

        {step === "pick" && source && candidates.length > 0 ? (
          <>
            {candidates.length > 1 ? (
              <fieldset className="space-y-2">
                <legend className="bridge-section-label">
                  {copy.partnerLegend}
                </legend>
                {candidates.map((row) => (
                  <label
                    key={row.id}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border/50 px-3 py-2.5 captain-touch captain-focus-ring"
                  >
                    <input
                      type="radio"
                      name="account-merge-partner"
                      className="size-4 shrink-0 accent-[var(--captain-gold)]"
                      checked={partnerId === row.id}
                      disabled={busy}
                      onChange={() => choosePartner(row.id)}
                    />
                    <span className="min-w-0 text-base font-medium leading-snug">
                      {displayName(row.name)}
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : null}
            <fieldset className="space-y-2">
              <legend className="bridge-section-label">
                {copy.pickLegend}
              </legend>
              {sourceId ? stayChoice(sourceId) : null}
              {partnerId ? stayChoice(partnerId) : null}
              {busy ? (
                <p className="captain-type-meta text-muted-foreground">
                  {copy.loading}
                </p>
              ) : null}
            </fieldset>
          </>
        ) : null}

        {step !== "pick" && preview ? (
          <PreviewFacts
            preview={preview}
            copy={copy}
            formatLocale={formatLocale}
            money={money}
            displayName={displayName}
            showChoices={step === "preview"}
            resolutions={resolutions}
            onResolve={(id, value) =>
              setResolutions((prev) => ({ ...prev, [id]: value }))
            }
          />
        ) : null}

        {step === "confirm" ? (
          <p className="text-base leading-snug text-foreground">
            {copy.confirmLead}
          </p>
        ) : null}
      </div>

      <SheetFooter className="shrink-0 flex-col gap-2 border-t border-border/30 px-6 py-4 sm:flex-col">
        <CaptainDecisionRow>
          {step === "pick" ? (
            <button
              type="button"
              className="captain-button captain-button-outline captain-focus-ring h-11 min-h-11 w-full captain-touch"
              onClick={() => onOpenChange(false)}
            >
              {copy.cancel}
            </button>
          ) : (
            <button
              type="button"
              className="captain-button captain-button-outline captain-focus-ring h-11 min-h-11 w-full captain-touch"
              disabled={busy}
              onClick={() => setStep(step === "confirm" ? "preview" : "pick")}
            >
              {copy.back}
            </button>
          )}
          {step === "confirm" ? (
            <button
              type="button"
              className={cn(
                LOGBOOK_FORM_BTN_GOLD,
                "captain-focus-ring h-11 min-h-11 w-full captain-touch",
              )}
              disabled={busy || !choicesReady}
              aria-busy={busy}
              onClick={() => void confirmMerge()}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : null}
              {copy.confirm}
            </button>
          ) : (
            <button
              type="button"
              className={cn(
                LOGBOOK_FORM_BTN_GOLD,
                "captain-focus-ring h-11 min-h-11 w-full captain-touch",
              )}
              disabled={
                busy ||
                !preview ||
                candidates.length === 0 ||
                (step === "preview" && !choicesReady)
              }
              onClick={() => setStep(step === "pick" ? "preview" : "confirm")}
            >
              {copy.next}
            </button>
          )}
        </CaptainDecisionRow>
      </SheetFooter>
    </>
  );
}

function PreviewFacts({
  preview,
  copy,
  formatLocale,
  money,
  displayName,
  showChoices,
  resolutions,
  onResolve,
}: {
  preview: AccountMergePreview;
  copy: ReturnType<typeof useAccountsCopy>["merge"];
  formatLocale: string;
  money: (cents: number) => string;
  displayName: (name: string) => string;
  showChoices: boolean;
  resolutions: Readonly<Record<string, AccountMergeResolution>>;
  onResolve: (id: string, value: AccountMergeResolution) => void;
}) {
  const start = dayOf(preview.windowStart);
  const end = dayOf(preview.windowEnd);
  const balanceDay = dayOf(preview.balanceAsOf);
  const refTotal =
    preview.contractCount + preview.ruleCount + preview.receiptCount;
  return (
    <div className="space-y-3 text-base leading-snug text-foreground">
      <p>
        {start && end && preview.windowDays != null
          ? copy.overlap(
              formatDate(start, formatLocale),
              formatDate(end, formatLocale),
              preview.windowDays,
            )
          : copy.noOverlap}
      </p>
      <p>{copy.dupes(preview.pairCount)}</p>
      <p>{copy.moves(preview.moveCount)}</p>
      {preview.ambiguous.length > 0 ? (
        <div className="space-y-2">
          <p>{copy.ambiguous(preview.ambiguous.length)}</p>
          {showChoices
            ? preview.ambiguous.map((row) => (
                <fieldset
                  key={row.id}
                  className="space-y-2 rounded-md border border-border/50 px-3 py-2.5"
                >
                  <legend className="captain-type-meta text-muted-foreground">
                    {formatDate(row.date, formatLocale)}
                    {" · "}
                    <FormattedAmount
                      text={money(row.amountCents)}
                      className="text-base"
                    />
                    {row.label ? ` · ${row.label}` : ""}
                  </legend>
                  <label className="flex min-h-11 items-center gap-3 captain-touch">
                    <input
                      type="radio"
                      name={`account-merge-${row.id}`}
                      className="size-4 accent-[var(--captain-gold)]"
                      checked={resolutions[row.id] === "keep_both"}
                      onChange={() => onResolve(row.id, "keep_both")}
                    />
                    <span>{copy.keepBoth}</span>
                  </label>
                  <label className="flex min-h-11 items-center gap-3 captain-touch">
                    <input
                      type="radio"
                      name={`account-merge-${row.id}`}
                      className="size-4 accent-[var(--captain-gold)]"
                      checked={resolutions[row.id] === "drop_incoming"}
                      onChange={() => onResolve(row.id, "drop_incoming")}
                    />
                    <span>{copy.dropOne}</span>
                  </label>
                </fieldset>
              ))
            : null}
          {showChoices &&
          !accountMergeChoicesReady(
            preview.ambiguous.map((row) => row.id),
            resolutions,
          ) ? (
            <p className="captain-type-meta text-muted-foreground">
              {copy.needChoice}
            </p>
          ) : null}
        </div>
      ) : null}
      {preview.balanceCents != null ? (
        <p>
          {copy.balance(money(preview.balanceCents))}
          {balanceDay
            ? ` (${copy.balanceFromLink(formatDate(balanceDay, formatLocale))})`
            : ""}
        </p>
      ) : null}
      <p>{copy.nameStays(displayName(preview.keepName))}</p>
      {preview.dropHasLiveLink ? <p>{copy.linkMoves}</p> : null}
      {preview.keepHasLiveLink && preview.dropHasLiveLink ? (
        <p>{copy.oldLinkRevoked}</p>
      ) : null}
      {refTotal > 0 ? (
        <p>
          {copy.refs({
            contracts: preview.contractCount,
            rules: preview.ruleCount,
            receipts: preview.receiptCount,
            name: displayName(preview.keepName),
          })}
        </p>
      ) : null}
    </div>
  );
}
