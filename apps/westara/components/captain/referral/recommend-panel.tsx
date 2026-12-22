"use client";

import {
  normalizeReferralCode,
  referralMailtoUrl,
  referralWhatsAppUrl,
} from "@captain/marketing-shared/referral-public-shared";
import { Check, Copy, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { ReferralBenefitsGate } from "@/components/captain/referral/referral-benefits";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { recommendCreditStatus } from "@/lib/captain/referral/recommend-status-shared";
import { cn } from "@/lib/utils";

type ReferralShare = {
  code: string;
  disabled: boolean;
  count: number;
  shareUrl: string | null;
  shareText: string | null;
  shareSubject: string | null;
  canManage: boolean;
  /** Free / Solo trial: own credit held until a subscription starts. */
  rewardPending?: boolean;
  /** The server's side of the calendar-year cap. */
  reward?: {
    monthsGranted: number;
    monthsRemaining: number;
    calendarYear: number;
  } | null;
};

type ShareResponse = { ok: true; share: ReferralShare };

type MutateAction = "regenerate" | "disable" | "enable";

/** Where the native share sheet goes: primary on phone, secondary elsewhere. */
export type RecommendShareMode = "primary" | "secondary" | "none";

const COPIED_RESET_MS = 2000;

function displayReferralCode(code: string): string {
  return normalizeReferralCode(code) ?? code;
}

const SECTION_TITLE = "text-base font-semibold tracking-tight text-foreground";

const SECTION_CARD = "rounded-lg border border-border/60 p-4";

const OUTLINE_BUTTON = "captain-button-outline captain-touch h-11 sm:h-10";

const GOLD_BUTTON = "captain-touch h-11 w-full shrink-0 sm:h-10 sm:w-auto";

const LAYOUT = "grid max-w-5xl gap-4 lg:grid-cols-2 lg:items-start";

function subscribeNoop() {
  return () => {};
}

function hasNativeShare(): boolean {
  return (
    typeof navigator !== "undefined" && typeof navigator.share === "function"
  );
}

async function loadReferralShare(): Promise<ReferralShare | null> {
  try {
    const data = await captainFetchJson<ShareResponse>("/api/referral");
    return data.share;
  } catch {
    return null;
  }
}

export function RecommendPanel({
  rewardsEnabled = false,
}: {
  rewardsEnabled?: boolean;
}) {
  const t = useTranslations("pages.recommend");
  const tError = useTranslations("common.error");
  const [share, setShare] = useState<ReferralShare | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** `at` makes a repeat copy of the same kind restart the reset timer. */
  const [copiedEvent, setCopiedEvent] = useState<{
    kind: "link" | "code";
    at: number;
  } | null>(null);
  const copied = copiedEvent?.kind ?? null;
  const [busy, setBusy] = useState(false);
  const isMobile = useIsMobile();
  const nativeShare = useSyncExternalStore(
    subscribeNoop,
    hasNativeShare,
    () => false,
  );
  const shareMode: RecommendShareMode = !nativeShare
    ? "none"
    : isMobile
      ? "primary"
      : "secondary";

  useEffect(() => {
    let cancelled = false;
    void loadReferralShare().then((loaded) => {
      if (cancelled) return;
      if (loaded) setShare(loaded);
      else setLoadFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function retryLoad() {
    setLoadFailed(false);
    const loaded = await loadReferralShare();
    if (loaded) setShare(loaded);
    else setLoadFailed(true);
  }

  useEffect(() => {
    if (!copiedEvent) return;
    const id = window.setTimeout(() => setCopiedEvent(null), COPIED_RESET_MS);
    return () => window.clearTimeout(id);
  }, [copiedEvent]);

  async function mutate(action: MutateAction): Promise<boolean> {
    setBusy(true);
    setError(null);
    setCopiedEvent(null);
    try {
      const data = await captainFetchJson<ShareResponse>("/api/referral", {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      // Regenerate does not reload the reward ledger. Keep the status rows.
      setShare((current) => ({
        ...data.share,
        rewardPending: data.share.rewardPending ?? current?.rewardPending,
        reward: data.share.reward ?? current?.reward ?? null,
      }));
      return true;
    } catch (err) {
      setError(
        err instanceof CaptainFetchError && err.message.trim()
          ? err.message
          : t("error"),
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function copyValue(kind: "link" | "code", value: string | null) {
    if (!value) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(value);
      setCopiedEvent({ kind, at: Date.now() });
    } catch {
      setError(t("error"));
    }
  }

  async function shareLink() {
    if (!share?.shareText) return;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text: share.shareText });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    await copyValue("link", share.shareUrl);
  }

  if (!share) {
    if (loadFailed) {
      return (
        <div className={`${SECTION_CARD} max-w-2xl space-y-3`}>
          <p role="alert" className="text-sm text-destructive">
            {t("error")}
          </p>
          <Button
            type="button"
            variant="outline"
            className={OUTLINE_BUTTON}
            onClick={() => void retryLoad()}
          >
            {tError("tryAgain")}
          </Button>
        </div>
      );
    }
    return <RecommendPanelSkeleton />;
  }

  return (
    <RecommendPanelBody
      share={share}
      rewardsEnabled={rewardsEnabled}
      shareMode={shareMode}
      copied={copied}
      busy={busy}
      error={error}
      onCopyLink={() => void copyValue("link", share.shareUrl)}
      onCopyCode={() => void copyValue("code", displayReferralCode(share.code))}
      onShare={() => void shareLink()}
      onMutate={mutate}
      onClearError={() => setError(null)}
    />
  );
}

/** Same two boxes as the loaded page, so nothing jumps when data lands. */
export function RecommendPanelSkeleton() {
  return (
    <div className={LAYOUT} aria-busy="true">
      <div className={`${SECTION_CARD} space-y-4`}>
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-11 w-full sm:h-10" />
        <div className="flex gap-2">
          <Skeleton className="h-11 w-24 sm:h-10" />
          <Skeleton className="h-11 w-24 sm:h-10" />
        </div>
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-16 w-full" />
      </div>
      <div className={`${SECTION_CARD} space-y-4`}>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    </div>
  );
}

export function RecommendPanelBody({
  share,
  rewardsEnabled,
  shareMode = "none",
  copied,
  busy,
  error,
  onCopyLink,
  onCopyCode,
  onShare,
  onMutate,
  onClearError,
}: {
  share: ReferralShare;
  rewardsEnabled: boolean;
  shareMode?: RecommendShareMode;
  copied: "link" | "code" | null;
  busy: boolean;
  error: string | null;
  onCopyLink: () => void;
  onCopyCode: () => void;
  onShare: () => void;
  onMutate: (action: MutateAction) => Promise<boolean>;
  /** Clears a previous action's error before a new confirm opens. */
  onClearError?: () => void;
}) {
  const t = useTranslations("pages.recommend");
  const [confirm, setConfirm] = useState<"regenerate" | "disable" | null>(null);
  const code = displayReferralCode(share.code);
  const credit = recommendCreditStatus({
    rewardsEnabled,
    pending: share.rewardPending === true,
    monthsGranted: share.reward?.monthsGranted,
  });
  const creditValue =
    credit.kind === "pending"
      ? t("creditsPending")
      : credit.kind === "granted"
        ? t("creditsGranted", { count: credit.months })
        : t("creditsNone");
  const showLinkMenu = share.canManage && !share.disabled;
  const linkMenuRef = useRef<HTMLButtonElement>(null);
  const enableRef = useRef<HTMLButtonElement>(null);

  function openConfirm(kind: "regenerate" | "disable") {
    onClearError?.();
    setConfirm(kind);
  }

  /** Disable unmounts the menu, so focus moves to Turn link on instead. */
  function confirmFinalFocus() {
    return (share.disabled ? enableRef.current : linkMenuRef.current) ?? true;
  }

  async function runConfirmed() {
    if (!confirm) return;
    const ok = await onMutate(confirm);
    if (ok) setConfirm(null);
  }

  const steps = (
    <ol className="list-decimal space-y-2 ps-5 text-base leading-relaxed text-foreground marker:text-muted-foreground sm:text-sm">
      <li>{t("stepShare")}</li>
      <li>{rewardsEnabled ? t("stepSignupPaid") : t("stepSignup")}</li>
      <li>{rewardsEnabled ? t("stepCredit") : t("stepCount")}</li>
    </ol>
  );

  const finePrint = (
    <>
      <p>{t("attribution")}</p>
      <p>{t("privacyLine")}</p>
    </>
  );

  return (
    <div className="space-y-4">
      <div className={LAYOUT}>
        <section
          aria-labelledby="recommend-link-title"
          className={`${SECTION_CARD} space-y-4`}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="recommend-link-title" className={SECTION_TITLE}>
              {t("linkLabel")}
            </h2>
            {showLinkMenu ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  ref={linkMenuRef}
                  type="button"
                  className="captain-bar-action-btn captain-touch -my-2 -me-1"
                  aria-label={t("linkMenu")}
                  disabled={busy}
                  data-testid="recommend-link-menu"
                >
                  <MoreHorizontal className="size-4" aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-52">
                  <DropdownMenuGroup>
                    <DropdownMenuItem
                      className="min-h-11"
                      onClick={() => openConfirm("regenerate")}
                    >
                      {t("regenerate")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="min-h-11"
                      onClick={() => openConfirm("disable")}
                    >
                      {t("disable")}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>

          {share.disabled ? (
            <div className="space-y-4">
              <p className="max-w-prose text-base leading-relaxed text-pretty text-muted-foreground sm:text-sm">
                {t("disabledNote")}
              </p>
              {share.canManage ? (
                <Button
                  ref={enableRef}
                  type="button"
                  variant="gold"
                  className={GOLD_BUTTON}
                  disabled={busy}
                  aria-busy={busy}
                  onClick={() => void onMutate("enable")}
                >
                  {t("enable")}
                </Button>
              ) : null}
            </div>
          ) : share.shareUrl ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="recommend-link"
                  className="text-sm font-medium text-muted-foreground"
                >
                  {t("linkRow")}
                </label>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    id="recommend-link"
                    className="captain-input h-11 min-h-11 min-w-0 flex-1 px-3 font-mono text-base sm:h-10 sm:min-h-10 sm:text-sm"
                    readOnly
                    value={share.shareUrl}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  {shareMode === "primary" ? (
                    <Button
                      type="button"
                      variant="gold"
                      className={GOLD_BUTTON}
                      onClick={onShare}
                    >
                      {t("share")}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="gold"
                      className={GOLD_BUTTON}
                      onClick={onCopyLink}
                    >
                      {copied === "link" ? t("copied") : t("copy")}
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {shareMode === "primary" ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={OUTLINE_BUTTON}
                    onClick={onCopyLink}
                  >
                    {copied === "link" ? t("copied") : t("copy")}
                  </Button>
                ) : null}
                {shareMode === "secondary" ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={OUTLINE_BUTTON}
                    onClick={onShare}
                  >
                    {t("share")}
                  </Button>
                ) : null}
                {share.shareText ? (
                  <Button
                    variant="outline"
                    className={OUTLINE_BUTTON}
                    render={
                      <a
                        href={referralWhatsAppUrl(share.shareText)}
                        target="_blank"
                        rel="noopener noreferrer"
                      />
                    }
                  >
                    {t("whatsApp")}
                  </Button>
                ) : null}
                {share.shareText && share.shareSubject ? (
                  <Button
                    variant="outline"
                    className={OUTLINE_BUTTON}
                    render={
                      <a
                        href={referralMailtoUrl(
                          share.shareSubject,
                          share.shareText,
                        )}
                      />
                    }
                  >
                    {t("email")}
                  </Button>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  {t("inviteLabel")}
                </span>
                <span className="font-mono text-base tracking-wide text-foreground sm:text-sm">
                  {code}
                </span>
                <button
                  type="button"
                  className="captain-bar-action-btn captain-touch"
                  onClick={onCopyCode}
                  aria-label={
                    copied === "code" ? t("copiedCode") : t("copyCode")
                  }
                  data-testid="recommend-copy-code"
                >
                  {copied === "code" ? (
                    <Check
                      className="size-4 text-[var(--captain-gold)]"
                      aria-hidden
                    />
                  ) : (
                    <Copy className="size-4" aria-hidden />
                  )}
                </button>
              </div>
            </div>
          ) : null}

          {/* While a confirm is open its own dialog shows the error. */}
          {error && confirm === null ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <dl
            className="divide-y divide-border/50 border-t border-border/60"
            data-testid="recommend-status"
          >
            <div className="flex items-baseline justify-between gap-4 py-3 last:pb-0">
              <dt className="text-sm text-muted-foreground">
                {t("signupsLabel")}
              </dt>
              <dd className="font-mono text-base tabular-nums text-foreground sm:text-sm">
                {share.count}
              </dd>
            </div>
            {credit.kind === "hidden" ? null : (
              <div className="flex flex-col gap-1 py-3 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                <dt className="shrink-0 text-sm text-muted-foreground">
                  {t("creditsLabel")}
                </dt>
                <dd className="min-w-0 text-base leading-snug sm:text-end sm:text-sm">
                  <p
                    className={cn(
                      credit.kind === "granted"
                        ? "font-medium text-[var(--captain-gold)]"
                        : "text-foreground",
                    )}
                  >
                    {creditValue}
                  </p>
                  {credit.kind === "granted" && credit.pending ? (
                    <p className="text-muted-foreground">
                      {t("creditsPending")}
                    </p>
                  ) : null}
                </dd>
              </div>
            )}
          </dl>
        </section>

        {rewardsEnabled ? (
          <ReferralBenefitsGate
            enabled
            monthsRemaining={share.reward?.monthsRemaining ?? null}
            finePrint={finePrint}
          >
            <div className="space-y-2">
              <h3
                id="recommend-how-title"
                className="text-sm font-medium text-muted-foreground"
              >
                {t("howTitle")}
              </h3>
              {steps}
            </div>
          </ReferralBenefitsGate>
        ) : (
          <section
            aria-labelledby="recommend-how-title"
            className={`${SECTION_CARD} space-y-3`}
          >
            <h2 id="recommend-how-title" className={SECTION_TITLE}>
              {t("howTitle")}
            </h2>
            {steps}
            <div className="max-w-prose space-y-2 border-t border-border/50 pt-3 text-sm leading-relaxed text-pretty text-muted-foreground">
              {finePrint}
            </div>
          </section>
        )}
      </div>

      <Link
        href="/settings/household"
        className="captain-focus-ring captain-touch inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {t("householdLink")}
      </Link>

      <CaptainConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirm(null);
        }}
        title={confirm === "disable" ? t("disableTitle") : t("regenerateTitle")}
        description={
          <div className="space-y-2">
            <p>
              {confirm === "disable" ? t("disableBody") : t("regenerateBody")}
            </p>
            {error ? (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        }
        confirmLabel={confirm === "disable" ? t("disable") : t("regenerate")}
        variant="destructive"
        loading={busy}
        confirmTestId="recommend-confirm"
        finalFocus={confirmFinalFocus}
        onConfirm={runConfirmed}
      />

      <p className="sr-only" aria-live="polite">
        {copied === "link" ? t("copied") : ""}
        {copied === "code" ? t("copiedCode") : ""}
      </p>
    </div>
  );
}
