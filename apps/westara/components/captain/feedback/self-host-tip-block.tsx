"use client";

import { Check, Copy, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import QRCode from "react-qr-code";

import { Button } from "@/components/ui/button";
import {
  type SelfHostTipAddresses,
  type SelfHostTipMethod,
  tipQrPayload,
} from "@/lib/captain/feedback/self-host-tips-shared";
import { copyTextToClipboard } from "@/lib/copy-text-to-clipboard";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

type SelfHostTipBlockProps = {
  /** Already filtered: no empty or REPLACE_ME values. */
  addresses: SelfHostTipAddresses;
  imprintHref: string;
  imprintLabel: string;
};

/**
 * Voluntary tip block for self-hosted installs. Addresses come from server
 * config via the deployment runtime; QR codes are generated locally.
 */
export function SelfHostTipBlock({
  addresses,
  imprintHref,
  imprintLabel,
}: SelfHostTipBlockProps) {
  const t = useTranslations("feedback.selfHostMail.tip");
  const methods: { id: SelfHostTipMethod; value: string; label: string }[] = [];
  if (addresses.lightning) {
    methods.push({
      id: "lightning",
      value: addresses.lightning,
      label: t("lightningLabel"),
    });
  }
  if (addresses.btc) {
    methods.push({
      id: "onchain",
      value: addresses.btc,
      label: t("onchainLabel"),
    });
  }
  const [selected, setSelected] = useState<SelfHostTipMethod | null>(null);
  const [copied, setCopied] = useState(false);
  const active = methods.find((m) => m.id === selected) ?? methods[0];
  if (!active) return null;

  async function copyAddress(value: string) {
    if (await copyTextToClipboard(value)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      setCopied(false);
    }
  }

  return (
    <section
      data-testid="self-host-tip"
      className="space-y-3 border-t pt-5 text-muted-foreground"
    >
      <h3 className="captain-type-meta font-medium text-foreground/80">
        {t("title")}
      </h3>
      <p className="captain-type-meta text-pretty">{t("voluntary")}</p>

      {methods.length > 1 ? (
        <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
          <legend className="sr-only">{t("methodsAria")}</legend>
          {methods.map((m) => (
            <Button
              key={m.id}
              type="button"
              size="sm"
              variant={m.id === active.id ? "outline" : "ghost"}
              aria-pressed={m.id === active.id}
              data-testid={`self-host-tip-method-${m.id}`}
              onClick={() => {
                setSelected(m.id);
                setCopied(false);
              }}
            >
              {m.id === "lightning" ? (
                <Zap className="size-3.5" aria-hidden />
              ) : null}
              {m.label}
            </Button>
          ))}
        </fieldset>
      ) : null}

      <div className="flex flex-col items-start gap-3">
        <div className="rounded-xl border border-border/70 bg-white p-3">
          <QRCode
            value={tipQrPayload(active.id, active.value)}
            size={144}
            level="M"
            bgColor="#ffffff"
            fgColor="#0a0a0a"
            aria-label={formatMessage(t.raw("qrAlt"), { label: active.label })}
          />
        </div>
        <p className="captain-type-meta">
          {formatMessage(t.raw("scanHint"), { label: active.label })}
        </p>
        <div className="w-full space-y-1">
          <p className="captain-type-meta font-medium text-foreground/80">
            {formatMessage(t.raw("addressLabel"), { label: active.label })}
          </p>
          <code
            data-testid="self-host-tip-address"
            className="block break-all rounded-md border bg-muted/40 px-2.5 py-2 font-mono text-[0.8125rem] text-foreground"
          >
            {active.value}
          </code>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="self-host-tip-copy"
          onClick={() => void copyAddress(active.value)}
        >
          {copied ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Copy className="size-3.5" aria-hidden />
          )}
          {formatMessage(t.raw("copyAddress"), { label: active.label })}
        </Button>
      </div>

      <p className="captain-type-meta text-pretty">{t("privacy")}</p>
      <p className="captain-type-meta text-pretty">{t("noReceipt")}</p>
      <p className="captain-type-meta text-pretty">
        {t("recipient")}{" "}
        <a
          href={imprintHref}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "underline underline-offset-2 hover:text-foreground",
            "captain-focus-ring rounded-sm",
          )}
        >
          {imprintLabel}
        </a>
      </p>
    </section>
  );
}
