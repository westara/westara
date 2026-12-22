"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2, LogOut, Unlink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useHouseholdCopy } from "@/hooks/use-household-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { shouldShowHouseholdDisband } from "@/lib/captain/profile/data-danger-shared";
import { downloadCaptainDataExport } from "@/lib/captain/profile/data-export-client";
import { toast } from "@/lib/captain/toast/captain-toast";
import { invalidateHouseholdFilter } from "@/lib/household/household-filter-query-shared";
import type {
  HouseholdMemberRow,
  HouseholdOverview,
} from "@/lib/household/household-shared";
import {
  canEndHouseholdSharing,
  canLeaveHousehold,
} from "@/lib/household/roles-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

export type ProfileDangerZoneProps = {
  /**
   * When provided by HouseholdSettings, skip a second network load.
   * Parent owns overview/members; pass `onReload` so transfer can refresh.
   */
  overview?: HouseholdOverview;
  members?: HouseholdMemberRow[];
  onReload?: () => void | Promise<void>;
};

/**
 * Household-level danger (Household settings):
 * leave · end sharing · transfer ownership · disband (multi-member only).
 * Data wipes and full account delete live on Profile.
 */
export function ProfileDangerZone({
  overview: overviewProp,
  members: membersProp,
  onReload,
}: ProfileDangerZoneProps = {}) {
  const h = useHouseholdCopy();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const controlled = overviewProp != null;

  /** Uncontrolled only — when parent injects data we read props directly. */
  const [fetchedOverview, setFetchedOverview] =
    useState<HouseholdOverview | null>(null);
  const [fetchedMembers, setFetchedMembers] = useState<HouseholdMemberRow[]>(
    [],
  );
  const [loading, setLoading] = useState(!controlled);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [endSharingOpen, setEndSharingOpen] = useState(false);
  const [endingSharing, setEndingSharing] = useState(false);
  const [transferUserId, setTransferUserId] = useState("");
  const [transferConfirmOpen, setTransferConfirmOpen] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const overview = controlled ? overviewProp : fetchedOverview;
  const members = controlled ? (membersProp ?? []) : fetchedMembers;

  const load = useCallback(async () => {
    const [overviewRes, membersRes] = await Promise.all([
      fetch("/api/settings/household"),
      fetch("/api/settings/household/members"),
    ]);
    if (!overviewRes.ok) {
      setFetchedOverview(null);
      setFetchedMembers([]);
      return;
    }
    const overviewData = (await overviewRes.json()) as {
      overview: HouseholdOverview;
    };
    setFetchedOverview(overviewData.overview);
    if (membersRes.ok) {
      const membersData = (await membersRes.json()) as {
        members: HouseholdMemberRow[];
      };
      setFetchedMembers(membersData.members);
    } else {
      setFetchedMembers([]);
    }
  }, []);

  useEffect(() => {
    if (controlled) return;
    let cancelled = false;
    void (async () => {
      await withBusy(
        setLoading,
        async () => {
          try {
            await load();
          } catch {
            if (!cancelled) {
              setFetchedOverview(null);
              setFetchedMembers([]);
            }
          }
        },
        { shouldClear: () => !cancelled },
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [controlled, load]);

  async function leaveHousehold() {
    await withBusy(setLeaving, async () => {
      try {
        const data = await captainFetchJson<{ redirectTo?: string }>(
          "/api/settings/household/leave",
          { method: "POST" },
        );
        toast.success(h.toasts.left);
        invalidateHouseholdFilter(queryClient);
        router.push(data.redirectTo ?? "/bridge");
      } catch (err) {
        toastCaptainError(h.errors.leave, err);
      }
    });
    setLeaveOpen(false);
  }

  async function endSharing() {
    await withBusy(setEndingSharing, async () => {
      try {
        await captainFetchJson("/api/settings/household/end-sharing", {
          method: "POST",
        });
        toast.success(h.toasts.sharingEnded);
        invalidateHouseholdFilter(queryClient);
        setEndSharingOpen(false);
        if (onReload) {
          await onReload();
        } else if (!controlled) {
          await load();
        }
        router.refresh();
      } catch (err) {
        toastCaptainError(h.errors.endSharing, err);
      }
    });
  }

  async function transferOwnership() {
    if (!transferUserId || !overview) return;
    await withBusy(setTransferring, async () => {
      try {
        const data = await captainFetchJson<{
          members?: HouseholdMemberRow[];
          overview?: HouseholdOverview;
        }>("/api/settings/household/transfer-ownership", {
          method: "POST",
          body: JSON.stringify({ newOwnerUserId: transferUserId }),
        });
        if (!controlled) {
          if (data.members) setFetchedMembers(data.members);
          if (data.overview) setFetchedOverview(data.overview);
        }
        setTransferUserId("");
        setTransferConfirmOpen(false);
        toast.success(h.toasts.ownershipTransferred);
        if (onReload) {
          await onReload();
        } else if (!controlled) {
          await load();
        }
      } catch (err) {
        toastCaptainError(h.errors.transfer, err);
      }
    });
  }

  async function deleteHousehold() {
    if (!overview) return;
    await withBusy(setDeleting, async () => {
      try {
        const data = await captainFetchJson<{ redirectTo?: string }>(
          "/api/settings/household",
          {
            method: "DELETE",
            body: JSON.stringify({ confirmName: deleteConfirmName }),
          },
        );
        toast.success(h.toasts.deleted);
        router.push(data.redirectTo ?? "/bridge");
      } catch (err) {
        toastCaptainError(h.errors.delete, err);
      }
    });
    setDeleteOpen(false);
  }

  if (loading) {
    return (
      <ProfileSettingsGroup id="household-danger" title={h.danger.title}>
        <div className="flex items-center gap-2 px-4 py-3.5 captain-type-meta text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {h.loading}
        </div>
      </ProfileSettingsGroup>
    );
  }

  if (!overview) return null;

  const actorUserId = overview.actorUserId ?? "";
  const canLeave = canLeaveHousehold(
    overview.actorRole,
    overview.ownerId === actorUserId,
  );
  const isOwner = overview.actorRole === "owner";
  const transferCandidates = members.filter(
    (m) => !m.isOwner && m.userId !== actorUserId,
  );
  const showTransfer = isOwner && transferCandidates.length > 0;
  const showEndSharing = canEndHouseholdSharing({
    actorRole: overview.actorRole,
    memberCount: overview.memberCount,
    pendingInviteCount: overview.pendingInviteCount,
  });
  const showOwnerDisband = shouldShowHouseholdDisband({
    isOwner,
    memberCount: overview.memberCount,
    pendingInviteCount: overview.pendingInviteCount,
  });

  // Owners always see a pointer to Profile data resets; members need leave/transfer/disband.
  if (!canLeave && !showTransfer && !showOwnerDisband && !isOwner) return null;

  return (
    <>
      <ProfileSettingsGroup
        id="household-danger"
        title={h.danger.title}
        hint={h.danger.description}
        hintAria={h.danger.description}
      >
        {canLeave ? (
          <ProfileSettingsRow
            label={h.danger.leaveTitle}
            description={h.danger.leaveDesc}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="captain-touch captain-button-outline shrink-0"
              data-testid="household-leave"
              onClick={() => setLeaveOpen(true)}
            >
              <LogOut className="mr-2 size-4" />
              {h.danger.leave}
            </Button>
          </ProfileSettingsRow>
        ) : null}

        {showEndSharing ? (
          <ProfileSettingsRow
            label={h.danger.endSharingTitle}
            description={h.danger.endSharingDesc}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="captain-touch captain-button-outline shrink-0"
              data-testid="household-end-sharing"
              onClick={() => setEndSharingOpen(true)}
            >
              <Unlink className="mr-2 size-4" />
              {h.danger.endSharing}
            </Button>
          </ProfileSettingsRow>
        ) : null}

        {showTransfer ? (
          <>
            <ProfileSettingsRow
              label={h.danger.transferTitle}
              description={h.danger.transferDesc}
              htmlFor="profile-transfer-member"
              align="start"
            >
              <select
                id="profile-transfer-member"
                className="captain-input captain-focus-ring h-10 w-full rounded-md border border-input px-3 text-sm sm:w-[14rem]"
                value={transferUserId}
                onChange={(e) => setTransferUserId(e.target.value)}
              >
                <option value="">{h.danger.selectMember}</option>
                {transferCandidates.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName} ({h.roleLabel(m.role)})
                  </option>
                ))}
              </select>
            </ProfileSettingsRow>
            <div className="flex justify-end px-4 py-3">
              <Button
                variant="gold"
                type="button"
                size="sm"
                className="captain-touch captain-button-gold h-9 shrink-0"
                disabled={!transferUserId}
                onClick={() => setTransferConfirmOpen(true)}
              >
                {h.danger.transfer}
              </Button>
            </div>
          </>
        ) : null}

        {showOwnerDisband ? (
          <ProfileSettingsRow
            label={h.danger.deleteTitle}
            description={h.danger.deleteDesc}
            tone="danger"
          >
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="captain-touch shrink-0"
              onClick={() => {
                setDeleteConfirmName("");
                setDeleteOpen(true);
              }}
            >
              {h.danger.delete}
            </Button>
          </ProfileSettingsRow>
        ) : null}

        {isOwner ? (
          <ProfileSettingsRow
            label={h.danger.dataResetTitle}
            description={h.danger.dataResetDesc}
            align="start"
          >
            <Link
              href="/settings/profile#profile-data-danger"
              className="profile-settings-link captain-touch captain-focus-ring captain-type-meta shrink-0 rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {h.danger.dataResetLink}
            </Link>
          </ProfileSettingsRow>
        ) : null}
      </ProfileSettingsGroup>

      <CaptainConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={h.confirm.leaveTitle}
        description={h.confirm.leaveDesc}
        confirmLabel={h.confirm.leaveHousehold}
        variant="destructive"
        loading={leaving}
        confirmTestId="household-leave-confirm"
        onConfirm={() => void leaveHousehold()}
      />

      <CaptainConfirmDialog
        open={endSharingOpen}
        onOpenChange={setEndSharingOpen}
        title={h.confirm.endSharingTitle}
        description={h.confirm.endSharingDesc}
        confirmLabel={h.confirm.endSharingAction}
        variant="destructive"
        loading={endingSharing}
        confirmTestId="household-end-sharing-confirm"
        onConfirm={() => void endSharing()}
      />

      <CaptainConfirmDialog
        open={transferConfirmOpen}
        onOpenChange={setTransferConfirmOpen}
        title={h.confirm.transferTitle}
        description={h.confirm.transferDesc}
        confirmLabel={h.danger.transfer}
        loading={transferring}
        onConfirm={() => void transferOwnership()}
      />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{h.confirm.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <span className="block">
                {h.confirm.deleteDesc(overview.name)}
              </span>
              <span className="block text-muted-foreground">
                {h.confirm.deleteExportHint}
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="captain-touch captain-button-outline shrink-0"
              disabled={exporting || deleting}
              onClick={() => {
                void (async () => {
                  setExporting(true);
                  try {
                    await downloadCaptainDataExport(
                      {
                        success: h.export.success,
                        failed: h.export.failed,
                      },
                      localizeError,
                    );
                  } finally {
                    setExporting(false);
                  }
                })();
              }}
            >
              {exporting ? h.export.downloading : h.export.download}
            </Button>
          </div>
          <Input
            value={deleteConfirmName}
            onChange={(e) => setDeleteConfirmName(e.target.value)}
            placeholder={overview.name}
            aria-label={h.confirm.confirmNameAria}
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>
              {h.common.cancel}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={
                deleting || deleteConfirmName.trim() !== overview.name.trim()
              }
              onClick={(event) => {
                event.preventDefault();
                void deleteHousehold();
              }}
            >
              {deleting ? h.common.deleting : h.danger.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
