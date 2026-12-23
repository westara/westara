"use client";

import { Copy, Link2 } from "lucide-react";
import { useMemo, useState } from "react";

import { copyText, Field } from "@/components/ops/marketing-gtm-ui-shared";
import { OpsSelect, type OpsSelectOption } from "@/components/ops/ops-select";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  buildMarketingUtmUrl,
  MARKETING_UTM_CHANNELS,
  MARKETING_UTM_DESTINATIONS,
  MARKETING_UTM_PILLARS,
  type MarketingUtmChannelId,
  type MarketingUtmDestinationId,
  type MarketingUtmPillarId,
} from "@/lib/ops/marketing-utm-shared";

const DESTINATION_OPTIONS: readonly OpsSelectOption<MarketingUtmDestinationId>[] =
  MARKETING_UTM_DESTINATIONS.map((item) => {
    const match = /^(.+?)\s*\((.+)\)$/.exec(item.label);
    return {
      value: item.id,
      label: match ? match[1] : item.label,
      description: match ? match[2] : item.baseUrl,
    };
  });

const CHANNEL_OPTIONS: readonly OpsSelectOption<MarketingUtmChannelId>[] =
  MARKETING_UTM_CHANNELS.map((item) => ({
    value: item.id,
    label: item.label,
    description: item.medium,
  }));

const PILLAR_OPTIONS: readonly OpsSelectOption<MarketingUtmPillarId>[] =
  MARKETING_UTM_PILLARS.map((item) => {
    const [head, ...rest] = item.label.split(": ");
    return {
      value: item.id,
      label: head ?? item.id,
      description: rest.length > 0 ? rest.join(": ") : undefined,
    };
  });

/**
 * Canonical UTM link builder for external channels (X, YouTube, LinkedIn,
 * Instagram, Facebook, Notes) so Postiz, Canva, and Grok Syndicator stay on
 * one clean tag taxonomy.
 */
export function OpsMarketingUtmBuilderCard() {
  const [destination, setDestination] =
    useState<MarketingUtmDestinationId>("www");
  const [helpSlug, setHelpSlug] = useState("");
  const [channel, setChannel] = useState<MarketingUtmChannelId>("x");
  const [pillar, setPillar] = useState<MarketingUtmPillarId>("morning");
  const [content, setContent] = useState("");
  const [refCode, setRefCode] = useState("");
  const [promoCode, setPromoCode] = useState("");

  const builtUrl = useMemo(
    () =>
      buildMarketingUtmUrl({
        destination,
        helpSlug,
        channel,
        pillar,
        content,
        refCode,
        promoCode,
      }),
    [destination, helpSlug, channel, pillar, content, refCode, promoCode],
  );

  return (
    <Card className="flex flex-col border-[var(--ops-border)] bg-[var(--ops-panel)]">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Link2 className="size-4 text-[var(--ops-muted)]" aria-hidden />
          UTM link builder
        </CardTitle>
        <CardDescription>
          Canonical links for Postiz, Canva QR/bio links, and Grok Syndicator.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Destination" htmlFor="utm-destination">
            <OpsSelect
              id="utm-destination"
              className="w-full"
              value={destination}
              onValueChange={setDestination}
              options={DESTINATION_OPTIONS}
            />
          </Field>

          <Field label="Channel (utm_source)" htmlFor="utm-channel">
            <OpsSelect
              id="utm-channel"
              className="w-full"
              value={channel}
              onValueChange={setChannel}
              options={CHANNEL_OPTIONS}
            />
          </Field>

          <Field label="Pillar (utm_campaign)" htmlFor="utm-pillar">
            <OpsSelect
              id="utm-pillar"
              className="w-full"
              value={pillar}
              onValueChange={setPillar}
              options={PILLAR_OPTIONS}
            />
          </Field>
        </div>

        {destination === "help" ? (
          <Field
            label="Help article slug"
            htmlFor="utm-help-slug"
            hint="e.g. start-self-host or import-bank-statement"
          >
            <Input
              id="utm-help-slug"
              className="captain-input h-10 font-mono text-sm"
              value={helpSlug}
              onChange={(e) => setHelpSlug(e.target.value)}
              placeholder="start-self-host"
            />
          </Field>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <Field
            label="Content tag"
            htmlFor="utm-content"
            hint="Optional: utm_content"
          >
            <Input
              id="utm-content"
              className="captain-input h-10 font-mono text-sm"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="w51-short"
            />
          </Field>

          <Field
            label="Partner ref"
            htmlFor="utm-ref"
            hint="Optional: creator code"
          >
            <Input
              id="utm-ref"
              className="captain-input h-10 font-mono text-sm"
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="podcast-finanzen"
            />
          </Field>

          <Field
            label="Promo code"
            htmlFor="utm-promo"
            hint="Optional: Stripe promo"
          >
            <Input
              id="utm-promo"
              className="captain-input h-10 font-mono text-sm"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              placeholder="LAUNCH"
            />
          </Field>
        </div>

        <div className="mt-auto flex flex-col gap-2 rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)]/50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <code className="break-all font-mono text-xs text-[var(--ops-fg)]">
            {builtUrl}
          </code>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0 gap-1.5"
            onClick={() => void copyText(builtUrl, "UTM link copied")}
          >
            <Copy className="size-3.5" aria-hidden />
            Copy URL
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
