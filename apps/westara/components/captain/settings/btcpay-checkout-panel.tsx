"use client";

import {
  BTCPAY_PENDING_INVOICE_STORAGE_KEY,
  type BtcpayCheckoutPaymentMethod,
  type BtcpayCheckoutPaymentMethodKind,
  type BtcpayCheckoutPaymentView,
  buildSettingsBillingHref,
  copyPayloadForBtcpayMethod,
} from "@captain/billing-shared";
import { Bitcoin, Check, Copy, Loader2, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "react-qr-code";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppLinkFallback } from "@/hooks/use-app-link-fallback";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useHouseholdBillingCopy } from "@/hooks/use-household-billing-copy";
import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import { shortenBtcpayDestination } from "@/lib/billing/btcpay-shared";
import { AUTH_TEXT_LINK_MUTED_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { formatMoney } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { cn } from "@/lib/utils";

const POLL_MS = 4000;
const POLL_CAP_MS = 10 * 60 * 1000;

function isPlanId(value: string): value is PlanId {
  return (
    value === "saas_pro" || value === "saas_family" || value === "saas_free"
  );
}

function MethodIcon({
  kind,
  className,
}: {
  kind: BtcpayCheckoutPaymentMethodKind;
  className?: string;
}) {
  if (kind === "lightning") {
    return <Zap className={className} aria-hidden />;
  }
  return <Bitcoin className={className} aria-hidden />;
}

type BtcpayCheckoutPanelProps = {
  invoiceId: string;
};

export function BtcpayCheckoutPanel({ invoiceId }: BtcpayCheckoutPanelProps) {
  const copy = useHouseholdBillingCopy();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const [checkout, setCheckout] = useState<BtcpayCheckoutPaymentView | null>(
    null,
  );
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(Boolean(invoiceId));
  const [activeKind, setActiveKind] =
    useState<BtcpayCheckoutPaymentMethodKind>("lightning");
  const [copied, setCopied] = useState(false);
  const walletLink = useAppLinkFallback();
  const settledNav = useRef(false);
  const pollStartedAt = useRef<number | null>(null);
  const stopPoll = useRef(false);
  const copiedTimer = useRef<number | null>(null);

  const successHref = buildSettingsBillingHref({
    subscription: "success",
  });

  useEffect(() => {
    if (!invoiceId) {
      queueMicrotask(() => {
        setLoading(false);
        setLoadError(false);
        setCheckout(null);
      });
      return;
    }

    let cancelled = false;
    stopPoll.current = false;
    pollStartedAt.current = Date.now();

    queueMicrotask(() => {
      setLoading(true);
      setLoadError(false);
    });

    async function pull(isInitial: boolean) {
      try {
        const result = await captainFetchResult<{
          checkout?: BtcpayCheckoutPaymentView;
        }>(
          `/api/billing/btcpay/checkout?invoiceId=${encodeURIComponent(invoiceId)}`,
        );
        if (cancelled) return;
        if (!result.ok || !result.data.checkout) {
          if (isInitial) {
            setCheckout(null);
            setLoadError(true);
            stopPoll.current = true;
          }
          return;
        }
        const next = result.data.checkout;
        setCheckout(next);
        setActiveKind((prev) =>
          next.methods.some((method) => method.kind === prev)
            ? prev
            : (next.methods[0]?.kind ?? "lightning"),
        );
        setLoadError(false);
        if (next.settled || next.failed) {
          stopPoll.current = true;
        }
      } catch {
        if (cancelled) return;
        if (isInitial) {
          setCheckout(null);
          setLoadError(true);
        }
      } finally {
        if (!cancelled && isInitial) setLoading(false);
      }
    }

    void pull(true);

    let lastForegroundPull = 0;
    function pullIfVisible() {
      if (cancelled || stopPoll.current) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      const now = Date.now();
      const started = pollStartedAt.current ?? now;
      if (now - started > POLL_CAP_MS) {
        stopPoll.current = true;
        toast.message(copy.bitcoinPaymentTimeout);
        return;
      }
      if (now - lastForegroundPull < 800) return;
      lastForegroundPull = now;
      void pull(false);
    }

    const id = window.setInterval(pullIfVisible, POLL_MS);
    const onForeground = () => {
      if (document.visibilityState === "hidden") return;
      pullIfVisible();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      onForeground();
    };
    document.addEventListener("visibilitychange", onForeground);
    window.addEventListener("focus", onForeground);
    window.addEventListener("pageshow", onPageShow);

    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onForeground);
      window.removeEventListener("focus", onForeground);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [copy.bitcoinPaymentTimeout, invoiceId]);

  useEffect(() => {
    return () => {
      if (copiedTimer.current != null) {
        window.clearTimeout(copiedTimer.current);
      }
    };
  }, []);

  const checkoutSettled = checkout?.settled ?? false;

  useEffect(() => {
    if (!checkoutSettled) return;
    if (settledNav.current) return;
    settledNav.current = true;
    try {
      sessionStorage.removeItem(BTCPAY_PENDING_INVOICE_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    router.replace(successHref);
  }, [checkoutSettled, router, successHref]);

  const active: BtcpayCheckoutPaymentMethod | undefined = useMemo(() => {
    const methods = checkout?.methods ?? [];
    return methods.find((method) => method.kind === activeKind) ?? methods[0];
  }, [activeKind, checkout?.methods]);

  if (!invoiceId) {
    return (
      <p className="captain-type-meta text-muted-foreground">
        {copy.payBitcoinMissingInvoice}
      </p>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto flex max-w-sm flex-col items-center gap-5">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="size-56 rounded-2xl" />
        <Skeleton className="h-12 w-full rounded-lg" />
      </div>
    );
  }

  if (loadError || !checkout) {
    return (
      <p className="captain-type-meta text-muted-foreground">
        {copy.payBitcoinLoadError}
      </p>
    );
  }

  if (checkout.failed) {
    return (
      <p className="captain-type-meta text-muted-foreground">
        {copy.bitcoinPaymentFailed}
      </p>
    );
  }

  const euros = checkout.amountCents / 100;
  const planLabel = isPlanId(checkout.planId)
    ? copy.planLabel(checkout.planId)
    : checkout.planId;
  const methods = checkout.methods;
  const showHosted = Boolean(checkout.checkoutUrl) && methods.length === 0;
  const railLabel =
    active?.kind === "lightning"
      ? copy.payBitcoinLightning
      : active?.kind === "onchain"
        ? copy.payBitcoinOnchain
        : null;
  const amountLabel = formatMoney(
    euros,
    checkout.currency || "EUR",
    true,
    formatLocale,
  );

  async function copyDestination() {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(copyPayloadForBtcpayMethod(active));
      setCopied(true);
      toast.success(copy.payBitcoinCopied);
      if (copiedTimer.current != null) {
        window.clearTimeout(copiedTimer.current);
      }
      copiedTimer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(copy.payBitcoinCopyFailed);
    }
  }

  return (
    <div className="captain-whisper-enter mx-auto flex w-full max-w-sm flex-col items-center gap-6">
      <div className="space-y-1 text-center">
        <p className="font-mono text-[1.75rem] font-semibold tabular-nums tracking-tight text-foreground sm:text-3xl">
          {amountLabel}
        </p>
        <p className="captain-type-meta text-muted-foreground">
          {[
            planLabel,
            railLabel,
            active?.amountCrypto
              ? `${active.amountCrypto} ${active.cryptoCode}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      {methods.length > 1 ? (
        <div
          className="flex flex-wrap justify-center gap-2"
          role="tablist"
          aria-label={copy.payWithBitcoin}
        >
          {methods.map((method) => {
            const selected = method.kind === active?.kind;
            const label =
              method.kind === "lightning"
                ? copy.payBitcoinLightning
                : copy.payBitcoinOnchain;
            return (
              <button
                key={method.kind}
                type="button"
                role="tab"
                aria-selected={selected}
                className={cn(
                  "captain-touch captain-premium-chip flex h-11 min-h-11 items-center gap-2 rounded-full px-4 text-sm transition-colors",
                  selected
                    ? "border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/12 text-[var(--captain-gold)]"
                    : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground",
                )}
                onClick={() => {
                  setActiveKind(method.kind);
                  walletLink.reset();
                }}
              >
                <MethodIcon kind={method.kind} className="size-4" />
                {label}
              </button>
            );
          })}
        </div>
      ) : null}

      {active ? (
        <>
          <div className="rounded-[1.25rem] border border-border/60 bg-white p-5 shadow-sm">
            <QRCode
              value={active.paymentLink}
              size={224}
              level="M"
              bgColor="#ffffff"
              fgColor="#0a0a0a"
              aria-label={
                active.kind === "lightning"
                  ? copy.payBitcoinLightning
                  : copy.payBitcoinOnchain
              }
            />
          </div>

          <div className="flex w-full items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="captain-type-label text-muted-foreground">
                {active.kind === "lightning"
                  ? copy.payBitcoinInvoiceLabel
                  : copy.payBitcoinAddressLabel}
              </p>
              <p className="truncate font-mono text-sm text-foreground">
                {shortenBtcpayDestination(active.destination)}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="captain-touch size-11 shrink-0"
              onClick={() => void copyDestination()}
              aria-label={
                copied
                  ? copy.payBitcoinCopied
                  : active.kind === "lightning"
                    ? copy.payBitcoinCopyInvoice
                    : copy.payBitcoinCopyAddress
              }
            >
              {copied ? (
                <Check className="size-4" aria-hidden />
              ) : (
                <Copy className="size-4" aria-hidden />
              )}
            </Button>
          </div>

          <Button
            type="button"
            variant="gold"
            className="captain-touch h-12 w-full"
            render={<a href={active.paymentLink} onClick={walletLink.onOpen} />}
          >
            <MethodIcon kind={active.kind} className="size-4" />
            {copy.payBitcoinPayInWallet}
          </Button>
          <p
            role="status"
            className="captain-type-meta text-center text-pretty text-foreground empty:hidden"
            data-testid="btcpay-no-wallet"
          >
            {walletLink.unopened ? copy.payBitcoinNoWallet : null}
          </p>
        </>
      ) : null}

      {showHosted && checkout.checkoutUrl ? (
        <p className="captain-type-meta text-center text-muted-foreground">
          <a href={checkout.checkoutUrl} className={AUTH_TEXT_LINK_MUTED_CLASS}>
            {copy.payBitcoinHostedFallback}
          </a>
        </p>
      ) : null}

      <p
        role="status"
        className="flex items-center gap-2 captain-type-meta text-muted-foreground"
      >
        <Loader2
          className={cn(
            "size-3 shrink-0 text-[var(--captain-gold)]",
            "motion-safe:animate-spin",
          )}
          aria-hidden
        />
        {checkout.status === "processing"
          ? copy.payBitcoinProcessing
          : copy.waitingForBitcoin}
      </p>
    </div>
  );
}
