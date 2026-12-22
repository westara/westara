"use client";

import { Loader2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import {
  LogbookKnownInstrumentStrip,
  LogbookMissingInstrumentStrip,
} from "@/components/captain/logbook/logbook-known-instrument-strip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { preciousMetalClassFromInstrument } from "@/lib/captain/bridge/precious-metal-class-shared";
import { stripConsolidationMarker } from "@/lib/captain/fleet/fleet-consolidation-shared";
import { positionMetadataDraftDirty } from "@/lib/captain/fleet/fleet-position-details-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import {
  fleetRowSupportsLiveFeed,
  resolveFleetInstrumentForFeed,
} from "@/lib/captain/pricing/instrument-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_FIELD_STACK,
  LOGBOOK_FORM_INPUT_CLS,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import { useOptionalPositionMetadata } from "@/providers/position-metadata-provider";

type MetadataDraft = {
  name: string;
  notes: string;
};

type FleetPositionDetailsSectionProps = {
  holding: FleetRow;
  /** Bumps when the name in the table asked for this field. */
  focusName?: boolean;
  focusNameNonce?: number;
  onUpdated?: (holding: FleetRow) => void;
  onDeleted?: (holdingId: string) => void;
  onDeleteDialogOpenChange?: (open: boolean) => void;
  /** Parent renders the delete control. The confirm dialog stays here. */
  onDeleteReady?: (open: () => void) => void;
};

export function FleetPositionListingCard({
  holding,
  onConfigureFeed,
  disabled = false,
}: {
  holding: FleetRow;
  onConfigureFeed?: (row: FleetRow) => void;
  disabled?: boolean;
}) {
  const showListing = fleetRowSupportsLiveFeed(holding);
  const listingInstrument = useMemo(() => {
    if (!showListing) return null;
    return resolveFleetInstrumentForFeed(holding, new Map());
  }, [holding, showListing]);
  if (!showListing) return null;
  if (listingInstrument && holding.pricingTicker?.trim()) {
    return (
      <LogbookKnownInstrumentStrip
        instrument={listingInstrument}
        onConfigureFeed={
          onConfigureFeed ? () => onConfigureFeed(holding) : undefined
        }
        disabled={disabled}
      />
    );
  }
  return (
    <LogbookMissingInstrumentStrip
      isin={holding.instrumentIsin}
      wkn={holding.instrumentWkn}
      pricingTicker={holding.pricingTicker}
      onSetup={() => onConfigureFeed?.(holding)}
      disabled={disabled || !onConfigureFeed}
    />
  );
}

function toMetadataDraft(holding: FleetRow): MetadataDraft {
  return {
    name: holding.name ?? "",
    notes: stripConsolidationMarker(holding.notes) ?? "",
  };
}

