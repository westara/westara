"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { SettingsContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { CryptoDonationPanel } from "@/components/captain/crypto-donation-panel";
import { MoneyAmountField } from "@/components/captain/money-amount-field";
import { ProfileSectionCard } from "@/components/captain/profile-section-card";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useAppLegalPageHrefs } from "@/hooks/use-app-legal-hrefs";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type {
  DonationKind,
  SupportPanelSnapshot,
} from "@/lib/billing/billing-shared";
import { stripCheckoutResultQuery } from "@/lib/billing/checkout-return-shared";
import {
  isSupportAmountCents,
  SUPPORT_AMOUNTS,
  supportEurosToCents,
} from "@/lib/billing/support-amount-shared";
import { WESTARA_SOURCE_CODE_URL } from "@/lib/captain/about/westara-about-shared";
import { parseBudgetMoneyInput } from "@/lib/captain/budget/budget-money-input-shared";
import { formatDateTime, formatEur } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

function chosenSupportCents(
  kind: DonationKind,
  customOpen: boolean,
  raw: string,
  chipCents: number,
): number | null {
  if (!customOpen) return chipCents;
  const euros = parseBudgetMoneyInput(raw);
  if (euros == null) return null;
  const cents = supportEurosToCents(euros);
  if (cents == null || !isSupportAmountCents(kind, cents)) return null;
  return cents;
}

