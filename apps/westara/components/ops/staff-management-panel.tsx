"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  OpsConfirmSheet,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsSelect } from "@/components/ops/ops-select";
import { OpsMetricChip } from "@/components/ops/ops-status";
import {
  OpsTableEmptyRow,
  OpsTableFrame,
} from "@/components/ops/ops-table-frame";
import { StatusPill } from "@/components/ops/status-pill";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { opsStaffMfaPillKey } from "@/lib/ops/ops-status-tone";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import {
  buildStaffMfaPosture,
  type StaffDirectoryRow,
} from "@/lib/ops/staff-directory-shared";
import { staffMfaStatusLabel } from "@/lib/ops/staff-mfa-shared";
import { STAFF_ROLES, type StaffRole } from "@/lib/ops/staff-roles-shared";
import { cn } from "@/lib/utils";
export function StaffManagementPanel() {
  const queryClient = useQueryClient();
  const [showRevoked, setShowRevoked] = useState(false);
  const [addEmail, setAddEmail] = useState("");
  const [addRole, setAddRole] = useState<StaffRole>("support");
  const [addNote, setAddNote] = useState("");

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["ops-staff", showRevoked],
    queryFn: async () => {
      const params = showRevoked ? "?includeRevoked=1" : "";
      return captainFetchJson<{ staff: StaffDirectoryRow[] }>(
        `/api/ops/staff${params}`,
      );
    },
  });

  const grantMutation = useMutation({
    mutationFn: async () => {
      await captainFetchJson("/api/ops/staff", {
        method: "POST",
        body: JSON.stringify({
          emailOrUserId: addEmail.trim(),
          role: addRole,
          note: addNote.trim() || undefined,
        }),
      });
    },
    onSuccess: () => {
      toast.success("Staff access granted");
      setAddEmail("");
      setAddNote("");
      void queryClient.invalidateQueries({ queryKey: ["ops-staff"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: async (input: {
      userId: string;
      role?: StaffRole;
      note?: string | null;
    }) => {
      await captainFetchJson(`/api/ops/staff/${input.userId}`, {
        method: "PATCH",
        body: JSON.stringify({
          role: input.role,
          note: input.note,
        }),
      });
    },
    onSuccess: () => {
      toast.success("Staff updated");
      void queryClient.invalidateQueries({ queryKey: ["ops-staff"] });
    },
    onError: (err: Error) => toast.error(err.message || "Update failed"),
  });

  const revokeMutation = useMutation({
    mutationFn: async (userId: string) => {
      await captainFetchJson(`/api/ops/staff/${userId}`, { method: "DELETE" });
    },
    onSuccess: () => {
      toast.success("Staff access revoked");
      void queryClient.invalidateQueries({ queryKey: ["ops-staff"] });
    },
    onError: (err: Error) => toast.error(err.message || "Revoke failed"),
  });

  const reactivateMutation = useMutation({
    mutationFn: async (userId: string) => {
      await captainFetchJson(`/api/ops/staff/${userId}/reactivate`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      toast.success("Staff access reactivated");
      void queryClient.invalidateQueries({ queryKey: ["ops-staff"] });
    },
    onError: (err: Error) => toast.error(err.message || "Reactivate failed"),
  });

  const staff = data?.staff ?? [];
  const mfaPosture = buildStaffMfaPosture(staff);
  const [confirmAction, setConfirmAction] = useState<{
    type: "revoke" | "reactivate";
    row: StaffDirectoryRow;
  } | null>(null);

  const confirmBusy = revokeMutation.isPending || reactivateMutation.isPending;

  return (
    <div>
      <OpsPageHeader
        title="Staff"
        backHref="/ops"
        description="Operator roles · soft revoke · audited."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/ops/mfa"
              className="captain-focus-ring inline-flex h-8 items-center rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2.5 text-xs font-medium text-[var(--ops-fg)] hover:bg-[var(--ops-hover)]"
            >
              My MFA
            </Link>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              aria-label={
                isFetching ? "Refreshing…" : "Refresh staff directory"
              }
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          </div>
        }
      />

      {!isLoading && staff.length > 0 ? (
        <Card
          className={cn(
            "mb-6 border-[var(--ops-border)] bg-[var(--ops-panel)]",
            mfaPosture.needsAttention && "border-amber-500/35",
          )}
        >
          <CardHeader className="pb-2">
            <CardTitle className="text-base">MFA</CardTitle>
            <CardDescription>
              Active staff only. MFA is required before Ops access.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <StatusPill
                status={mfaPosture.needsAttention ? "warn" : "ok"}
                label={mfaPosture.needsAttention ? "Warn" : "OK"}
              />
              <p className="text-sm text-[var(--ops-muted)]">
                {mfaPosture.needsAttention ? mfaPosture.detail : "No action"}
              </p>
            </div>
            {!mfaPosture.needsAttention ? (
              <p className="mt-2 text-sm text-[var(--ops-muted)]">
                {mfaPosture.detail}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="mb-4 flex items-center gap-2">
        <label className="inline-flex min-h-11 items-center gap-2 text-sm text-[var(--ops-muted)]">
          <input
            type="checkbox"
            checked={showRevoked}
            onChange={(e) => setShowRevoked(e.target.checked)}
            className="size-5 rounded border-input"
          />
          Show revoked staff
        </label>
      </div>

      <Card className="mb-6 border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Grant staff access</CardTitle>
          <CardDescription>
            Staff must complete MFA before opening Captain Ops.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1 space-y-1">
              <label
                className="text-sm text-[var(--ops-muted)]"
                htmlFor="add-email"
              >
                Email or user ID
              </label>
              <Input
                id="add-email"
                value={addEmail}
                onChange={(e) => setAddEmail(e.target.value)}
                placeholder="ops@example.com"
              />
            </div>
            <div className="space-y-1">
              <label
                className="text-sm text-[var(--ops-muted)]"
                htmlFor="add-role"
              >
                Role
              </label>
              <OpsSelect<StaffRole>
                id="add-role"
                size="sm"
                value={addRole}
                onValueChange={setAddRole}
                className="w-[160px]"
                options={STAFF_ROLES.map((role) => ({
                  value: role,
                  label: role,
                }))}
              />
            </div>
            <div className="min-w-[160px] flex-1 space-y-1">
              <label
                className="text-sm text-[var(--ops-muted)]"
                htmlFor="add-note"
              >
                Note
              </label>
              <Input
                id="add-note"
                value={addNote}
                onChange={(e) => setAddNote(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <Button
              type="button"
              className="gap-1.5"
              disabled={!addEmail.trim() || grantMutation.isPending}
              onClick={() => grantMutation.mutate()}
            >
              <UserPlus className="size-4" aria-hidden />
              Add staff
            </Button>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <div className="mb-4">
          <OpsErrorCard
            title="Could not load staff"
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        </div>
      ) : null}

      <OpsTableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Operator</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>MFA</TableHead>
              <TableHead>Last active</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-[var(--ops-muted)]">
                  Loading…
                </TableCell>
              </TableRow>
            ) : error ? null : staff.length === 0 ? (
              <OpsTableEmptyRow
                colSpan={6}
                message={
                  showRevoked ? "No revoked staff." : "No active staff rows."
                }
              />
            ) : (
              staff.map((row) => (
                <StaffRow
                  key={row.userId}
                  row={row}
                  onUpdate={(patch) =>
                    updateMutation.mutate({ userId: row.userId, ...patch })
                  }
                  onRevoke={() => setConfirmAction({ type: "revoke", row })}
                  onReactivate={() =>
                    setConfirmAction({ type: "reactivate", row })
                  }
                  updating={
                    updateMutation.isPending ||
                    revokeMutation.isPending ||
                    reactivateMutation.isPending
                  }
                />
              ))
            )}
          </TableBody>
        </Table>
      </OpsTableFrame>

      {confirmAction ? (
        <OpsConfirmSheet
          key={`${confirmAction.type}-${confirmAction.row.userId}`}
          open
          onOpenChange={(open) => {
            if (!open) setConfirmAction(null);
          }}
          title={
            confirmAction.type === "revoke"
              ? "Revoke staff access"
              : "Reactivate staff access"
          }
          description={
            confirmAction.type === "revoke"
              ? "Soft revoke — the operator loses ops access immediately. The row is kept for audit history."
              : "Restore ops access for this operator. They must still pass MFA on next sign-in."
          }
          confirmLabel={
            confirmAction.type === "revoke"
              ? "Revoke access"
              : "Reactivate access"
          }
          confirmVariant={
            confirmAction.type === "revoke" ? "destructive" : "default"
          }
          busy={confirmBusy}
          onConfirm={() => {
            if (confirmAction.type === "revoke") {
              revokeMutation.mutate(confirmAction.row.userId, {
                onSuccess: () => setConfirmAction(null),
              });
            } else {
              reactivateMutation.mutate(confirmAction.row.userId, {
                onSuccess: () => setConfirmAction(null),
              });
            }
          }}
          summary={
            <OpsSheetSummary>
              <OpsSheetMetaList>
                <OpsSheetMetaItem label="Operator">
                  <span className="font-medium">{confirmAction.row.email}</span>
                  {confirmAction.row.name ? (
                    <span className="mt-1 block text-sm text-[var(--ops-muted)]">
                      {confirmAction.row.name}
                    </span>
                  ) : null}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Role">
                  {confirmAction.row.roles[0] ?? "support"}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="MFA">
                  {staffMfaStatusLabel(confirmAction.row.mfaStatus)}
                </OpsSheetMetaItem>
              </OpsSheetMetaList>
            </OpsSheetSummary>
          }
        />
      ) : null}
    </div>
  );
}

function StaffRow({
  row,
  onUpdate,
  onRevoke,
  onReactivate,
  updating,
}: {
  row: StaffDirectoryRow;
  onUpdate: (patch: { role?: StaffRole; note?: string | null }) => void;
  onRevoke: () => void;
  onReactivate: () => void;
  updating: boolean;
}) {
  const primaryRole = row.roles[0] ?? "support";
  const [role, setRole] = useState<StaffRole>(primaryRole);
  const [note, setNote] = useState(row.note ?? "");

  return (
    <TableRow className={cn(row.revoked && "opacity-60")}>
      <TableCell data-label="Operator">
        <div className={cn("font-medium", row.revoked && "line-through")}>
          {row.email}
        </div>
        {row.name ? (
          <div className="text-sm text-[var(--ops-muted)]">{row.name}</div>
        ) : null}
        <div className="mt-1 flex flex-wrap gap-1">
          {row.revoked ? <StatusPill status="revoked" label="Revoked" /> : null}
          {row.legacyEnvFallback ? (
            <OpsMetricChip className="text-sm">env fallback</OpsMetricChip>
          ) : null}
        </div>
      </TableCell>
      <TableCell data-label="Role">
        {row.revoked ? (
          <span className="text-sm">{primaryRole}</span>
        ) : (
          <OpsSelect<StaffRole>
            size="sm"
            value={role}
            onValueChange={setRole}
            className="w-[140px] sm:h-8"
            aria-label={`Role for ${row.email}`}
            options={STAFF_ROLES.map((r) => ({
              value: r,
              label: r,
            }))}
          />
        )}
      </TableCell>
      <TableCell data-label="MFA">
        <StatusPill
          status={opsStaffMfaPillKey(row.mfaStatus)}
          label={staffMfaStatusLabel(row.mfaStatus)}
        />
      </TableCell>
      <TableCell
        data-label="Last active"
        className="text-sm text-[var(--ops-muted)]"
      >
        {formatOpsWhen(row.lastSeenAt)}
      </TableCell>
      <TableCell data-label="Note">
        {row.revoked ? (
          <span className="text-sm text-[var(--ops-muted)]">{note || "—"}</span>
        ) : (
          <Input
            className="h-8 min-w-[120px]"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="—"
          />
        )}
      </TableCell>
      <TableCell data-label="Actions" className="text-right">
        <div className="flex flex-wrap gap-2">
          {row.revoked ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={updating || row.legacyEnvFallback}
              onClick={onReactivate}
            >
              Reactivate
            </Button>
          ) : (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={updating}
                onClick={() => {
                  const roleChanged = role !== primaryRole;
                  const noteChanged = note !== (row.note ?? "");
                  if (!roleChanged && !noteChanged) return;
                  onUpdate({
                    role: roleChanged ? role : undefined,
                    note: noteChanged || roleChanged ? note : undefined,
                  });
                }}
              >
                Save
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={updating || row.legacyEnvFallback}
                onClick={onRevoke}
              >
                Revoke
              </Button>
            </>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
