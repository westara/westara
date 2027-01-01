"use client";

import type { LucideIcon } from "lucide-react";
import { FileSpreadsheet, Landmark } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";

import { useBridgeSetupProgress } from "@/hooks/use-bridge-setup-progress";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import {
  type ActivationFeatureAccess,
  activationHasRealBook,
  BRIDGE_SETUP_HREF,
  BRIDGE_SETUP_OPEN_EVENT,
  type BridgeSetupEmptyTileId,
  bridgeSetupEmptyTileHref,
  bridgeSetupEmptyTileIdsForFocus,
  buildActivationChecklist,
  DEFAULT_ACTIVATION_FEATURE_ACCESS,
  shouldShowBridgeSetupEmptyNudge,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  getActivationClientState,
  getActivationServerState,
  subscribeActivationChecklist,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { CaptainImportIcon } from "@/lib/captain/core/transfer-icons-shared";
import { cn } from "@/lib/utils";
import { useBridgeMorningStory } from "@/providers/bridge-morning-story-provider";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

type BridgeSetupEmptyNudgeProps = {
  snapshot: FamilyWealthOnboardingSnapshot;
  features?: ActivationFeatureAccess;
  hasFleetData: boolean;
  hasHouseholdOverview: boolean;
  className?: string;
};

function openBridgeSetup(router: ReturnType<typeof useRouter>) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(BRIDGE_SETUP_OPEN_EVENT));
  }
  router.push(BRIDGE_SETUP_HREF);
}

type TileVisual = {
  id: BridgeSetupEmptyTileId;
  href: string;
  title: string;
  meta: string;
  icon: LucideIcon;
  /** Import glyph instead of Lucide for depot path. */
  useImportIcon?: boolean;
};

/**
 * Empty Overview first-step tiles when Einrichten was closed, setup remains
 * incomplete, and there is no real data yet — small action cards only
 * (no outer signal panel).
 */
export function BridgeSetupEmptyNudge({
  snapshot,
  features: featuresProp,
  hasFleetData,
  hasHouseholdOverview,
  className,
}: BridgeSetupEmptyNudgeProps) {
  const copy = useFamilyWealthCopy();
  const router = useRouter();
  const { focus } = useCaptainFocus();
  const { signals } = useBridgeMorningStory();
  const clientState = useSyncExternalStore(
    subscribeActivationChecklist,
    getActivationClientState,
    getActivationServerState,
  );
  const { features: fetchedFeatures, isSuccess: featuresReady } =
    useBridgeSetupProgress(true);

  const planFeatures = useMemo((): ActivationFeatureAccess => {
    if (featuresReady) return fetchedFeatures;
    return {
      ...DEFAULT_ACTIVATION_FEATURE_ACCESS,
      ...featuresProp,
    };
  }, [featuresProp, featuresReady, fetchedFeatures]);

  const setupIncomplete = useMemo(() => {
    const model = buildActivationChecklist({
      snapshot,
      focus,
      skipped: clientState.skipped,
      confirmedHouseholdName: clientState.confirmedHouseholdName,
      features: planFeatures,
    });
    return !model.allResolved;
  }, [
    clientState.confirmedHouseholdName,
    clientState.skipped,
    focus,
    planFeatures,
    snapshot,
  ]);

  const visible =
    activationHasRealBook(snapshot) &&
    shouldShowBridgeSetupEmptyNudge({
      activationChecklistVisible: signals.activationChecklist,
      setupIncomplete,
      hasFleetData,
      hasHouseholdOverview,
    });

  const tiles = useMemo((): TileVisual[] => {
    const ids = bridgeSetupEmptyTileIdsForFocus(focus);
    return ids.map((id) => {
      const href = bridgeSetupEmptyTileHref(id);
      if (id === "bank") {
        return {
          id,
          href,
          title: copy.activationEmptyTileBankTitle,
          meta: copy.activationEmptyTileBankMeta,
          icon: FileSpreadsheet,
        };
      }
      if (id === "depot") {
        return {
          id,
          href,
          title: copy.activationEmptyTileDepotTitle,
          meta: copy.activationEmptyTileDepotMeta,
          icon: FileSpreadsheet,
          useImportIcon: true,
        };
      }
      return {
        id,
        href,
        title: copy.activationEmptyTileAccountsTitle,
        meta: copy.activationEmptyTileAccountsMeta,
        icon: Landmark,
      };
    });
  }, [
    copy.activationEmptyTileAccountsMeta,
    copy.activationEmptyTileAccountsTitle,
    copy.activationEmptyTileBankMeta,
    copy.activationEmptyTileBankTitle,
    copy.activationEmptyTileDepotMeta,
    copy.activationEmptyTileDepotTitle,
    focus,
  ]);

  if (!visible) return null;

  return (
    <section
      className={cn("bridge-setup-empty", className)}
      aria-labelledby="bridge-setup-empty-heading"
      data-testid="bridge-setup-empty-nudge"
    >
      <h2
        id="bridge-setup-empty-heading"
        className="captain-type-label mb-2.5 text-muted-foreground"
      >
        {copy.activationEmptyTitle}
      </h2>

      {/*
        Bare fleet-stagger: calm rise + stagger on insert (same as Bridge
        soft-nav enters). Reduced-motion disables in globals.
      */}
      <ul className="bridge-setup-empty-tiles fleet-stagger">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <li key={tile.id} className="min-w-0">
              <Link
                href={tile.href}
                className="bridge-setup-empty-tile captain-focus-ring captain-touch"
                data-testid={`bridge-setup-empty-tile-${tile.id}`}
              >
                <span className="bridge-setup-empty-tile__icon" aria-hidden>
                  {tile.useImportIcon ? (
                    <CaptainImportIcon className="size-4 opacity-90" />
                  ) : (
                    <Icon className="size-4" strokeWidth={1.5} />
                  )}
                </span>
                <span className="bridge-setup-empty-tile__body">
                  <span className="bridge-setup-empty-tile__title">
                    {tile.title}
                  </span>
                  <span className="bridge-setup-empty-tile__meta captain-type-meta">
                    {tile.meta}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mt-2 flex flex-wrap items-center gap-x-4">
        <button
          type="button"
          className="captain-focus-ring captain-touch captain-type-meta inline-flex h-9 min-h-9 items-center text-muted-foreground underline-offset-4 transition-colors duration-captain-whisper ease-captain-calm hover:text-foreground hover:underline"
          onClick={() => openBridgeSetup(router)}
          data-testid="bridge-setup-empty-cta"
        >
          {copy.activationEmptyCta}
        </button>
      </div>
    </section>
  );
}
