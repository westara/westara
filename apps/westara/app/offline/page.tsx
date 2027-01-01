"use client";

import { LayoutDashboard, RefreshCw, WifiOff } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  type PwaBridgeSnapshot,
  readBridgeSnapshot,
} from "@/lib/captain/core/pwa-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";
import { cn } from "@/lib/utils";

function subscribeOnline(onStoreChange: () => void) {
  window.addEventListener("online", onStoreChange);
  window.addEventListener("offline", onStoreChange);
  return () => {
    window.removeEventListener("online", onStoreChange);
    window.removeEventListener("offline", onStoreChange);
  };
}

const EMPTY_SNAPSHOT = null as PwaBridgeSnapshot | null;

const bridgeSnapshotCache = createKeyedObjectSnapshotCache(
  () => readBridgeSnapshot(),
  (value) => (value ? value.savedAt : "empty"),
  EMPTY_SNAPSHOT,
);

function subscribeBridgeSnapshot(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

export default function OfflinePage() {
  const t = useTranslations("common.offlinePage");
  const formatLocale = useFormatLocale();
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const snapshot = useSyncExternalStore(
    subscribeBridgeSnapshot,
    bridgeSnapshotCache.getClientSnapshot,
    bridgeSnapshotCache.getServerSnapshot,
  );

  const savedAtLabel = snapshot
    ? t("savedAt", {
        date: new Date(snapshot.savedAt).toLocaleString(formatLocale, {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }),
      })
    : null;
  const showDayChange = Boolean(
    snapshot &&
      snapshot.dayChangeLabel !== "—" &&
      snapshot.dayChangePctLabel !== "—",
  );

  return (
    <div className="fleet-atmosphere flex min-h-dvh flex-col items-center justify-center px-5 py-12 pt-[max(3rem,env(safe-area-inset-top,0px))] pb-[max(3rem,env(safe-area-inset-bottom,0px))]">
      <div className="w-full max-w-md space-y-6 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/10">
          <WifiOff className="size-7 text-[var(--captain-gold)]" aria-hidden />
        </div>

        <div className="space-y-2">
          <h1 className="font-[family-name:var(--font-captain-display)] text-2xl font-semibold tracking-tight">
            {t("title")}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t("description")}
          </p>
        </div>

        {snapshot ? (
          <div className="fleet-command-panel rounded-2xl border border-card-line/70 bg-card/80 p-5 text-left shadow-sm">
            <p className="captain-type-label text-muted-foreground">
              {t("cachedAum")}
            </p>
            <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-[var(--captain-gold)]">
              {snapshot.aumLabel}
            </p>
            <div
              className={showDayChange ? "mt-4 grid grid-cols-2 gap-3" : "mt-4"}
            >
              {showDayChange ? (
                <div>
                  <p className="captain-type-label text-muted-foreground">
                    {t("dayChange")}
                  </p>
                  <p
                    className={cn(
                      "font-mono text-sm font-semibold tabular-nums",
                      snapshot.dayChangeDirection === "up"
                        ? "text-[var(--captain-gold)]"
                        : snapshot.dayChangeDirection === "down"
                          ? "text-[var(--captain-crimson)]"
                          : "text-muted-foreground",
                    )}
                  >
                    {snapshot.dayChangeLabel}{" "}
                    <span className="text-xs opacity-80">
                      {snapshot.dayChangePctLabel}
                    </span>
                  </p>
                </div>
              ) : null}
              <div className={showDayChange ? "text-right" : undefined}>
                <p className="captain-type-label text-muted-foreground">
                  {t("btcWeight")}
                </p>
                <p className="font-mono text-sm font-semibold tabular-nums">
                  {snapshot.btcDominanceLabel}
                </p>
              </div>
            </div>
            <p className="captain-type-meta mt-3 text-muted-foreground">
              {savedAtLabel}
              {snapshot.lastUpdated
                ? ` · ${t("barWas", { time: snapshot.lastUpdated })}`
                : null}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border/70 px-4 py-8 text-sm text-muted-foreground">
            {t("noSnapshot")}
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button
            type="button"
            variant="outline"
            className="captain-touch gap-2"
            onClick={() => window.location.reload()}
            disabled={!online}
          >
            <RefreshCw className="size-4" aria-hidden />
            {online ? t("retryOnline") : t("waitingNetwork")}
          </Button>
          {online ? (
            <Link
              href="/bridge"
              className={cn(
                buttonVariants({ variant: "gold" }),
                "captain-touch gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
              )}
            >
              <LayoutDashboard className="size-4" aria-hidden />
              {t("openBridge")}
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
