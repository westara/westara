"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Crown, Loader2, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { HouseholdIlliquidSettingsBody } from "@/components/captain/accounts/illiquid-plan-gate";
import { BudgetDefaultCategoriesEditor } from "@/components/captain/budget-default-categories-editor";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { SettingsContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { CaptainMotionStagger } from "@/components/captain/captain-motion-stagger";
import { ProfileDangerZone } from "@/components/captain/profile-danger-zone";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import { SettingsCrossNav } from "@/components/captain/settings/settings-cross-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BridgeSetupProgressPayload } from "@/hooks/use-bridge-setup-progress";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useDeployment } from "@/hooks/use-deployment";
import { useHasFeature } from "@/hooks/use-entitlements";
import { useHouseholdCopy } from "@/hooks/use-household-copy";
import {
  DISPLAY_NAME_MAX_LENGTH,
  useSaveDisplayName,
} from "@/hooks/use-save-display-name";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import {
  BRIDGE_SETUP_PROGRESS_QUERY_KEY,
  invalidateBridgeSetupProgress,
  withFamilyInviteSent,
} from "@/lib/captain/bridge/setup-progress-query-shared";
import { shouldHideInvestmentNav } from "@/lib/captain/core/captain-focus-shared";
import { isUserSetHouseholdName } from "@/lib/captain/core/household-name-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { isUnlimitedQuota } from "@/lib/entitlements/catalog-shared";
import { invalidateHouseholdFilter } from "@/lib/household/household-filter-query-shared";
import { shouldShowHouseholdCollaborationPanels } from "@/lib/household/household-nav-shared";
import type {
  HouseholdInviteRow,
  HouseholdMemberRow,
  HouseholdOverview,
} from "@/lib/household/household-shared";
import {
  assignableRolesForActor,
  canActorChangeMemberRole,
  canActorRemoveMember,
  INVITE_ROLES,
  type InviteRole,
} from "@/lib/household/roles-shared";
import { withBusy, withBusyKey } from "@/lib/react/with-busy-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";
import { useCaptainIlliquid } from "@/providers/captain-illiquid-provider";

/** Role pills — light + dark pairs (pale *-200 text fails on light cards). */
function roleBadgeClass(role: string): string {
  switch (role) {
    case "owner":
      return "border-amber-600/30 bg-amber-500/12 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/12 dark:text-amber-200";
    case "admin":
      return "border-sky-600/30 bg-sky-500/12 text-sky-800 dark:border-sky-500/35 dark:bg-sky-500/12 dark:text-sky-200";
    case "member":
      return "border-emerald-600/30 bg-emerald-500/12 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/12 dark:text-emerald-200";
    default:
      return "border-border/60 bg-muted/40 text-muted-foreground";
  }
}

/**
 * Family collaboration — same dense settings language as Profile.
 * Tarif / quotas: /settings/billing. Categories + danger live here.
 */
export function HouseholdSettings() {
  const h = useHouseholdCopy();
  const tHousehold = useTranslations("household");
  // Self-hosted: no email invites; the server admin adds members by CLI.
  const selfHosted = useDeployment().mode === "sovereign";
  const queryClient = useQueryClient();
  const { toastCaptainError } = useCaptainErrorToast();
  const { focus } = useCaptainFocus();
  const illiquidEntitled = useHasFeature("illiquid_assets");
  const { illiquidEnabled, setIlliquidEnabled } = useCaptainIlliquid();
  const [savingIlliquid, setSavingIlliquid] = useState(false);
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<HouseholdOverview | null>(null);
  const [members, setMembers] = useState<HouseholdMemberRow[]>([]);
  const [invites, setInvites] = useState<HouseholdInviteRow[]>([]);
  const [householdName, setHouseholdName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [needsName, setNeedsName] = useState(false);
  const [yourName, setYourName] = useState("");
  const saveDisplayName = useSaveDisplayName();
  const [inviteRole, setInviteRole] = useState<InviteRole>("member");
  const [sendingInvite, setSendingInvite] = useState(false);
  const [createdInviteLink, setCreatedInviteLink] = useState<{
    email: string;
    url: string;
    emailSent: boolean;
  } | null>(null);
  const [inviteLinkCopied, setInviteLinkCopied] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roleChangingId, setRoleChangingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    userId: string;
    name: string;
    role: InviteRole;
  } | null>(null);
  const [pendingRemove, setPendingRemove] = useState<{
    userId: string;
    name: string;
  } | null>(null);

  const reload = useCallback(async () => {
    const [overviewRes, membersRes, illiquidRes] = await Promise.all([
      fetch("/api/settings/household"),
      fetch("/api/settings/household/members"),
      fetch("/api/settings/illiquid"),
    ]);

    if (!overviewRes.ok || !membersRes.ok) {
      const data = (await overviewRes.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(data.error ?? h.errors.loadSettings);
    }

    const overviewData = (await overviewRes.json()) as {
      overview: HouseholdOverview;
      needsName?: boolean;
    };
    const membersData = (await membersRes.json()) as {
      members: HouseholdMemberRow[];
    };

    if (illiquidRes.ok) {
      const illiquidData = (await illiquidRes.json()) as {
        illiquidEnabled?: boolean;
      };
      setIlliquidEnabled(Boolean(illiquidData.illiquidEnabled));
    }

    setOverview(overviewData.overview);
    setNeedsName(overviewData.needsName === true);
    setHouseholdName(overviewData.overview.name);
    setMembers(membersData.members);
    // Runs after every member change here: the person filters re-read too.
    invalidateHouseholdFilter(queryClient);

    if (overviewData.overview.canManageMembers) {
      const invitesRes = await fetch("/api/settings/household/invites");
      if (invitesRes.ok) {
        const invitesData = (await invitesRes.json()) as {
          invites: HouseholdInviteRow[];
        };
        setInvites(invitesData.invites);
      }
    } else {
      setInvites([]);
    }
  }, [h.errors.loadSettings, queryClient, setIlliquidEnabled]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await withBusy(
        setLoading,
        async () => {
          try {
            await reload();
          } catch (err) {
            if (!cancelled) {
              setError(err instanceof Error ? err.message : h.errors.load);
            }
          }
        },
        { shouldClear: () => !cancelled },
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [h.errors.load, reload]);

  useEffect(() => {
    if (!overview?.canManageMembers) return;
    if (householdName.trim() === overview.name) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [overview, householdName]);

  function refreshSetupProgress() {
    void invalidateBridgeSetupProgress(queryClient);
  }

  function noteInviteSent() {
    queryClient.setQueryData<BridgeSetupProgressPayload>(
      BRIDGE_SETUP_PROGRESS_QUERY_KEY,
      (current) => (current ? withFamilyInviteSent(current) : current),
    );
    refreshSetupProgress();
  }

  async function saveHouseholdName() {
    if (!overview) return;
    await withBusy(setSavingName, async () => {
      try {
        const data = await captainFetchJson<{ overview?: HouseholdOverview }>(
          "/api/settings/household",
          {
            method: "PATCH",
            body: JSON.stringify({ name: householdName }),
          },
        );
        if (data.overview) setOverview(data.overview);
        refreshSetupProgress();
        toast.success(h.toasts.nameUpdated);
      } catch (err) {
        toastCaptainError(h.errors.updateName, err);
      }
    });
  }

  async function sendInvite() {
    if (!overview?.canInvite) return;
    await withBusy(setSendingInvite, async () => {
      try {
        const nextName = householdName.trim();
        if (nextName && nextName !== overview.name.trim()) {
          const named = await captainFetchJson<{
            overview?: HouseholdOverview;
          }>("/api/settings/household", {
            method: "PATCH",
            body: JSON.stringify({ name: nextName }),
          });
          if (named.overview) setOverview(named.overview);
        }
        // Before the invite, so the email says who it is from.
        if (needsName && yourName.trim()) {
          await saveDisplayName(yourName);
          setNeedsName(false);
        }
        const submittedEmail = inviteEmail.trim();
        const data = await captainFetchJson<{
          invites?: HouseholdInviteRow[];
          inviteUrl?: string;
          emailSent?: boolean;
        }>("/api/settings/household/invites", {
          method: "POST",
          body: JSON.stringify({ email: submittedEmail, role: inviteRole }),
        });
        setInvites(data.invites ?? []);
        setInviteEmail("");
        if (data.inviteUrl) {
          setCreatedInviteLink({
            email: submittedEmail,
            url: data.inviteUrl,
            emailSent: data.emailSent !== false,
          });
          setInviteLinkCopied(false);
        }
        noteInviteSent();
        await reload();
        toast.success(
          data.emailSent === false
            ? tHousehold("toasts.inviteLinkCreated")
            : h.toasts.inviteSent,
        );
      } catch (err) {
        toastCaptainError(h.errors.sendInvite, err);
      }
    });
  }

  async function revokeInvite(inviteId: string) {
    await withBusyKey(setRevokingId, inviteId, async () => {
      try {
        const data = await captainFetchJson<{ invites?: HouseholdInviteRow[] }>(
          `/api/settings/household/invites/${inviteId}`,
          { method: "DELETE" },
        );
        setInvites(data.invites ?? []);
        refreshSetupProgress();
        await reload();
        toast.success(h.toasts.inviteRevoked);
      } catch (err) {
        toastCaptainError(h.errors.revokeInvite, err);
      }
    });
  }

  async function applyRoleChange() {
    if (!pendingRoleChange || !overview) return;
    const userId = pendingRoleChange.userId;
    const role = pendingRoleChange.role;
    await withBusyKey(setRoleChangingId, userId, async () => {
      try {
        const data = await captainFetchJson<{ members?: HouseholdMemberRow[] }>(
          `/api/settings/household/members/${userId}`,
          {
            method: "PATCH",
            body: JSON.stringify({ role }),
          },
        );
        setMembers(data.members ?? []);
        setPendingRoleChange(null);
        toast.success(h.toasts.roleUpdated);
      } catch (err) {
        toastCaptainError(h.errors.updateRole, err);
      }
    });
  }

  async function applyRemoveMember() {
    if (!pendingRemove) return;
    const userId = pendingRemove.userId;
    await withBusyKey(setRemovingId, userId, async () => {
      try {
        const data = await captainFetchJson<{ members?: HouseholdMemberRow[] }>(
          `/api/settings/household/members/${userId}`,
          { method: "DELETE" },
        );
        setMembers(data.members ?? []);
        setPendingRemove(null);
        refreshSetupProgress();
        await reload();
        toast.success(h.toasts.memberRemoved);
      } catch (err) {
        toastCaptainError(h.errors.removeMember, err);
      }
    });
  }

  if (loading) {
    return <SettingsContentSkeleton />;
  }

  if (error || !overview) {
    return (
      <p className="py-8 text-center text-sm text-destructive" role="alert">
        {error ?? h.notFound}
      </p>
    );
  }

  const planId = overview.entitlements.planId;
  const localizedPlanLabel = h.planLabel(planId);
  const memberLimitLabel = isUnlimitedQuota(overview.memberQuota)
    ? h.common.unlimited
    : String(overview.memberQuota);
  const actorUserId = overview.actorUserId ?? "";
  const assignableRoles = assignableRolesForActor(overview.actorRole);
  const showCollaborationPanels = shouldShowHouseholdCollaborationPanels({
    isSovereign: overview.isSovereign,
    householdInvites: overview.entitlements.features.household_invites,
  });
  const nameDirty =
    overview.canManageMembers && householdName.trim() !== overview.name;

  const discardName = () => {
    setHouseholdName(overview.name);
  };

  const overviewHint = overview.isSovereign
    ? h.overview.sovereignDesc
    : showCollaborationPanels
      ? h.overview.planDesc(localizedPlanLabel)
      : h.overview.soloCollabHint;

  const planRowDescription = overview.entitlements.features.household_invites
    ? h.overview.invitesEnabled
    : showCollaborationPanels
      ? h.overview.invitesUpgrade
      : h.overview.soloCollabHint;

  return (
    <CaptainMotionStagger
      staggerKpis={false}
      className="profile-settings-root profile-settings-root--stack"
    >
      <ProfileSettingsGroup
        id="household-overview"
        title={h.overview.title}
        hint={overviewHint}
        hintAria={h.overview.title}
        footer={
          nameDirty ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="captain-button-outline captain-touch h-9"
                disabled={savingName}
                onClick={discardName}
              >
                {h.common.discard}
              </Button>
              <Button
                variant="gold"
                type="button"
                size="sm"
                className="captain-button-gold captain-touch h-9"
                disabled={savingName}
                onClick={() => void saveHouseholdName()}
              >
                {savingName ? h.common.saving : h.overview.saveName}
              </Button>
            </div>
          ) : null
        }
      >
        <ProfileSettingsRow
          label={h.overview.nameLabel}
          htmlFor="household-name"
        >
          {overview.canManageMembers ? (
            <Input
              id="household-name"
              name="householdName"
              autoComplete="organization"
              spellCheck={false}
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
              maxLength={120}
              className="captain-input h-10 w-full sm:w-[16rem]"
            />
          ) : (
            <p className="text-sm font-medium text-foreground">
              {overview.name}
            </p>
          )}
        </ProfileSettingsRow>

        {showCollaborationPanels ? (
          <>
            <ProfileSettingsRow label={h.overview.owner}>
              <p className="min-w-0 text-right text-sm font-medium text-foreground">
                {overview.ownerName}
              </p>
            </ProfileSettingsRow>

            <ProfileSettingsRow label={h.overview.members}>
              <p className="min-w-0 text-right text-sm font-medium tabular-nums text-foreground">
                {overview.memberCount}
                {!overview.isSovereign ? ` / ${memberLimitLabel}` : null}
                {overview.pendingInviteCount > 0 ? (
                  <span className="mt-0.5 block captain-type-meta font-normal tabular-nums text-muted-foreground">
                    {h.pendingInvites(overview.pendingInviteCount)}
                  </span>
                ) : null}
              </p>
            </ProfileSettingsRow>

            <ProfileSettingsRow label={h.overview.yourRole}>
              <Badge
                variant="outline"
                className={roleBadgeClass(overview.actorRole)}
              >
                {h.roleLabel(overview.actorRole)}
              </Badge>
            </ProfileSettingsRow>

            <ProfileSettingsRow label={h.overview.created}>
              <p className="min-w-0 text-right text-sm font-medium text-foreground">
                {h.formatDate(overview.createdAt)}
              </p>
            </ProfileSettingsRow>
          </>
        ) : null}

        {!overview.isSovereign ? (
          <ProfileSettingsRow
            label={localizedPlanLabel}
            description={planRowDescription}
            align="start"
          >
            <Link
              href={
                showCollaborationPanels
                  ? SETTINGS_BILLING_PATH
                  : `${SETTINGS_BILLING_PATH}?plan=family&source=household_solo`
              }
              className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {h.overview.viewBilling}
            </Link>
          </ProfileSettingsRow>
        ) : null}
      </ProfileSettingsGroup>

      {showCollaborationPanels ? (
        <ProfileSettingsGroup
          id="household-members"
          title={h.members.title}
          hint={h.members.description}
          hintAria={h.members.description}
        >
          <div className="overflow-x-auto px-0">
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">{h.members.tableCaption}</caption>
              <thead>
                <tr className="border-b border-border/45 text-muted-foreground">
                  <th className="px-4 pb-2.5 pt-3.5 pr-4 font-medium captain-type-meta">
                    {h.members.tableName}
                  </th>
                  <th className="pb-2.5 pr-4 pt-3.5 font-medium captain-type-meta">
                    {h.members.tableEmail}
                  </th>
                  <th className="pb-2.5 pr-4 pt-3.5 font-medium captain-type-meta">
                    {h.members.tableRole}
                  </th>
                  <th className="pb-2.5 pr-4 pt-3.5 font-medium captain-type-meta">
                    {h.members.tableJoined}
                  </th>
                  {overview.canManageMembers ? (
                    <th className="pb-2.5 pr-4 pt-3.5 font-medium captain-type-meta">
                      {h.members.tableActions}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {members.map((member) => {
                  const canChange = canActorChangeMemberRole({
                    actorRole: overview.actorRole,
                    actorUserId,
                    targetUserId: member.userId,
                    targetRole: member.role,
                    targetIsOwner: member.isOwner,
                  });
                  const canRemove = canActorRemoveMember({
                    actorRole: overview.actorRole,
                    actorUserId,
                    targetUserId: member.userId,
                    targetRole: member.role,
                    targetIsOwner: member.isOwner,
                  });

                  return (
                    <tr
                      key={member.userId}
                      className="border-b border-border/40 last:border-0"
                    >
                      <td className="px-4 py-3 pr-4">
                        <div className="flex items-center gap-2 font-medium">
                          {member.isOwner ? (
                            <Crown
                              className="size-3.5 text-[var(--captain-gold-dim)]"
                              aria-hidden
                            />
                          ) : null}
                          {member.displayName}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-muted-foreground">
                        {member.email}
                      </td>
                      <td className="py-3 pr-4">
                        {canChange ? (
                          <select
                            key={`${member.userId}-${member.role}`}
                            aria-label={`${h.members.tableRole}: ${member.displayName || member.email}`}
                            className="captain-input captain-focus-ring h-9 rounded-md border border-input px-2 text-sm"
                            defaultValue={
                              member.role === "owner" ? "admin" : member.role
                            }
                            disabled={roleChangingId === member.userId}
                            onChange={(e) => {
                              const role = e.target.value as InviteRole;
                              const current =
                                member.role === "owner" ? "admin" : member.role;
                              if (role === current) return;
                              setPendingRoleChange({
                                userId: member.userId,
                                name: member.displayName,
                                role,
                              });
                            }}
                          >
                            {assignableRoles.map((role) => (
                              <option key={role} value={role}>
                                {h.roleLabel(role)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge
                            variant="outline"
                            className={roleBadgeClass(member.role)}
                          >
                            {h.roleLabel(member.role)}
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-muted-foreground">
                        {h.formatDate(member.joinedAt)}
                      </td>
                      {overview.canManageMembers ? (
                        <td className="py-3 pr-4">
                          {canRemove ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="captain-touch text-destructive hover:text-destructive"
                              data-testid="household-remove-member"
                              disabled={removingId === member.userId}
                              onClick={() =>
                                setPendingRemove({
                                  userId: member.userId,
                                  name: member.displayName,
                                })
                              }
                            >
                              {h.members.remove}
                            </Button>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </ProfileSettingsGroup>
      ) : null}

      {overview.canManageMembers && selfHosted ? (
        <ProfileSettingsGroup id="invites" title={h.invites.title}>
          <p
            className="text-sm text-muted-foreground"
            data-testid="household-invites-self-hosted"
          >
            {tHousehold("invites.selfHostedHint")}
          </p>
        </ProfileSettingsGroup>
      ) : overview.canManageMembers ? (
        <ProfileSettingsGroup
          id="invites"
          title={h.invites.title}
          hint={
            overview.canInvite
              ? h.invites.canInviteDesc
              : h.invites.cannotInviteDesc
          }
          hintAria={h.invites.title}
        >
          {overview.canInvite ? (
            <>
              {!isUserSetHouseholdName({ householdName: overview.name }) ? (
                <ProfileSettingsRow
                  label={h.invites.namePrompt}
                  description={h.invites.nameHint}
                  htmlFor="invite-household-name"
                  align="start"
                >
                  <Input
                    id="invite-household-name"
                    name="inviteHouseholdName"
                    autoComplete="organization"
                    spellCheck={false}
                    value={householdName}
                    onChange={(e) => setHouseholdName(e.target.value)}
                    maxLength={120}
                    className="captain-input h-10 w-full sm:w-[16rem]"
                  />
                </ProfileSettingsRow>
              ) : null}
              {needsName ? (
                <ProfileSettingsRow
                  label={tHousehold("invites.yourName")}
                  description={tHousehold("invites.yourNameHint")}
                  htmlFor="invite-your-name"
                  align="start"
                >
                  <Input
                    id="invite-your-name"
                    name="displayName"
                    autoComplete="name"
                    value={yourName}
                    onChange={(e) => setYourName(e.target.value)}
                    maxLength={DISPLAY_NAME_MAX_LENGTH}
                    className="captain-input h-10 w-full sm:w-[16rem]"
                  />
                </ProfileSettingsRow>
              ) : null}
              <ProfileSettingsRow
                label={h.invites.emailLabel}
                htmlFor="invite-email"
              >
                <Input
                  id="invite-email"
                  name="inviteEmail"
                  type="email"
                  autoComplete="email"
                  spellCheck={false}
                  placeholder={h.invites.emailPlaceholder}
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="captain-input h-10 w-full sm:w-[16rem]"
                />
              </ProfileSettingsRow>
              <ProfileSettingsRow
                label={h.invites.roleLabel}
                htmlFor="invite-role"
              >
                <select
                  id="invite-role"
                  className="captain-input captain-focus-ring h-10 w-full rounded-md border border-input px-3 text-sm sm:w-36"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as InviteRole)}
                >
                  {INVITE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {h.roleLabel(role)}
                    </option>
                  ))}
                </select>
              </ProfileSettingsRow>
              <div className="flex justify-end px-4 py-3">
                <Button
                  variant="gold"
                  type="button"
                  size="sm"
                  disabled={sendingInvite || !inviteEmail.trim()}
                  className="captain-button-gold captain-touch h-9"
                  onClick={() => void sendInvite()}
                >
                  {sendingInvite ? h.common.sending : h.invites.send}
                </Button>
              </div>
            </>
          ) : !overview.isSovereign ? (
            <ProfileSettingsRow
              label={h.invites.title}
              description={h.overview.invitesUpgrade}
              align="start"
            >
              <Link
                href={`${SETTINGS_BILLING_PATH}?plan=family&source=household_invites`}
                className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
              >
                {h.overview.viewBilling}
              </Link>
            </ProfileSettingsRow>
          ) : (
            <div className="px-4 py-3.5 captain-type-meta text-muted-foreground">
              {h.invites.cannotInviteDesc}
            </div>
          )}

          {createdInviteLink ? (
            <div
              className="mx-4 mb-3 rounded-xl border border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/8 p-3.5 text-sm"
              role="status"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium text-foreground">
                    {createdInviteLink.emailSent
                      ? tHousehold("invites.linkReadyTitle", {
                          email: createdInviteLink.email,
                        })
                      : tHousehold("invites.linkOnlyTitle", {
                          email: createdInviteLink.email,
                        })}
                  </p>
                  <p className="captain-type-meta text-muted-foreground">
                    {tHousehold("invites.linkOnceHint")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="captain-touch shrink-0"
                  aria-label={h.common.cancel}
                  onClick={() => setCreatedInviteLink(null)}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
              <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="block min-w-0 flex-1 truncate rounded-md border border-border/60 bg-background/80 px-2.5 py-1.5 font-mono text-xs text-foreground">
                  {createdInviteLink.url}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="captain-touch h-9 shrink-0"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(createdInviteLink.url)
                      .then(() => {
                        setInviteLinkCopied(true);
                        toast.success(tHousehold("toasts.inviteLinkCopied"));
                      })
                      .catch(() => {
                        toast.error(h.errors.sendInvite);
                      });
                  }}
                >
                  {inviteLinkCopied ? (
                    <>
                      <Check className="size-3.5" aria-hidden />
                      {tHousehold("invites.linkCopied")}
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" aria-hidden />
                      {tHousehold("invites.copyLink")}
                    </>
                  )}
                </Button>
              </div>
            </div>
          ) : null}

          {invites.length > 0 ? (
            invites.map((invite) => (
              <div
                key={invite.id}
                className="profile-settings-row flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{invite.email}</p>
                  <p className="captain-type-meta text-muted-foreground">
                    {h.roleLabel(invite.role)} · {h.invites.expires}{" "}
                    {h.formatDate(invite.expiresAt)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="captain-touch shrink-0 text-destructive hover:text-destructive"
                  disabled={revokingId === invite.id}
                  onClick={() => void revokeInvite(invite.id)}
                >
                  {revokingId === invite.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  <span className="sr-only">{h.invites.revokeAria}</span>
                </Button>
              </div>
            ))
          ) : overview.canInvite ? (
            <div className="px-4 py-3.5 captain-type-meta text-muted-foreground">
              {h.invites.empty}
            </div>
          ) : null}
        </ProfileSettingsGroup>
      ) : null}

      {showCollaborationPanels ? (
        <ProfileSettingsGroup
          id="household-permissions"
          title={h.members.permissionsTitle}
        >
          {(["owner", "admin", "member", "viewer"] as const).map((role) => (
            <div key={role} className="profile-settings-row space-y-0.5">
              <p className="text-[0.9375rem] font-medium leading-snug text-foreground sm:text-sm">
                {h.roleLabel(role)}
              </p>
              <p className="captain-type-meta max-w-prose text-muted-foreground text-pretty">
                {h.roleDescription(role)}
              </p>
            </div>
          ))}
        </ProfileSettingsGroup>
      ) : null}

      {/*
        What you track: after the people, before the danger zone. Household
        focus hides Sachwerte, so its switch would change nothing on screen.
      */}
      {selfHosted || shouldHideInvestmentNav(focus) ? null : (
        <ProfileSettingsGroup
          id="household-illiquid"
          title={h.illiquid.title}
          hint={h.illiquid.hint}
          hintAria={h.illiquid.hint}
        >
          <HouseholdIlliquidSettingsBody
            entitled={illiquidEntitled}
            enabled={illiquidEnabled}
            saving={savingIlliquid}
            readOnly={overview.actorRole === "viewer"}
            copy={h.illiquid}
            onToggle={(enabled) => {
              void withBusy(setSavingIlliquid, async () => {
                try {
                  await captainFetchJson("/api/settings/illiquid", {
                    method: "PATCH",
                    body: JSON.stringify({ illiquidEnabled: enabled }),
                  });
                  setIlliquidEnabled(enabled);
                  invalidateCaptainBarStats(queryClient);
                  toast.success(h.toasts.illiquidUpdated);
                } catch (err) {
                  toastCaptainError(h.errors.updateIlliquid, err);
                }
              });
            }}
          />
        </ProfileSettingsGroup>
      )}

      <BudgetDefaultCategoriesEditor />

      <ProfileDangerZone
        overview={overview}
        members={members}
        onReload={reload}
      />

      <SettingsCrossNav
        ariaLabel={h.nav.ariaLabel}
        links={[
          { href: "/settings/profile", label: h.links.profile },
          { href: SETTINGS_BILLING_PATH, label: h.links.billing },
        ]}
      />

      <CaptainConfirmDialog
        open={pendingRoleChange != null}
        onOpenChange={(open) => {
          if (!open) setPendingRoleChange(null);
        }}
        title={h.confirm.changeRoleTitle}
        description={
          pendingRoleChange
            ? h.confirm.changeRoleDesc(
                pendingRoleChange.name,
                h.roleLabel(pendingRoleChange.role),
              )
            : undefined
        }
        confirmLabel={h.confirm.updateRole}
        loading={roleChangingId != null}
        onConfirm={() => void applyRoleChange()}
      />

      <CaptainConfirmDialog
        open={pendingRemove != null}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
        title={h.confirm.removeTitle}
        description={
          pendingRemove ? h.confirm.removeDesc(pendingRemove.name) : undefined
        }
        confirmLabel={h.confirm.removeMember}
        variant="destructive"
        loading={removingId != null}
        confirmTestId="household-remove-member-confirm"
        onConfirm={() => void applyRemoveMember()}
      />
    </CaptainMotionStagger>
  );
}
