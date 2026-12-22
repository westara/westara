"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  OpsDetailSheet,
  OpsSheetEmpty,
  OpsSheetError,
} from "@/components/ops/ops-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { copyOpsText } from "@/components/ops/staff-mfa-copy";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  NotesOptInDetailView,
  NotesOptInListStatus,
  NotesOptInOverview,
} from "@/lib/ops/notes-opt-in-overview-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";

const STATUS_LABEL: Record<NotesOptInListStatus | "none", string> = {
  confirmed: "Bestätigt",
  pending: "Ausstehend",
  withdrawn: "Zurückgezogen",
  none: "Keins",
};

const METHOD_LABEL: Record<string, string> = {
  in_app_verified: "In der App bestätigt",
  doi_mail: "Bestätigungsmail",
  account_verification: "Konto-Link",
};

const SOURCE_LABEL: Record<string, string> = {
  signup: "Anmeldung",
  onboarding: "Einrichtung",
  profile: "Profil",
  unsubscribe: "Abmeldelink",
  email_change: "E-Mail-Wechsel",
};

const CHANNEL_LABEL = {
  profile: "Profil",
  unsubscribe: "Abmeldelink",
} as const;

const ACTION_LABEL: Record<string, string> = {
  "comms.email_consent": "Opt-in",
  "comms.email_confirm": "Bestätigt",
  "comms.email_withdraw": "Zurückgezogen",
  "comms.email_prompt_dismiss": "Hinweis geschlossen",
};

function labelOf(map: Record<string, string>, key: string | null): string {
  if (!key) return "—";
  return map[key] ?? key;
}

function shortId(userId: string): string {
  return userId.slice(0, 8);
}

