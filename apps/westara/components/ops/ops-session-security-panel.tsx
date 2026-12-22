"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/captain/toast/captain-toast";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import type {
  OpsSessionCount,
  OpsSessionHealth,
  OpsSessionRevealRow,
} from "@/lib/ops/ops-session-security-shared";
import { parseOpsSessionReason } from "@/lib/ops/ops-session-security-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";

type OpenCase = {
  userId: string;
  kind: "reveal" | "revoke";
  reason: string;
  confirm: boolean;
  error: string | null;
  rows: OpsSessionRevealRow[] | null;
};

export function OpsSessionHealthTiles() {
  const health = useQuery({
    queryKey: ["ops-session-health"],
    queryFn: () =>
      fetchOpsJson<OpsSessionHealth>("/api/ops/auth/session-health"),
  });
  const data = health.data;

  return (
    <Card className={OPS_CARD_CLASS} data-testid="ops-session-health">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Sessions</CardTitle>
        <CardDescription>Counts only. No device and no place.</CardDescription>
      </CardHeader>
      <CardContent>
        {health.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : health.error ? (
          <OpsErrorCard
            title="Could not load session counts"
            message={health.error.message}
            onRetry={() => void health.refetch()}
            retrying={health.isFetching}
          />
        ) : (
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-[var(--ops-muted)]">Last cleanup</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--ops-fg)]">
                <span>
                  {data?.cleanupLastRunAt
                    ? formatOpsWhen(data.cleanupLastRunAt)
                    : "No run yet"}
                </span>
                {data?.cleanupOk === false ? (
                  <StatusPill status="failed" label="Failed" />
                ) : null}
              </dd>
              <dd className="mt-0.5 text-sm text-[var(--ops-muted)]">
                30-day purge
              </dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--ops-muted)]">Rows removed</dt>
              <dd className="mt-1 text-sm font-medium text-[var(--ops-fg)] tabular-nums">
                {data?.cleanupSessionsRemoved ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--ops-muted)]">
                New sign-in mail
              </dt>
              <dd className="mt-1 text-sm font-medium text-[var(--ops-fg)] tabular-nums">
                {data?.newSignInMails7d ?? "—"}
              </dd>
              <dd className="mt-0.5 text-sm text-[var(--ops-muted)]">7 days</dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

export function OpsSessionSecurityPanel({
  householdId,
  active,
}: {
  householdId: string;
  active: boolean;
}) {
  const queryClient = useQueryClient();
  const [openCase, setOpenCase] = useState<OpenCase | null>(null);
  const caseKey = `${householdId}:${active ? "on" : "off"}`;
  const [seenCaseKey, setSeenCaseKey] = useState(caseKey);
  if (seenCaseKey !== caseKey) {
    setSeenCaseKey(caseKey);
    setOpenCase(null);
  }

  const counts = useQuery({
    queryKey: ["ops-session-counts", householdId],
    enabled: active,
    queryFn: () =>
      fetchOpsJson<{ members: OpsSessionCount[] }>(
        `/api/ops/tenants/${householdId}/sessions`,
      ),
  });

  const reveal = useMutation({
    mutationFn: async (input: { userId: string; reason: string }) =>
      fetchOpsJson<{ sessions: OpsSessionRevealRow[] }>(
        `/api/ops/tenants/${householdId}/sessions/reveal`,
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      ),
    onSuccess: (body, variables) => {
      setOpenCase((current) =>
        current && current.userId === variables.userId
          ? { ...current, rows: body.sessions, error: null }
          : current,
      );
    },
  });

  const revoke = useMutation({
    mutationFn: async (input: { userId: string; reason: string }) =>
      fetchOpsJson<{ ok: true }>(
        `/api/ops/tenants/${householdId}/sessions/revoke`,
        {
          method: "POST",
          body: JSON.stringify({ ...input, confirm: true }),
        },
      ),
    onSuccess: () => {
      setOpenCase(null);
      toast.message("Alle Sitzungen beendet");
      void queryClient.invalidateQueries({
        queryKey: ["ops-session-counts", householdId],
      });
    },
  });

  if (!active) return null;

  return (
    <div
      className="mb-4 space-y-3 rounded-md border border-[var(--ops-border)] px-3 py-3"
      data-testid="ops-session-counts"
    >
      <div className="space-y-1">
        <p className="text-sm font-medium">Aktive Sitzungen</p>
        <p className="text-sm text-[var(--ops-muted)]">
          Du siehst hier nur die Anzahl und das letzte Anmeldedatum.
        </p>
        <p className="text-sm text-[var(--ops-muted)]">
          Gerät und ungefährer Ort nur im Sicherheitsfall.
        </p>
      </div>

      {counts.error ? (
        <OpsErrorCard
          title="Sitzungen nicht geladen"
          message={counts.error.message}
          onRetry={() => void counts.refetch()}
          retrying={counts.isFetching}
        />
      ) : null}

      <ul className="space-y-3">
        {(counts.data?.members ?? []).map((member) => {
          const mine = openCase?.userId === member.userId ? openCase : null;
          return (
            <li key={member.userId} className="space-y-2">
              <p className="text-sm">
                {member.role === "owner" ? "Inhaber" : "Mitglied"} ·{" "}
                <span className="font-mono text-xs">
                  {member.userId.slice(0, 8)}
                </span>
              </p>
              <p className="text-sm text-[var(--ops-muted)]">
                {member.activeSessions} aktiv · Letzte Anmeldung{" "}
                {member.lastSignInAt ? formatOpsWhen(member.lastSignInAt) : "—"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setOpenCase({
                      userId: member.userId,
                      kind: "reveal",
                      reason: "",
                      confirm: false,
                      error: null,
                      rows: null,
                    })
                  }
                >
                  Sicherheitsfall: Sitzungen ansehen
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setOpenCase({
                      userId: member.userId,
                      kind: "revoke",
                      reason: "",
                      confirm: false,
                      error: null,
                      rows: null,
                    })
                  }
                >
                  Alle Sitzungen beenden
                </Button>
              </div>
              {mine ? (
                <CaseForm
                  openCase={mine}
                  pending={reveal.isPending || revoke.isPending}
                  onChange={(next) => setOpenCase(next)}
                  onReveal={() => {
                    const parsed = parseOpsSessionReason(mine.reason);
                    if (!parsed.ok) {
                      setOpenCase({ ...mine, error: parsed.error });
                      return;
                    }
                    reveal.mutate({
                      userId: mine.userId,
                      reason: parsed.reason,
                    });
                  }}
                  onAskRevoke={() => {
                    const parsed = parseOpsSessionReason(mine.reason);
                    if (!parsed.ok) {
                      setOpenCase({ ...mine, error: parsed.error });
                      return;
                    }
                    setOpenCase({
                      ...mine,
                      confirm: true,
                      error: null,
                      reason: parsed.reason,
                    });
                  }}
                  onRevoke={() => {
                    revoke.mutate({ userId: mine.userId, reason: mine.reason });
                  }}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CaseForm({
  openCase,
  pending,
  onChange,
  onReveal,
  onAskRevoke,
  onRevoke,
}: {
  openCase: OpenCase;
  pending: boolean;
  onChange: (next: OpenCase) => void;
  onReveal: () => void;
  onAskRevoke: () => void;
  onRevoke: () => void;
}) {
  return (
    <div className="space-y-2">
      <label
        className="block text-sm"
        htmlFor={`session-reason-${openCase.userId}`}
      >
        Grund
      </label>
      <Textarea
        id={`session-reason-${openCase.userId}`}
        value={openCase.reason}
        rows={3}
        onChange={(event) =>
          onChange({ ...openCase, reason: event.target.value, error: null })
        }
      />
      {openCase.error ? (
        <p className="text-sm text-[var(--ops-muted)]">{openCase.error}</p>
      ) : null}
      {openCase.kind === "reveal" ? (
        <Button type="button" size="sm" disabled={pending} onClick={onReveal}>
          Sicherheitsfall: Sitzungen ansehen
        </Button>
      ) : openCase.confirm ? (
        <div className="space-y-2">
          <p className="text-sm">
            Damit meldest du das Konto auf jedem Gerät ab.
          </p>
          <Button type="button" size="sm" disabled={pending} onClick={onRevoke}>
            Alle Sitzungen beenden
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={onAskRevoke}
        >
          Weiter
        </Button>
      )}
      {openCase.rows ? (
        <ul className="space-y-2" data-testid="ops-session-reveal">
          {openCase.rows.length === 0 ? (
            <li className="text-sm text-[var(--ops-muted)]">
              Keine aktive Sitzung
            </li>
          ) : (
            openCase.rows.map((row) => (
              <li key={row.id} className="text-sm">
                <span>{row.deviceLabel}</span>
                <span className="text-[var(--ops-muted)]">
                  {" "}
                  · {row.place} · {formatOpsWhen(row.lastSeenAt)}
                </span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