function SupportGiftColumn({
  kind,
  title,
  hint,
  busy,
  disabled,
  already,
  onCheckout,
}: {
  kind: DonationKind;
  title: string;
  hint: string;
  busy: boolean;
  disabled: boolean;
  already?: boolean;
  onCheckout: (kind: DonationKind, amountCents: number) => void;
}) {
  const t = useTranslations("pages.settingsSupport.card");
  const tError = useTranslations("common.error");
  const formatLocale = useFormatLocale();
  const bounds = SUPPORT_AMOUNTS[kind];
  const [chipCents, setChipCents] = useState(bounds.defaultCents);
  const [customOpen, setCustomOpen] = useState(false);
  const [raw, setRaw] = useState("");
  const amountCents = chosenSupportCents(kind, customOpen, raw, chipCents);
  const submitLabel =
    amountCents == null
      ? title
      : kind === "recurring"
        ? t("giveMonthly", {
            amount: formatEur(amountCents / 100, true, formatLocale),
          })
        : t("giveOnce", {
            amount: formatEur(amountCents / 100, true, formatLocale),
          });
  const range = t("range", {
    min: formatEur(bounds.minCents / 100, false, formatLocale),
    max: formatEur(bounds.maxCents / 100, false, formatLocale),
  });
  const rangeId = `support-range-${kind}`;

  if (already) {
    return (
      <div className="space-y-1">
        <p className="text-base font-medium text-foreground">{title}</p>
        <p className="captain-type-meta text-muted-foreground">{hint}</p>
        <p className="captain-type-meta text-muted-foreground">
          {t("alreadyMonthly")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <p className="text-base font-medium text-foreground">{title}</p>
        <p className="captain-type-meta text-muted-foreground">{hint}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {bounds.suggestedCents.map((cents) => {
          const selected = !customOpen && chipCents === cents;
          const label = formatEur(cents / 100, false, formatLocale);
          return (
            <button
              key={cents}
              type="button"
              aria-pressed={selected}
              disabled={disabled || busy}
              className={cn(
                "captain-touch captain-focus-ring inline-flex h-11 min-w-16 items-center justify-center rounded-full border px-3",
                selected
                  ? "border-[var(--captain-gold)] bg-[var(--captain-gold)]/10 text-foreground"
                  : "border-border text-foreground",
              )}
              onClick={() => {
                setCustomOpen(false);
                setChipCents(cents);
              }}
            >
              <FormattedAmount text={label} className="text-base" />
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={customOpen}
          disabled={disabled || busy}
          className={cn(
            "captain-touch captain-focus-ring inline-flex h-11 items-center justify-center rounded-full border px-3 text-base",
            customOpen
              ? "border-[var(--captain-gold)] bg-[var(--captain-gold)]/10 text-foreground"
              : "border-border text-foreground",
          )}
          onClick={() => setCustomOpen(true)}
        >
          {t("other")}
        </button>
      </div>
      {customOpen ? (
        <MoneyAmountField
          id={`support-amount-${kind}`}
          label={t("customLabel")}
          value={raw}
          onChange={setRaw}
          parseValue={parseBudgetMoneyInput}
          aria-invalid={raw.trim().length > 0 && amountCents == null}
          aria-describedby={rangeId}
          disabled={disabled || busy}
        />
      ) : null}
      <p
        id={rangeId}
        className={cn(
          "captain-type-meta",
          raw.trim().length > 0 && customOpen && amountCents == null
            ? "text-destructive"
            : "text-muted-foreground",
        )}
        role={
          raw.trim().length > 0 && customOpen && amountCents == null
            ? "alert"
            : undefined
        }
      >
        {raw.trim().length > 0 && customOpen && amountCents == null
          ? tError("support.amount", {
              min: formatEur(bounds.minCents / 100, false, formatLocale),
              max: formatEur(bounds.maxCents / 100, false, formatLocale),
            })
          : range}
      </p>
      <Button
        type="button"
        variant="outline"
        className="captain-touch captain-button-outline h-11 w-full sm:w-auto"
        disabled={disabled || busy || amountCents == null}
        onClick={() => {
          if (amountCents == null) return;
          onCheckout(kind, amountCents);
        }}
      >
        {busy ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t("opening")}
          </>
        ) : (
          submitLabel
        )}
      </Button>
    </div>
  );
}

function SupporterBadge({
  tier,
  labelRecurring,
  labelOneTime,
}: {
  tier: SupportPanelSnapshot["supporterTier"];
  labelRecurring: string;
  labelOneTime: string;
}) {
  if (tier === "none") return null;
  return (
    <span className="captain-type-meta text-[var(--captain-gold-dim)]">
      {tier === "recurring" ? labelRecurring : labelOneTime}
    </span>
  );
}

export function SupportPanel() {
  const { imprintHref } = useAppLegalPageHrefs();
  const formatLocale = useFormatLocale();
  const tError = useTranslations("common.error");
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const donationResult = searchParams.get("donation");
  const donationResultHandled = useRef<string | null>(null);

  const [snapshot, setSnapshot] = useState<SupportPanelSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkoutKind, setCheckoutKind] = useState<DonationKind | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const tSupport = useTranslations("pages.settingsSupport");
  const tCard = useTranslations("pages.settingsSupport.card");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/billing/support");
    const data = (await res.json()) as {
      error?: string;
      snapshot?: SupportPanelSnapshot;
    };
    if (!res.ok || !data.snapshot) {
      setError(
        data.error ? localizeError(data.error) : tError("support.loadFailed"),
      );
      return;
    }
    setSnapshot(data.snapshot);
  }, [localizeError, tError]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      await withBusy(
        setLoading,
        async () => {
          await load();
        },
        { shouldClear: () => !cancelled },
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    if (!donationResult) {
      donationResultHandled.current = null;
      return;
    }
    if (donationResult !== "success" && donationResult !== "canceled") {
      return;
    }
    if (donationResultHandled.current === donationResult) {
      return;
    }
    donationResultHandled.current = donationResult;

    if (donationResult === "success") {
      toast.success(tError("support.thanks"));
      void (async () => {
        await load();
      })();
    } else {
      toast.message(tError("support.canceled"));
    }

    const next = stripCheckoutResultQuery(window.location.href, "donation");
    if (next) {
      router.replace(next, { scroll: false });
    }
  }, [donationResult, load, router, tError]);

  async function startCheckout(kind: DonationKind, amountCents: number) {
    await withBusy(
      (busy) => setCheckoutKind(busy ? kind : null),
      async () => {
        try {
          const data = await captainFetchJson<{ url?: string }>(
            "/api/billing/donations/checkout",
            {
              method: "POST",
              body: JSON.stringify({ kind, amountCents }),
            },
          );
          if (!data.url) {
            toast.error(tError("support.checkout"));
            return;
          }
          window.location.href = data.url;
        } catch (err) {
          toastCaptainError(tError("support.checkout"), err);
        }
      },
    );
  }

  async function openPortal() {
    await withBusy(setPortalBusy, async () => {
      try {
        const data = await captainFetchJson<{ url?: string }>(
          "/api/billing/donations/portal",
          { method: "POST" },
        );
        if (!data.url) {
          toast.error(tError("support.checkout"));
          return;
        }
        window.location.href = data.url;
      } catch (err) {
        toastCaptainError(tError("support.checkout"), err);
      }
    });
  }

  if (loading) {
    return <SettingsContentSkeleton variant="support" />;
  }

  if (error || !snapshot) {
    return (
      <p className="py-8 text-center text-sm text-destructive" role="alert">
        {error ?? tError("support.unavailable")}
      </p>
    );
  }

  const stripeReady =
    snapshot.stripeDonationsEnabled &&
    snapshot.stripeConfigured &&
    snapshot.isOwner;

  return (
    <div className="profile-settings-root fleet-stagger space-y-0">
      <ProfileSectionCard
        id="support-intro"
        title={tSupport("intro.title")}
        description={tSupport("intro.description")}
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <SupporterBadge
              tier={snapshot.supporterTier}
              labelRecurring={tSupport("intro.recurringBadge")}
              labelOneTime={tSupport("intro.supporterBadge")}
            />
            {snapshot.supporterSince ? (
              <p className="captain-type-meta text-muted-foreground">
                {tSupport("intro.supportingSince", {
                  date: formatDateTime(snapshot.supporterSince, formatLocale),
                })}
              </p>
            ) : null}
          </div>
          <p
            data-testid="support-legal-notice"
            className="captain-type-meta text-muted-foreground text-pretty"
          >
            {tSupport("legalNotice")}{" "}
            <a
              href={imprintHref}
              target="_blank"
              rel="noopener noreferrer"
              className="profile-settings-link captain-focus-ring inline-flex items-center gap-1 font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {tSupport("imprintLink")}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </p>
        </div>
      </ProfileSectionCard>

      {snapshot.hasCryptoDonations ? (
        <CryptoDonationPanel options={snapshot.cryptoDonations} />
      ) : null}

      {!snapshot.donationsAvailable ? (
        <ProfileSectionCard
          id="support-unconfigured"
          title={tSupport("unconfigured.title")}
        >
          <div className="space-y-3">
            <p className="captain-type-meta text-muted-foreground text-pretty">
              {tSupport("unconfigured.description")}
            </p>
            <a
              href={WESTARA_SOURCE_CODE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="profile-settings-link captain-touch captain-focus-ring inline-flex items-center gap-1.5 captain-type-meta font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {tSupport("unconfigured.sourceLink")}
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
        </ProfileSectionCard>
      ) : null}

      {stripeReady ? (
        <ProfileSectionCard
          id="support-card"
          title={tCard("title")}
          description={tCard("description")}
        >
          <div className="grid gap-8 sm:grid-cols-2">
            <SupportGiftColumn
              kind="one_time"
              title={tCard("onceTitle")}
              hint={tCard("onceHint")}
              busy={checkoutKind === "one_time"}
              disabled={checkoutKind !== null || portalBusy}
              onCheckout={(kind, amountCents) =>
                void startCheckout(kind, amountCents)
              }
            />
            <div className="space-y-3">
              <SupportGiftColumn
                kind="recurring"
                title={tCard("monthlyTitle")}
                hint={tCard("monthlyHint")}
                busy={checkoutKind === "recurring"}
                disabled={checkoutKind !== null || portalBusy}
                already={snapshot.supporterTier === "recurring"}
                onCheckout={(kind, amountCents) =>
                  void startCheckout(kind, amountCents)
                }
              />
              {snapshot.supporterTier === "recurring" ? (
                <Button
                  type="button"
                  variant="outline"
                  className="captain-touch captain-button-outline h-11 w-full sm:w-auto"
                  disabled={checkoutKind !== null || portalBusy}
                  onClick={() => void openPortal()}
                >
                  {portalBusy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      {tCard("opening")}
                    </>
                  ) : (
                    tCard("endMonthly")
                  )}
                </Button>
              ) : null}
            </div>
          </div>
        </ProfileSectionCard>
      ) : null}

      {snapshot.stripeDonationsEnabled && !snapshot.isOwner ? (
        <p className="captain-type-meta pt-2 text-muted-foreground text-pretty">
          {tSupport("ownerOnlyStripe", { household: snapshot.householdName })}
        </p>
      ) : null}

      {snapshot.stripeDonationsEnabled &&
      snapshot.isOwner &&
      !snapshot.stripeConfigured ? (
        <p className="captain-type-meta pt-2 text-muted-foreground">
          {tSupport("stripeNotConfigured")}
        </p>
      ) : null}
    </div>
  );
}