export function OpsNotesOptInPanel() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"" | NotesOptInListStatus>("");
  const [userId, setUserId] = useState<string | null>(null);

  const queryString = `?page=${page}${status ? `&status=${status}` : ""}`;
  const list = useQuery({
    queryKey: ["ops-notes-opt-in", queryString],
    queryFn: () =>
      fetchOpsJson<NotesOptInOverview>(
        `/api/ops/comms/notes-opt-in${queryString}`,
      ),
  });

  const detail = useQuery({
    queryKey: ["ops-notes-opt-in-detail", userId],
    enabled: Boolean(userId),
    queryFn: () =>
      fetchOpsJson<{ entry: NotesOptInDetailView }>(
        `/api/ops/comms/notes-opt-in/${userId}`,
      ),
  });

  const data = list.data;
  const closeDetail = () => {
    setUserId(null);
    queryClient.removeQueries({ queryKey: ["ops-notes-opt-in-detail"] });
  };

  return (
    <div className="space-y-4" data-testid="ops-notes-opt-in">
      <Card className={OPS_CARD_CLASS}>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Notizen-Opt-in</CardTitle>
          <CardDescription>
            Bestätigt, ausstehend und zurückgezogen. Die E-Mail siehst du nur im
            Detail.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <OpsMetricChip>
              Bestätigt · {data?.totals.confirmed ?? "—"}
            </OpsMetricChip>
            <OpsMetricChip>
              Ausstehend · {data?.totals.pending ?? "—"}
            </OpsMetricChip>
            <OpsMetricChip>
              Zurückgezogen · {data?.totals.withdrawn ?? "—"}
            </OpsMetricChip>
          </div>

          {data ? (
            <div className="grid gap-4 md:grid-cols-3">
              <Breakdown title="Version" rows={data.byVersion} />
              <Breakdown
                title="Bestätigung"
                rows={data.byMethod.map((row) => ({
                  key: labelOf(METHOD_LABEL, row.key),
                  count: row.count,
                }))}
              />
              <Breakdown
                title="Quelle"
                rows={data.bySource.map((row) => ({
                  key: labelOf(SOURCE_LABEL, row.key),
                  count: row.count,
                }))}
              />
            </div>
          ) : null}

          {data ? (
            <div>
              <p className="mb-2 text-sm font-medium">Letzte 12 Wochen</p>
              <ul className="grid gap-1 sm:grid-cols-2">
                {data.trend.map((point) => (
                  <li
                    key={point.weekStart}
                    className="flex flex-wrap justify-between gap-2 text-sm text-[var(--ops-muted)]"
                  >
                    <span>{formatOpsWhen(point.weekStart)}</span>
                    <span>
                      {point.confirmed} bestätigt · {point.pending} ausstehend ·{" "}
                      {point.withdrawn} zurück
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className={OPS_CARD_CLASS}>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Einträge</CardTitle>
            <CardDescription>Seite {data?.page ?? page}</CardDescription>
          </div>
          <select
            value={status}
            aria-label="Status"
            className="h-11 rounded-md border border-input bg-transparent px-3 text-sm md:h-9"
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value as "" | NotesOptInListStatus);
            }}
          >
            <option value="">Alle</option>
            <option value="confirmed">Bestätigt</option>
            <option value="pending">Ausstehend</option>
            <option value="withdrawn">Zurückgezogen</option>
          </select>
        </CardHeader>
        <CardContent className="space-y-3">
          {list.error ? (
            <OpsErrorCard
              title="Opt-in nicht geladen"
              message={list.error.message}
              onRetry={() => void list.refetch()}
              retrying={list.isFetching}
            />
          ) : null}
          {data && data.entries.length > 0 ? (
            <>
              <ul className="space-y-2 md:hidden">
                {data.entries.map((row) => (
                  <li key={row.userId}>
                    <button
                      type="button"
                      className="w-full rounded-md border border-[var(--ops-border)] px-3 py-3 text-left"
                      onClick={() => setUserId(row.userId)}
                    >
                      <EntryFacts row={row} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <OpsTableFrame>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Konto</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Opt-in</TableHead>
                        <TableHead>Bestätigt</TableHead>
                        <TableHead>Version</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.entries.map((row) => (
                        <TableRow
                          key={row.userId}
                          className="cursor-pointer"
                          tabIndex={0}
                          onClick={() => setUserId(row.userId)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setUserId(row.userId);
                            }
                          }}
                        >
                          <TableCell className="font-mono text-xs">
                            {shortId(row.userId)}
                          </TableCell>
                          <TableCell>{STATUS_LABEL[row.status]}</TableCell>
                          <TableCell className="text-xs text-[var(--ops-muted)]">
                            {row.optedInAt ? formatOpsWhen(row.optedInAt) : "—"}
                          </TableCell>
                          <TableCell className="text-xs text-[var(--ops-muted)]">
                            {row.confirmedAt
                              ? `${formatOpsWhen(row.confirmedAt)} · ${labelOf(METHOD_LABEL, row.confirmMethod)}`
                              : "—"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {row.consentVersion}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </OpsTableFrame>
              </div>
            </>
          ) : !list.isLoading && !list.error ? (
            <OpsEmptyState
              title="Keine Einträge"
              message="Für diesen Filter gibt es nichts."
            />
          ) : null}
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Zurück
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!data || page >= data.pageCount}
              onClick={() => setPage((current) => current + 1)}
            >
              Weiter
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className={OPS_CARD_CLASS}>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Zurückgezogen</CardTitle>
          <CardDescription>Datum und Kanal, ohne E-Mail</CardDescription>
        </CardHeader>
        <CardContent>
          {data && data.withdrawals.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {data.withdrawals.map((row) => (
                <li
                  key={`${row.userId}-${row.withdrawnAt}`}
                  className="flex flex-wrap justify-between gap-2"
                >
                  <span className="font-mono text-xs">
                    {shortId(row.userId)}
                  </span>
                  <span className="text-[var(--ops-muted)]">
                    {formatOpsWhen(row.withdrawnAt)} ·{" "}
                    {CHANNEL_LABEL[row.channel]}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--ops-muted)]">Keine Abmeldungen</p>
          )}
        </CardContent>
      </Card>

      <OpsDetailSheet
        open={Boolean(userId)}
        onOpenChange={(next) => {
          if (!next) closeDetail();
        }}
        title="Opt-in"
        description="Gespeicherter Satz und Verlauf"
        loading={detail.isLoading}
        contentClassName="space-y-4"
      >
        {detail.error ? <OpsSheetError message={detail.error.message} /> : null}
        {!detail.isLoading && !detail.error && !detail.data?.entry ? (
          <OpsSheetEmpty message="Kein Opt-in für dieses Konto." />
        ) : null}
        {detail.data?.entry ? (
          <NotesDetailBody entry={detail.data.entry} />
        ) : null}
      </OpsDetailSheet>
    </div>
  );
}

function Breakdown({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; count: number }[];
}) {
  return (
    <div>
      <p className="mb-1 text-sm font-medium">{title}</p>
      <ul className="space-y-1 text-sm text-[var(--ops-muted)]">
        {rows.map((row) => (
          <li key={row.key} className="flex justify-between gap-3">
            <span>{row.key}</span>
            <span>{row.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EntryFacts({ row }: { row: NotesOptInOverview["entries"][number] }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium">{STATUS_LABEL[row.status]}</p>
      <p className="font-mono text-xs text-[var(--ops-muted)]">
        {shortId(row.userId)}
      </p>
      <p className="text-[var(--ops-muted)]">
        Opt-in {row.optedInAt ? formatOpsWhen(row.optedInAt) : "—"}
      </p>
      <p className="text-[var(--ops-muted)]">
        {row.consentVersion}
        {row.policyVersion ? ` · Datenschutz ${row.policyVersion}` : ""}
      </p>
    </div>
  );
}

function NotesDetailBody({ entry }: { entry: NotesOptInDetailView }) {
  return (
    <div className="space-y-4 text-sm" data-testid="ops-notes-opt-in-detail">
      <p>
        {entry.email ? (
          <button
            type="button"
            className="captain-focus-ring"
            onClick={() =>
              void copyOpsText(entry.email ?? "", "E-Mail kopiert", "message")
            }
          >
            {entry.email}
          </button>
        ) : (
          "Keine E-Mail"
        )}
      </p>
      <dl className="space-y-2">
        <Fact label="Status" value={STATUS_LABEL[entry.status]} />
        <Fact
          label="Opt-in"
          value={entry.optedInAt ? formatOpsWhen(entry.optedInAt) : "—"}
        />
        <Fact
          label="Bestätigt"
          value={
            entry.confirmedAt
              ? `${formatOpsWhen(entry.confirmedAt)} · ${labelOf(METHOD_LABEL, entry.confirmMethod)}`
              : "—"
          }
        />
        <Fact label="Version" value={entry.consentVersion} />
        <Fact label="Datenschutz" value={entry.policyVersion ?? "—"} />
        <Fact label="Quelle" value={labelOf(SOURCE_LABEL, entry.source)} />
        <Fact
          label="Zurückgezogen"
          value={entry.withdrawnAt ? formatOpsWhen(entry.withdrawnAt) : "—"}
        />
      </dl>
      <div>
        <p className="mb-1 font-medium">Gespeicherter Satz</p>
        <p className="whitespace-pre-wrap rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)] px-3 py-3 leading-relaxed">
          {entry.checkboxText ?? "Kein gespeicherter Satz"}
        </p>
      </div>
      <div>
        <p className="mb-1 font-medium">Verlauf</p>
        {entry.audit.length > 0 ? (
          <ul className="space-y-2">
            {entry.audit.map((event) => (
              <li
                key={`${event.at}-${event.action}`}
                className="text-[var(--ops-muted)]"
              >
                {formatOpsWhen(event.at)} ·{" "}
                {ACTION_LABEL[event.action] ?? event.action}
                {event.consentVersion ? ` · ${event.consentVersion}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[var(--ops-muted)]">Kein Verlauf</p>
        )}
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-2">
      <dt className="text-[var(--ops-muted)]">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