export function FleetPositionDetailsSection({
  holding,
  focusName = false,
  focusNameNonce = 0,
  onUpdated,
  onDeleted,
  onDeleteDialogOpenChange,
  onDeleteReady,
}: FleetPositionDetailsSectionProps) {
  const fleetCopy = useFleetCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const metadata = useOptionalPositionMetadata();
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const saved = toMetadataDraft(holding);
  const savedKey = `${holding.id}\0${saved.name}\0${saved.notes}`;
  const [draftKey, setDraftKey] = useState(savedKey);
  const [values, setValues] = useState<MetadataDraft>(saved);
  const [saving, setSaving] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  if (savedKey !== draftKey) {
    setDraftKey(savedKey);
    setValues(saved);
  }

  const dirty = positionMetadataDraftDirty(values, saved);

  useEffect(() => {
    if (!focusName || focusNameNonce === 0) return;
    const input = nameRef.current;
    if (!input) return;
    const frame = requestAnimationFrame(() => {
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusName, focusNameNonce]);

  useEffect(
    () => () => onDeleteDialogOpenChange?.(false),
    [onDeleteDialogOpenChange],
  );

  const setDeleteOpen = useCallback(
    (open: boolean) => {
      setDeleteDialogOpen(open);
      onDeleteDialogOpenChange?.(open);
    },
    [onDeleteDialogOpenChange],
  );

  useEffect(() => {
    onDeleteReady?.(() => setDeleteOpen(true));
  }, [onDeleteReady, setDeleteOpen]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || saving) return;

    const payload = {
      name: values.name.trim() || null,
      notes: stripConsolidationMarker(values.notes),
    };

    await withBusy(setSaving, async () => {
      try {
        const data = await captainFetchJson<{ holding?: FleetRow }>(
          withHouseholdPersonQuery(`/api/fleet/holdings/${holding.id}`),
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );
        if (!data.holding) {
          toast.error(fleetCopy.toast.couldNotSave, {
            description: "Failed to update position",
          });
          return;
        }
        onUpdated?.(data.holding);
        metadata?.reportUpdated(data.holding);
        toast.success(fleetCopy.toast.positionUpdated);
      } catch (err) {
        toastCaptainError(fleetCopy.toast.couldNotSave, err, {
          fallbackMessage: "Unknown error",
        });
      }
    });
  }

  async function handleDelete() {
    await withBusy(setSaving, async () => {
      try {
        await captainFetchJson(
          withHouseholdPersonQuery(`/api/fleet/holdings/${holding.id}`),
          { method: "DELETE" },
        );
        onDeleted?.(holding.id);
        metadata?.reportDeleted(holding.id);
        toast.success(fleetCopy.toast.positionDeleted);
      } catch (err) {
        toastCaptainError(fleetCopy.toast.couldNotDelete, err, {
          fallbackMessage: "Unknown error",
        });
      }
    });
    setDeleteOpen(false);
  }

  const quotedMetal = preciousMetalClassFromInstrument({
    isin: holding.instrumentIsin,
    name: holding.name,
    assetClass: holding.assetClass,
    symbol: holding.symbol,
  });

  return (
    <section
      className="mt-12 space-y-5"
      data-testid="fleet-position-details"
      aria-label={fleetCopy.sheet.detailsSection}
    >
      <p className="captain-type-label text-[var(--captain-gold-dim)]">
        {fleetCopy.sheet.detailsSection}
      </p>
      <form
        id={formId}
        className="space-y-7"
        onSubmit={(event) => void handleSubmit(event)}
      >
        {quotedMetal ? (
          <p className="captain-type-meta text-muted-foreground">
            {fleetCopy.preciousMetal.sheetLine(
              fleetCopy.preciousMetal.metalLabel(quotedMetal.metal),
            )}
          </p>
        ) : null}
        <div className={LOGBOOK_FORM_FIELD_STACK}>
          <Label
            htmlFor={`${formId}-nickname`}
            className="captain-type-label text-muted-foreground"
          >
            {fleetCopy.formSheet.nickname}
          </Label>
          <Input
            ref={nameRef}
            id={`${formId}-nickname`}
            value={values.name}
            onChange={(event) =>
              setValues((prev) => ({ ...prev, name: event.target.value }))
            }
            placeholder={fleetCopy.formSheet.nicknamePlaceholder}
            maxLength={128}
            disabled={saving}
            className={cn(
              LOGBOOK_FORM_INPUT_CLS,
              "captain-focus-ring captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10",
            )}
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        <div className={LOGBOOK_FORM_FIELD_STACK}>
          <Label
            htmlFor={`${formId}-notes`}
            className="captain-type-label text-muted-foreground"
          >
            {fleetCopy.formSheet.positionNotes}
          </Label>
          <Input
            id={`${formId}-notes`}
            value={values.notes}
            onChange={(event) =>
              setValues((prev) => ({ ...prev, notes: event.target.value }))
            }
            placeholder={fleetCopy.formSheet.positionNotesPlaceholder}
            maxLength={500}
            disabled={saving}
            className={cn(
              LOGBOOK_FORM_INPUT_CLS,
              "captain-focus-ring captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10",
            )}
          />
        </div>

        {dirty ? (
          <Button
            variant="gold"
            type="submit"
            className={cn(
              LOGBOOK_FORM_BTN_GOLD,
              "captain-focus-ring captain-touch h-11 min-h-11 gap-2 sm:h-10 sm:min-h-10",
            )}
            disabled={saving}
            aria-busy={saving}
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {fleetCopy.formSheet.saveMetadata}
          </Button>
        ) : null}
      </form>

      <CaptainConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteOpen}
        title={fleetCopy.formSheet.deleteTitle}
        description={fleetCopy.formSheet.deleteDescription(holding.symbol)}
        confirmLabel={fleetCopy.formSheet.deleteConfirm}
        variant="destructive"
        loading={saving}
        onConfirm={() => void handleDelete()}
      />
    </section>
  );
}
