"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useFormatLocale } from "@/hooks/use-format-locale";
import type { GrokPathKind } from "@/lib/captain/integrations/grok-connection-path-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export function useIntegrationsCopy() {
  const t = useTranslations("pages.settingsIntegrations");
  const formatLocale = useFormatLocale();

  const formatDateTime = useCallback(
    (iso: string | null | undefined) => {
      if (!iso) return t("marketData.refreshedNever");
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return t("marketData.refreshedNever");
      return date.toLocaleString(formatLocale, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    },
    [formatLocale, t],
  );

  const cacheValue = useCallback(
    (fresh: number, total: number) => {
      if (total <= 0) return t("marketData.cacheEmpty");
      return formatMessage(t.raw("marketData.cacheValue"), { fresh, total });
    },
    [t],
  );

  const platformStatusLabel = useCallback(
    (kind: GrokPathKind) => {
      switch (kind) {
        case "live_platform":
          return t("intelligence.platformLive");
        case "live_byok":
          return t("intelligence.platformLiveByok");
        case "included_setup":
          return t("intelligence.platformPending");
        case "plan_required":
          return t("intelligence.platformPlanRequired");
        default:
          return t("intelligence.platformIdle");
      }
    },
    [t],
  );

  return useMemo(
    () => ({
      formatDateTime,
      cacheValue,
      platformStatusLabel,
      statusNavAria: t("statusNavAria"),
      status: {
        connected: t("status.connected"),
        setup: t("status.setup"),
        idle: t("status.idle"),
        soon: t("status.soon"),
      },
      strip: {
        grok: t("strip.grok"),
        marketData: t("strip.marketData"),
      },
      intelligence: {
        grokTitle: t("intelligence.grokTitle"),
        hint: t("intelligence.hint"),
        platformLabel: t("intelligence.platformLabel"),
        whoPaysPlatform: t("intelligence.whoPaysPlatform"),
        whoPaysCustomer: t("intelligence.whoPaysCustomer"),
        whoPaysNone: t("intelligence.whoPaysNone"),
        viewPlans: t("intelligence.viewPlans"),
        byokLegacyLabel: t("intelligence.byokLegacyLabel"),
        byokRemove: t("intelligence.byokRemove"),
        byokRemoved: t("intelligence.byokRemoved"),
        byokRemoveFailed: t("intelligence.byokRemoveFailed"),
      },
      dataStatus: {
        title: t("dataStatus.title"),
        intro: t("dataStatus.intro"),
        notConnectedHint: t("dataStatus.notConnectedHint"),
        neverUpdated: t("dataStatus.neverUpdated"),
        updatedLine: (time: string) =>
          formatMessage(t.raw("dataStatus.updatedLine"), { time }),
        referenceLine: (date: string) =>
          formatMessage(t.raw("dataStatus.referenceLine"), { date }),
        rows: {
          equities: t("dataStatus.rows.equities"),
          fx: t("dataStatus.rows.fx"),
          btcPrice: t("dataStatus.rows.btcPrice"),
          btcChain: t("dataStatus.rows.btcChain"),
          bank: t("dataStatus.rows.bank"),
        },
        states: {
          live: t("dataStatus.states.live"),
          reference: t("dataStatus.states.reference"),
          delayed: t("dataStatus.states.delayed"),
          down: t("dataStatus.states.down"),
          noPrice: t("dataStatus.states.noPrice"),
          error: t("dataStatus.states.error"),
          notConnected: t("dataStatus.states.notConnected"),
        },
      },
      marketData: {
        title: t("marketData.title"),
        hint: t("marketData.hint"),
        hintSovereign: t("marketData.hintSovereign"),
        stocksLabel: t("marketData.stocksLabel"),
        stocksReady: t("marketData.stocksReady"),
        stocksWaiting: t("marketData.stocksWaiting"),
        bitcoinLabel: t("marketData.bitcoinLabel"),
        bitcoinReady: t("marketData.bitcoinReady"),
        bitcoinWaiting: t("marketData.bitcoinWaiting"),
        cacheLabel: t("marketData.cacheLabel"),
        refreshedLabel: t("marketData.refreshedLabel"),
        keysTitle: t("marketData.keysTitle"),
        keysHint: t("marketData.keysHint"),
        polygonLabel: t("marketData.polygonLabel"),
        polygonHint: t("marketData.polygonHint"),
        coingeckoLabel: t("marketData.coingeckoLabel"),
        coingeckoHint: t("marketData.coingeckoHint"),
        finnhubLabel: t("marketData.finnhubLabel"),
        finnhubHint: t("marketData.finnhubHint"),
        keyPlaceholder: t("marketData.keyPlaceholder"),
        keyReplacePlaceholder: t("marketData.keyReplacePlaceholder"),
        keyActive: t("marketData.keyActive"),
        keySourceUser: t("marketData.keySourceUser"),
        keySourceEnv: t("marketData.keySourceEnv"),
        keySourceFree: t("marketData.keySourceFree"),
        keySourceNone: t("marketData.keySourceNone"),
        showKeyAria: t("marketData.showKeyAria"),
        hideKeyAria: t("marketData.hideKeyAria"),
        saveKey: t("marketData.saveKey"),
        removeKey: t("marketData.removeKey"),
        saveFailed: t("marketData.saveFailed"),
        polygonSaved: t("marketData.polygonSaved"),
        polygonRemoved: t("marketData.polygonRemoved"),
        coingeckoSaved: t("marketData.coingeckoSaved"),
        coingeckoRemoved: t("marketData.coingeckoRemoved"),
        finnhubSaved: t("marketData.finnhubSaved"),
        finnhubRemoved: t("marketData.finnhubRemoved"),
      },
      openBanking: {
        title: t("openBanking.title"),
        connectionsTitle: t("openBanking.connectionsTitle"),
        hint: t("openBanking.hint"),
        statusLabel: t("openBanking.statusLabel"),
        statusSoon: t("openBanking.statusSoon"),
        statusLinked: t("openBanking.statusLinked"),
        statusSetup: t("openBanking.statusSetup"),
        teaserTitle: t("openBanking.teaserTitle"),
        teaserBody: t("openBanking.teaserBody"),
        existingLabel: t("openBanking.existingLabel"),
        notEntitled: t("openBanking.notEntitled"),
        addBank: t("openBanking.addBank"),
      },
      footer: {
        navAria: t("footer.navAria"),
        profile: t("footer.profile"),
        household: t("footer.household"),
        billing: t("footer.billing"),
      },
    }),
    [cacheValue, formatDateTime, platformStatusLabel, t],
  );
}
