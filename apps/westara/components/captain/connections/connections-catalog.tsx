"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CaptainPageMenuItem } from "@/components/captain/captain-page-overflow-menu";
import { ConnectionFlowSheet } from "@/components/captain/connections/connection-flow-sheet";
import { ConnectionProviderCard } from "@/components/captain/connections/connection-provider-card";
import { EtoroConnectSheet } from "@/components/captain/etoro-connect/etoro-connect-sheet";
import { IbkrConnectSheet } from "@/components/captain/ibkr-connect/ibkr-connect-sheet";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useConnectionsCopy } from "@/hooks/use-connections-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { dispatchBankAisConnect } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import {
  CONNECTION_PROVIDERS,
  type ConnectionProviderDefinition,
  type ConnectionProviderId,
  connectionProviderById,
} from "@/lib/captain/connections/connection-provider-registry-shared";
import {
  applyConnectionFixture,
  CONNECTION_PREVIEW_NOW,
  type ConnectionAisStatusRow,
  type ConnectionCatalogEntry,
  type ConnectionPreviewStep,
  connectionFlowStepForSnapshot,
  connectionStatusParts,
  fallbackConnectionCatalog,
  parseConnectionFixture,
  parseConnectionPreview,
} from "@/lib/captain/connections/connection-status-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

const PREVIEW_ALLOWED = process.env.NODE_ENV !== "production";

/** Dev shots only. Proves long labels do not cover the status button. */
const CONNECTION_LONG_NAMES: Record<ConnectionProviderId, string> = {
  finapi: "finAPI",
  banksapi: "BANKSapi",
  etoro: "eToro Social Trading",
  ibkr: "Interactive Brokers",
  robinhood: "Robinhood Europe",
};

type CatalogPayload = {
  providers: ConnectionCatalogEntry[];
  finapiAccessSandbox: boolean;
};

type ConnectionsCatalogProps = {
  aisRows: readonly ConnectionAisStatusRow[];
  entitled: boolean;
  connectProviders: readonly string[];
  finapiAccessSandbox: boolean;
  nowIso: string;
  onChanged: () => void;
};

type FlowState = {
  id: ConnectionProviderId;
  step: ConnectionPreviewStep;
};

