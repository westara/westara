"use client";

import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useState } from "react";

import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import { CaptainStatusDot } from "@/components/captain/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useIntegrationsCopy } from "@/hooks/use-integrations-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  COINGECKO_CONSOLE_URL,
  FINNHUB_CONSOLE_URL,
  POLYGON_CONSOLE_URL,
  type PricingIntegrationStatus,
  type PricingKeySource,
} from "@/lib/captain/integrations/pricing-integration-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

type MarketDataIntegrationPanelProps = {
  initial: PricingIntegrationStatus;
};

function keySourceLabel(
  source: PricingKeySource,
  copy: ReturnType<typeof useIntegrationsCopy>["marketData"],
): string {
  if (source === "user") return copy.keySourceUser;
  if (source === "env") return copy.keySourceEnv;
  if (source === "free") return copy.keySourceFree;
  return copy.keySourceNone;
}

function ProviderKeyRow({
  id,
  label,
  hint,
  consoleUrl,
  consoleLabel,
  value,
  masked,
  hasUserKey,
  keySource,
  show,
  onToggleShow,
  onChange,
  onSave,
  onClear,
  saving,
  copy,
}: {
  id: string;
  label: string;
  hint: string;
  consoleUrl: string;
  consoleLabel: string;
  value: string;
  masked: string | null;
  hasUserKey: boolean;
  keySource: PricingKeySource;
  show: boolean;
  onToggleShow: () => void;
  onChange: (v: string) => void;
  onSave: () => void;
  onClear: () => void;
  saving: boolean;
  copy: ReturnType<typeof useIntegrationsCopy>["marketData"];
}) {
  return (
    <div className="space-y-3 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{label}</p>
          <p className="mt-0.5 captain-type-meta text-muted-foreground text-pretty">
            {hint}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-border/55 px-2 py-0.5 font-mono captain-type-meta text-muted-foreground">
          {keySourceLabel(keySource, copy)}
        </span>
      </div>
      {masked ? (
        <p className="font-mono text-xs text-muted-foreground">
          {copy.keyActive} · {masked}
        </p>
      ) : null}
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          autoComplete="off"
          placeholder={
            hasUserKey ? copy.keyReplacePlaceholder : copy.keyPlaceholder
          }
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={saving}
          className="captain-input pr-10 font-mono text-xs"
          aria-label={label}
        />
        <button
          type="button"
          className="captain-touch absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
          onClick={onToggleShow}
          aria-label={show ? copy.hideKeyAria : copy.showKeyAria}
        >
          {show ? (
            <EyeOff className="size-4" aria-hidden />
          ) : (
            <Eye className="size-4" aria-hidden />
          )}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5 border-border/70"
          render={
            <a
              href={consoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={consoleLabel}
            />
          }
        >
          {consoleLabel}
        </Button>
        <Button
          variant="gold"
          size="sm"
          disabled={saving || !value.trim()}
          onClick={onSave}
          className="gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : null}
          {copy.saveKey}
        </Button>
        {hasUserKey ? (
          <Button
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={onClear}
          >
            {copy.removeKey}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Market data status for all tenants.
 * SaaS: platform-managed only. Sovereign: optional personal API keys.
 */
function pricingStatusStamp(s: PricingIntegrationStatus): string {
  return [
    s.managedByPlatform,
    s.userKeysAllowed,
    s.stocksReady,
    s.bitcoinReady,
    s.lastRefreshAt ?? "",
    s.polygon.hasUserApiKey,
    s.polygon.keySource,
    s.polygon.apiKeyMasked ?? "",
    s.finnhub.hasUserApiKey,
    s.finnhub.keySource,
    s.finnhub.apiKeyMasked ?? "",
    s.coingecko.hasUserApiKey,
    s.coingecko.keySource,
    s.coingecko.apiKeyMasked ?? "",
  ].join("|");
}

export function MarketDataIntegrationPanel({
  initial,
}: MarketDataIntegrationPanelProps) {
  const copy = useIntegrationsCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [status, setStatus] = useState(initial);
  /** Re-sync when server props change (e.g. router.refresh) without setState-in-effect. */
  const initialStamp = pricingStatusStamp(initial);
  const [seenStamp, setSeenStamp] = useState(initialStamp);
  if (initialStamp !== seenStamp) {
    setSeenStamp(initialStamp);
    setStatus(initial);
  }
  const managed = status.managedByPlatform || !status.userKeysAllowed;

  const [saving, setSaving] = useState(false);
  const [polygonDraft, setPolygonDraft] = useState("");
  const [finnhubDraft, setFinnhubDraft] = useState("");
  const [coingeckoDraft, setCoingeckoDraft] = useState("");
  const [showPolygon, setShowPolygon] = useState(false);
  const [showFinnhub, setShowFinnhub] = useState(false);
  const [showCoingecko, setShowCoingecko] = useState(false);

  async function patchKeys(patch: Record<string, string | null>) {
    let nextStatus: PricingIntegrationStatus | null = null;
    await withBusy(setSaving, async () => {
      try {
        const data = await captainFetchJson<{
          status?: PricingIntegrationStatus;
        }>("/api/settings/integrations/pricing", {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
        if (data.status) {
          setStatus(data.status);
          nextStatus = data.status;
        }
      } catch (err) {
        toastCaptainError(copy.marketData.saveFailed, err);
        nextStatus = null;
      }
    });
    return nextStatus;
  }

  return (
    <section id="market-data" className="scroll-mt-28 space-y-6">
      <ProfileSettingsGroup
        id="market-data-status"
        title={copy.marketData.title}
        hint={managed ? copy.marketData.hint : copy.marketData.hintSovereign}
        hintAria={
          managed ? copy.marketData.hint : copy.marketData.hintSovereign
        }
      >
        <ProfileSettingsRow label={copy.marketData.stocksLabel}>
          <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
            <CaptainStatusDot tone={status.stocksReady ? "ok" : "idle"} />
            {status.stocksReady
              ? copy.marketData.stocksReady
              : copy.marketData.stocksWaiting}
          </span>
        </ProfileSettingsRow>

        <ProfileSettingsRow label={copy.marketData.bitcoinLabel}>
          <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
            <CaptainStatusDot tone={status.bitcoinReady ? "ok" : "idle"} />
            {status.bitcoinReady
              ? copy.marketData.bitcoinReady
              : copy.marketData.bitcoinWaiting}
          </span>
        </ProfileSettingsRow>

        <ProfileSettingsRow label={copy.marketData.refreshedLabel}>
          <p className="text-right text-sm font-medium leading-snug text-pretty tabular-nums text-foreground">
            {copy.formatDateTime(status.lastRefreshAt)}
          </p>
        </ProfileSettingsRow>
      </ProfileSettingsGroup>

      {!managed ? (
        <ProfileSettingsGroup
          id="market-data-keys"
          title={copy.marketData.keysTitle}
          hint={copy.marketData.keysHint}
          hintAria={copy.marketData.keysHint}
        >
          <ProviderKeyRow
            id="polygon-key"
            label={copy.marketData.polygonLabel}
            hint={copy.marketData.polygonHint}
            consoleUrl={POLYGON_CONSOLE_URL}
            consoleLabel="polygon.io"
            value={polygonDraft}
            masked={status.polygon.apiKeyMasked}
            hasUserKey={status.polygon.hasUserApiKey}
            keySource={status.polygon.keySource}
            show={showPolygon}
            onToggleShow={() => setShowPolygon((v) => !v)}
            onChange={setPolygonDraft}
            onSave={() => {
              void patchKeys({ polygonApiKey: polygonDraft.trim() }).then(
                (next) => {
                  if (next) {
                    setPolygonDraft("");
                    setShowPolygon(false);
                    toast.success(copy.marketData.polygonSaved);
                  }
                },
              );
            }}
            onClear={() => {
              void patchKeys({ polygonApiKey: null }).then((next) => {
                if (next) toast.success(copy.marketData.polygonRemoved);
              });
            }}
            saving={saving}
            copy={copy.marketData}
          />
          <ProviderKeyRow
            id="coingecko-key"
            label={copy.marketData.coingeckoLabel}
            hint={copy.marketData.coingeckoHint}
            consoleUrl={COINGECKO_CONSOLE_URL}
            consoleLabel="coingecko.com/api"
            value={coingeckoDraft}
            masked={status.coingecko.apiKeyMasked}
            hasUserKey={status.coingecko.hasUserApiKey}
            keySource={status.coingecko.keySource}
            show={showCoingecko}
            onToggleShow={() => setShowCoingecko((v) => !v)}
            onChange={setCoingeckoDraft}
            onSave={() => {
              void patchKeys({
                coingeckoApiKey: coingeckoDraft.trim() || null,
              }).then((next) => {
                if (next) {
                  setCoingeckoDraft("");
                  setShowCoingecko(false);
                  toast.success(copy.marketData.coingeckoSaved);
                }
              });
            }}
            onClear={() => {
              void patchKeys({ coingeckoApiKey: null }).then((next) => {
                if (next) toast.success(copy.marketData.coingeckoRemoved);
              });
            }}
            saving={saving}
            copy={copy.marketData}
          />
          <ProviderKeyRow
            id="finnhub-key"
            label={copy.marketData.finnhubLabel}
            hint={copy.marketData.finnhubHint}
            consoleUrl={FINNHUB_CONSOLE_URL}
            consoleLabel="finnhub.io"
            value={finnhubDraft}
            masked={status.finnhub.apiKeyMasked}
            hasUserKey={status.finnhub.hasUserApiKey}
            keySource={status.finnhub.keySource}
            show={showFinnhub}
            onToggleShow={() => setShowFinnhub((v) => !v)}
            onChange={setFinnhubDraft}
            onSave={() => {
              void patchKeys({ finnhubApiKey: finnhubDraft.trim() }).then(
                (next) => {
                  if (next) {
                    setFinnhubDraft("");
                    setShowFinnhub(false);
                    toast.success(copy.marketData.finnhubSaved);
                  }
                },
              );
            }}
            onClear={() => {
              void patchKeys({ finnhubApiKey: null }).then((next) => {
                if (next) toast.success(copy.marketData.finnhubRemoved);
              });
            }}
            saving={saving}
            copy={copy.marketData}
          />
        </ProfileSettingsGroup>
      ) : null}
    </section>
  );
}
