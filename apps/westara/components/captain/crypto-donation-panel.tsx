"use client";

import { Bitcoin, Check, Copy, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import QRCode from "react-qr-code";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { CryptoDonationOption } from "@/lib/billing/crypto-donations-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

function MethodIcon({
  method,
  className,
}: {
  method: CryptoDonationOption["method"];
  className?: string;
}) {
  switch (method) {
    case "lightning":
      return <Zap className={className} aria-hidden />;
    case "liquid":
      return <Bitcoin className={className} aria-hidden />;
    default:
      return <Bitcoin className={className} aria-hidden />;
  }
}

type CryptoDonationPanelProps = {
  options: CryptoDonationOption[];
};

export function CryptoDonationPanel({ options }: CryptoDonationPanelProps) {
  const [activeMethod, setActiveMethod] = useState(
    () => options[0]?.method ?? "lightning",
  );
  const [copied, setCopied] = useState(false);
  const tError = useTranslations("common.error");

  const active = useMemo(
    () => options.find((o) => o.method === activeMethod) ?? options[0],
    [options, activeMethod],
  );

  if (!active) return null;

  async function copyValue() {
    try {
      await navigator.clipboard.writeText(active.displayValue);
      setCopied(true);
      toast.success(tError("support.addressCopied", { label: active.label }));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(tError("support.addressCopyFailed"));
    }
  }

  return (
    <Card className="border-[var(--captain-gold)]/25 bg-gradient-to-br from-[var(--captain-gold)]/5 to-transparent">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="flex items-center gap-2 font-[family-name:var(--font-captain-display)] text-lg">
            <Bitcoin
              className="size-5 text-[var(--captain-gold)]"
              aria-hidden
            />
            Bitcoin donations
          </CardTitle>
          <span className="rounded-full border border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/10 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-[var(--captain-gold)]">
            Preferred
          </span>
        </div>
        <CardDescription>
          Scan the QR with your wallet — Lightning, on-chain Bitcoin, or Liquid.
          No account, no middleman, sovereign-friendly.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {options.length > 1 ? (
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Bitcoin donation methods"
          >
            {options.map((option) => {
              const selected = option.method === active.method;
              return (
                <button
                  key={option.method}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={cn(
                    "captain-touch captain-premium-chip flex h-10 min-h-10 items-center gap-2 rounded-full px-4 text-sm transition-colors",
                    selected
                      ? "border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/12 text-[var(--captain-gold)]"
                      : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground",
                  )}
                  onClick={() => setActiveMethod(option.method)}
                >
                  <MethodIcon method={option.method} className="size-4" />
                  {option.label}
                  {option.method === "lightning" ? (
                    <span className="sr-only"> (preferred)</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}

        <div
          role="tabpanel"
          className="grid gap-6 md:grid-cols-[auto_1fr] md:items-start"
        >
          <div className="mx-auto flex flex-col items-center gap-3 md:mx-0">
            <div className="rounded-2xl border border-border/70 bg-white p-4 shadow-sm">
              <QRCode
                value={active.qrPayload}
                size={192}
                level="M"
                bgColor="#ffffff"
                fgColor="#0a0a0a"
                aria-label={`${active.label} donation QR code`}
              />
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <MethodIcon
                method={active.method}
                className="size-3.5 text-[var(--captain-gold)]"
              />
              Scan with your {active.label} wallet
            </p>
          </div>

          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{active.hint}</p>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-4">
              <p className="mb-1 captain-type-label text-muted-foreground">
                {active.label} address
              </p>
              <p className="break-all font-mono text-sm text-foreground">
                {active.displayValue}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="captain-touch h-10 w-full md:w-auto"
              onClick={() => void copyValue()}
            >
              {copied ? (
                <>
                  <Check className="size-4" aria-hidden />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-4" aria-hidden />
                  Copy {active.label} address
                </>
              )}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