export function ConnectionsCatalog({
  aisRows,
  entitled,
  connectProviders,
  finapiAccessSandbox,
  nowIso,
  onChanged,
}: ConnectionsCatalogProps) {
  const copy = useConnectionsCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const searchParams = useSearchParams();
  const [remote, setRemote] = useState<CatalogPayload | null>(null);
  const [flow, setFlow] = useState<FlowState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [etoroOpen, setEtoroOpen] = useState(false);
  const [ibkrOpen, setIbkrOpen] = useState(false);
  const previewApplied = useRef<string | null>(null);

  const fixtureRaw = PREVIEW_ALLOWED
    ? (searchParams.get("connectionFixture") ?? "")
    : "";
  const previewRaw = PREVIEW_ALLOWED
    ? (searchParams.get("connectionPreview") ?? "")
    : "";
  const longNames =
    PREVIEW_ALLOWED && searchParams.get("connectionLongNames") === "1";
  const fixture = useMemo(
    () =>
      fixtureRaw
        ? parseConnectionFixture({
            get: (name) => (name === "connectionFixture" ? fixtureRaw : null),
          })
        : null,
    [fixtureRaw],
  );
  const preview = useMemo(
    () =>
      previewRaw
        ? parseConnectionPreview({
            get: (name) => (name === "connectionPreview" ? previewRaw : null),
          })
        : null,
    [previewRaw],
  );

  const load = useCallback(async () => {
    try {
      const data = await captainFetchJson<CatalogPayload>(
        withHouseholdPersonQuery("/api/connections"),
      );
      setRemote(data);
    } catch {
      setRemote(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await captainFetchJson<CatalogPayload>(
          withHouseholdPersonQuery("/api/connections"),
        );
        if (!cancelled) setRemote(data);
      } catch {
        if (!cancelled) setRemote(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!preview) return;
    const key = `${preview.id}:${preview.step}`;
    if (previewApplied.current === key) return;
    previewApplied.current = key;
    queueMicrotask(() => setFlow(preview));
  }, [preview]);

  const fallback = useMemo(
    () =>
      fallbackConnectionCatalog({
        entitled,
        connectProviders,
        aisRows,
      }),
    [aisRows, connectProviders, entitled],
  );

  const entries = useMemo(() => {
    const base = remote?.providers ?? fallback;
    return fixture ? applyConnectionFixture(base, fixture) : base;
  }, [fallback, fixture, remote]);

  const now = useMemo(
    () => (fixture ? new Date(CONNECTION_PREVIEW_NOW) : new Date(nowIso)),
    [fixture, nowIso],
  );

  const reload = useCallback(async () => {
    await load();
    onChanged();
  }, [load, onChanged]);

  const openIbkr = useCallback(() => {
    setFlow(null);
    setIbkrOpen(true);
  }, []);

  const openEtoro = useCallback(() => {
    setFlow(null);
    setEtoroOpen(true);
  }, []);

  const continueFor = useCallback(
    (definition: ConnectionProviderDefinition) => {
      if (definition.id === "finapi") {
        setFlow(null);
        dispatchBankAisConnect({ returnTo: "integrations" });
        return;
      }
      if (definition.id === "ibkr") {
        const offered = entries.find(
          (row) => row.id === "ibkr",
        )?.connectOffered;
        if (!offered) return;
        openIbkr();
        return;
      }
      if (definition.loginHandoff === "none") return;
      if (definition.id === "etoro") {
        openEtoro();
      }
    },
    [entries, openEtoro, openIbkr],
  );

  const renew = useCallback(
    async (entry: ConnectionCatalogEntry) => {
      const target = entry.targetIds[0];
      if (!target) {
        dispatchBankAisConnect({ returnTo: "integrations" });
        return;
      }
      setBusyId(entry.id);
      try {
        const data = await captainFetchJson<{ link?: string | null }>(
          withHouseholdPersonQuery(
            `/api/bank-ais/connections/${target}/reauth`,
          ),
          {
            method: "POST",
            body: JSON.stringify({ returnTo: "integrations" }),
          },
        );
        if (data.link) {
          window.location.assign(data.link);
          return;
        }
        await reload();
      } catch (err) {
        toastCaptainError(copy.toastSyncFailed, err);
      } finally {
        setBusyId(null);
      }
    },
    [copy.toastSyncFailed, reload, toastCaptainError],
  );

  const syncEntry = useCallback(
    async (entry: ConnectionCatalogEntry) => {
      if (entry.targetIds.length === 0) return;
      setBusyId(entry.id);
      try {
        if (entry.id === "finapi" || entry.id === "banksapi") {
          await captainFetchJson(
            withHouseholdPersonQuery("/api/bank-ais/sync"),
            {
              method: "POST",
              body: JSON.stringify({
                connectionIds: entry.targetIds.slice(0, 20),
              }),
            },
          );
        } else if (entry.id === "etoro" || entry.id === "ibkr") {
          const path =
            entry.id === "etoro"
              ? "/api/etoro-connect/sync"
              : "/api/ibkr-connect/sync";
          for (const accountId of entry.targetIds) {
            await captainFetchJson(withHouseholdPersonQuery(path), {
              method: "POST",
              body: JSON.stringify({ accountId }),
            });
          }
        }
        toast.success(copy.toastSyncOk);
        await reload();
      } catch (err) {
        toastCaptainError(copy.toastSyncFailed, err);
      } finally {
        setBusyId(null);
      }
    },
    [copy.toastSyncFailed, copy.toastSyncOk, reload, toastCaptainError],
  );

  const disconnectEntry = useCallback(
    async (entry: ConnectionCatalogEntry) => {
      const target = entry.targetIds[0];
      if (!target) return;
      setBusyId(entry.id);
      try {
        if (entry.id === "finapi" || entry.id === "banksapi") {
          await captainFetchJson(
            withHouseholdPersonQuery(`/api/bank-ais/connections/${target}`),
            { method: "DELETE" },
          );
        } else if (entry.id === "etoro" || entry.id === "ibkr") {
          const path =
            entry.id === "etoro"
              ? "/api/etoro-connect/disconnect"
              : "/api/ibkr-connect/disconnect";
          await captainFetchJson(withHouseholdPersonQuery(path), {
            method: "POST",
            body: JSON.stringify({ accountId: target }),
          });
        }
        toast.success(copy.toastDisconnectOk);
        setFlow(null);
        await reload();
      } catch (err) {
        toastCaptainError(copy.toastDisconnectFailed, err);
      } finally {
        setBusyId(null);
      }
    },
    [
      copy.toastDisconnectFailed,
      copy.toastDisconnectOk,
      reload,
      toastCaptainError,
    ],
  );

  const menuFor = useCallback(
    (
      definition: ConnectionProviderDefinition,
      entry: ConnectionCatalogEntry,
    ): CaptainPageMenuItem[] => {
      const items: CaptainPageMenuItem[] = [];
      const bank = entry.id === "finapi" || entry.id === "banksapi";
      const broker = entry.id === "etoro" || entry.id === "ibkr";
      if (entry.targetIds.length > 0 && (bank || broker)) {
        items.push({
          id: "sync",
          label: copy.menuSync,
          disabled: busyId != null,
          onSelect: () => void syncEntry(entry),
        });
        if (bank) {
          const parts = connectionStatusParts(entry.snapshot, now);
          const due =
            entry.snapshot.consentExpired ||
            parts.some((part) => part.kind === "reconsent");
          if (due) {
            items.push({
              id: "renew",
              label: copy.menuRenew,
              disabled: busyId != null,
              onSelect: () => void renew(entry),
            });
          }
        }
        items.push({
          id: "disconnect",
          label: copy.menuDisconnect,
          disabled: busyId != null,
          onSelect: () => void disconnectEntry(entry),
        });
      }
      if (
        definition.loginHandoff !== "none" &&
        (entry.connectOffered || entry.snapshot.connected)
      ) {
        items.push({
          id: "add",
          label: copy.menuAdd,
          disabled: busyId != null,
          onSelect: () => continueFor(definition),
        });
      }
      items.push({
        id: "docs",
        label: copy.menuDocs,
        href: definition.docsUrl,
        external: true,
      });
      if (definition.privacyUrl) {
        items.push({
          id: "privacy",
          label: copy.menuPrivacy,
          href: definition.privacyUrl,
          external: true,
        });
      }
      return items;
    },
    [
      busyId,
      continueFor,
      copy.menuAdd,
      copy.menuDisconnect,
      copy.menuDocs,
      copy.menuPrivacy,
      copy.menuRenew,
      copy.menuSync,
      disconnectEntry,
      now,
      renew,
      syncEntry,
    ],
  );

  const openAbout = (id: ConnectionProviderId) => {
    setFlow({ id, step: "about" });
  };

  const openAction = (entry: ConnectionCatalogEntry) => {
    if (
      entry.action === "coming" ||
      entry.action === "unavailable" ||
      entry.action === "import"
    ) {
      return;
    }
    if (entry.id === "ibkr" && entry.action === "connect") {
      openIbkr();
      return;
    }
    if (entry.action === "connected" || entry.action === "error") {
      const parts = connectionStatusParts(entry.snapshot, now);
      setFlow({
        id: entry.id,
        step: connectionFlowStepForSnapshot(entry.snapshot, parts),
      });
      return;
    }
    setFlow({ id: entry.id, step: "about" });
  };

  const flowDefinition = flow ? connectionProviderById(flow.id) : null;
  const flowEntry = flow
    ? (entries.find((row) => row.id === flow.id) ?? null)
    : null;

  return (
    <div data-testid="connections-catalog" className="space-y-1.5 px-3 py-2">
      <p className="sr-only">{copy.catalogLabel}</p>
      {CONNECTION_PROVIDERS.map((definition) => {
        const entry =
          entries.find((row) => row.id === definition.id) ??
          fallback.find((row) => row.id === definition.id);
        if (!entry) return null;
        return (
          <ConnectionProviderCard
            key={definition.id}
            definition={definition}
            entry={entry}
            displayName={
              longNames ? CONNECTION_LONG_NAMES[definition.id] : undefined
            }
            sandbox={definition.id === "finapi" && finapiAccessSandbox}
            menuItems={menuFor(definition, entry)}
            onOpen={() => openAbout(definition.id)}
            onAction={() => openAction(entry)}
          />
        );
      })}
      {flow && flowDefinition && flowEntry ? (
        <ConnectionFlowSheet
          open
          providerId={flowDefinition.id}
          step={flow.step}
          authMethod={flowDefinition.authMethod}
          handoff={
            flowDefinition.id === "ibkr" && flowEntry.connectOffered
              ? "in_app"
              : flowDefinition.loginHandoff
          }
          continueFlex={
            flowDefinition.id === "ibkr" && flowEntry.connectOffered
          }
          providerName={
            longNames
              ? CONNECTION_LONG_NAMES[flowDefinition.id]
              : flowDefinition.displayName
          }
          showReadOnly={flowDefinition.trust.readOnly}
          showRevocable={flowDefinition.trust.revocable}
          showBooks={flowDefinition.trust.booksInFrankfurt}
          statusText={copy.statusLine(
            connectionStatusParts(flowEntry.snapshot, now),
          )}
          sandbox={flowDefinition.id === "finapi" && finapiAccessSandbox}
          scopeKeys={flowDefinition.dataScopeKeys}
          accountCount={flowEntry.snapshot.accountCount}
          busy={busyId != null}
          onOpenChange={(next) => {
            if (!next) setFlow(null);
          }}
          onStep={(step) => setFlow({ id: flow.id, step })}
          onContinue={() => continueFor(flowDefinition)}
          onRetry={() => {
            if (flowDefinition.id === "finapi" && flowEntry.targetIds[0]) {
              void renew(flowEntry);
              return;
            }
            continueFor(flowDefinition);
          }}
          onRenew={() => {
            if (flowDefinition.kind === "bank") void renew(flowEntry);
          }}
          onAddMore={() => continueFor(flowDefinition)}
        />
      ) : null}
      <EtoroConnectSheet
        open={etoroOpen}
        accountId={null}
        onOpenChange={setEtoroOpen}
        onConnected={() => {
          setEtoroOpen(false);
          void reload();
        }}
      />
      <IbkrConnectSheet
        open={ibkrOpen}
        accountId={null}
        onOpenChange={setIbkrOpen}
        onConnected={() => {
          setIbkrOpen(false);
          void reload();
        }}
      />
    </div>
  );
}
