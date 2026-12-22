"use client";

import { useEffect, useState } from "react";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useImportCopy } from "@/hooks/use-import-copy";
import { useWealthapiConnectCopy } from "@/hooks/use-wealthapi-connect-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import { LOGBOOK_FORM_BTN_GOLD } from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  WEALTHAPI_CONNECT_HELP_HREF,
  type WealthapiAssignRemote,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type Props = {
  connectionId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function WealthapiConnectAssignSheet({
  connectionId,
  open,
  onOpenChange,
}: Props) {
  const copy = useWealthapiConnectCopy();
  const importCopy = useImportCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [busy, setBusy] = useState(false);
  const [brand, setBrand] = useState("");
  const [remotes, setRemotes] = useState<WealthapiAssignRemote[]>([]);
  const [depotId, setDepotId] = useState<string>("");

  useEffect(() => {
    if (!open || !connectionId) return;
    let cancelled = false;
    void captainFetchJson<{
      connection?: { brandLabel?: string };
      remotes?: WealthapiAssignRemote[];
    }>(
      withHouseholdPersonQuery(
        `/api/wealthapi-connect/assign?connectionId=${encodeURIComponent(connectionId)}`,
      ),
    )
      .then((data) => {
        if (cancelled) return;
        setBrand(data.connection?.brandLabel ?? "");
        const list = data.remotes ?? [];
        setRemotes(list);
        setDepotId(list.find((r) => r.type === "depot")?.id ?? "");
      })
      .catch((err) => {
        if (!cancelled) toastCaptainError(copy.toastConnectFailed, err);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionId, copy.toastConnectFailed, toastCaptainError]);

  async function onApply() {
    if (!connectionId || !depotId) return;
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{
          sync?: { imported?: number; partial?: boolean };
        }>(withHouseholdPersonQuery("/api/wealthapi-connect/assign"), {
          method: "POST",
          body: JSON.stringify({
            connectionId,
            depotVendorAccountId: depotId,
          }),
        });
        const imported = data.sync?.imported ?? 0;
        if (data.sync?.partial)
          toast.message(copy.toastSyncedPartial(imported));
        else toast.success(copy.toastSynced(imported));
        onOpenChange(false);
        dispatchAccountsRowsRefresh();
      } catch (err) {
        toastCaptainError(copy.toastConnectFailed, err);
      }
    });
  }

  const depots = remotes.filter((r) => r.type === "depot");
  const cash = remotes.filter((r) => r.type === "cash");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="captain-sheet flex flex-col">
        <SheetHeader>
          <SheetTitle>{copy.assignTitle}</SheetTitle>
          <SheetDescription>{brand}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 p-4">
          <div>
            <p className="captain-type-meta mb-1 text-muted-foreground">
              {copy.assignDepot}
            </p>
            {depots.map((row) => (
              <label key={row.id} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="wealthapi-depot"
                  checked={depotId === row.id}
                  onChange={() => setDepotId(row.id)}
                />
                {row.name}
              </label>
            ))}
          </div>
          {cash.length > 0 ? (
            <div>
              <p className="captain-type-meta mb-1 text-muted-foreground">
                {copy.assignCash}
              </p>
              {cash.map((row) => (
                <p key={row.id} className="text-sm">
                  {row.name} · {row.currency}
                </p>
              ))}
            </div>
          ) : null}
        </div>
        <SheetFooter className="gap-3">
          <CaptainHelpTopicLink
            href={WEALTHAPI_CONNECT_HELP_HREF}
            label={importCopy.quickImport.helpLink}
            ariaLabel={importCopy.quickImport.helpLinkAria}
          />
          <Button
            className={LOGBOOK_FORM_BTN_GOLD}
            disabled={busy || !depotId}
            onClick={() => void onApply()}
          >
            {copy.assignConfirm}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
