"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useFormatLocale } from "@/hooks/use-format-locale";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { householdPlanLabelKey } from "@/lib/household/household-billing-copy-shared";
import type { HouseholdRole } from "@/lib/household/roles-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export type HouseholdTabId =
  | "overview"
  | "members"
  | "invites"
  | "usage"
  | "danger";

export function useHouseholdCopy() {
  const t = useTranslations("household");
  const formatLocale = useFormatLocale();

  const roleLabel = useCallback(
    (role: HouseholdRole) => t(`roles.${role}` as `roles.${HouseholdRole}`),
    [t],
  );

  const roleDescription = useCallback(
    (role: HouseholdRole) => {
      const keys: Record<HouseholdRole, string> = {
        owner: "roles.ownerDesc",
        admin: "roles.adminDesc",
        member: "roles.memberDesc",
        viewer: "roles.viewerDesc",
      };
      return t(keys[role]);
    },
    [t],
  );

  const tabLabel = useCallback(
    (tab: HouseholdTabId) => {
      const keys: Record<HouseholdTabId, string> = {
        overview: "nav.overview",
        members: "nav.members",
        invites: "nav.invites",
        usage: "nav.usage",
        danger: "nav.danger",
      };
      return t(keys[tab]);
    },
    [t],
  );

  const formatDate = useCallback(
    (iso: string) => {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return "—";
      return date.toLocaleDateString(formatLocale, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    },
    [formatLocale],
  );

  const pendingInvites = useCallback(
    (count: number) =>
      count === 1
        ? formatMessage(t.raw("overview.pendingInviteOne"), { count })
        : formatMessage(t.raw("overview.pendingInviteMany"), { count }),
    [t],
  );

  const planLabel = useCallback(
    (planId: PlanId) => {
      const key = householdPlanLabelKey(planId);
      return key ? t(`billing.plans.${key}`) : planId;
    },
    [t],
  );

  return useMemo(
    () => ({
      roleLabel,
      roleDescription,
      tabLabel,
      formatDate,
      pendingInvites,
      planLabel,
      chrome: {
        whisper: (role: string, householdName: string) =>
          formatMessage(t.raw("chrome.whisper"), { role, householdName }),
        welcomeTitle: (householdName: string) =>
          formatMessage(t.raw("chrome.welcomeTitle"), { householdName }),
        welcomeBody: (role: string) =>
          formatMessage(t.raw("chrome.welcomeBody"), { role }),
        welcomeReadOnly: t("chrome.welcomeReadOnly"),
        welcomeContinue: t("chrome.welcomeContinue"),
        welcomeManage: t("chrome.welcomeManage"),
      },
      nav: {
        ariaLabel: t("nav.ariaLabel"),
      },
      filter: {
        me: t("filter.me"),
        all: t("filter.all"),
        aria: t("filter.aria"),
      },
      illiquid: {
        title: t("illiquid.title"),
        hint: t("illiquid.hint"),
        label: t("illiquid.label"),
        description: t("illiquid.description"),
        toggleAria: t("illiquid.toggleAria"),
        listLabel: t("illiquid.listLabel"),
        open: t("illiquid.open"),
      },
      loading: t("loading"),
      notFound: t("notFound"),
      errors: {
        loadSettings: t("errors.loadSettings"),
        load: t("errors.load"),
        updateName: t("errors.updateName"),
        sendInvite: t("errors.sendInvite"),
        revokeInvite: t("errors.revokeInvite"),
        updateRole: t("errors.updateRole"),
        removeMember: t("errors.removeMember"),
        leave: t("errors.leave"),
        transfer: t("errors.transfer"),
        delete: t("errors.delete"),
        endSharing: t("errors.endSharing"),
        updateIlliquid: t("errors.updateIlliquid"),
      },
      toasts: {
        nameUpdated: t("toasts.nameUpdated"),
        inviteSent: t("toasts.inviteSent"),
        inviteRevoked: t("toasts.inviteRevoked"),
        roleUpdated: t("toasts.roleUpdated"),
        memberRemoved: t("toasts.memberRemoved"),
        left: t("toasts.left"),
        ownershipTransferred: t("toasts.ownershipTransferred"),
        deleted: t("toasts.deleted"),
        sharingEnded: t("toasts.sharingEnded"),
        illiquidUpdated: t("toasts.illiquidUpdated"),
      },
      common: {
        unlimited: t("common.unlimited"),
        saving: t("common.saving"),
        sending: t("common.sending"),
        deleting: t("common.deleting"),
        cancel: t("common.cancel"),
        discard: t("common.discard"),
        unsaved: t("common.unsaved"),
      },
      links: {
        profile: t("links.profile"),
        billing: t("links.billing"),
        household: t("links.household"),
      },
      overview: {
        title: t("overview.title"),
        sovereignDesc: t("overview.sovereignDesc"),
        planDesc: (plan: string) =>
          formatMessage(t.raw("overview.planDesc"), { plan }),
        soloCollabHint: t("overview.soloCollabHint"),
        nameLabel: t("overview.nameLabel"),
        saveName: t("overview.saveName"),
        owner: t("overview.owner"),
        members: t("overview.members"),
        yourRole: t("overview.yourRole"),
        created: t("overview.created"),
        invitesEnabled: t("overview.invitesEnabled"),
        invitesUpgrade: t("overview.invitesUpgrade"),
        viewBilling: t("overview.viewBilling"),
        sovereignSupport: t("overview.sovereignSupport"),
        supportLink: t("overview.supportLink"),
      },
      members: {
        title: t("members.title"),
        description: t("members.description"),
        tableName: t("members.tableName"),
        tableEmail: t("members.tableEmail"),
        tableRole: t("members.tableRole"),
        tableJoined: t("members.tableJoined"),
        tableActions: t("members.tableActions"),
        remove: t("members.remove"),
        permissionsTitle: t("members.permissionsTitle"),
        tableCaption: t("members.tableCaption"),
      },
      invites: {
        title: t("invites.title"),
        canInviteDesc: t("invites.canInviteDesc"),
        cannotInviteDesc: t("invites.cannotInviteDesc"),
        emailLabel: t("invites.emailLabel"),
        emailPlaceholder: t("invites.emailPlaceholder"),
        roleLabel: t("invites.roleLabel"),
        send: t("invites.send"),
        expires: t("invites.expires"),
        revokeAria: t("invites.revokeAria"),
        empty: t("invites.empty"),
        namePrompt: t("invites.namePrompt"),
        nameHint: t("invites.nameHint"),
      },
      usage: {
        sovereign: t("usage.sovereign"),
      },
      danger: {
        title: t("danger.title"),
        description: t("danger.description"),
        leaveTitle: t("danger.leaveTitle"),
        leaveDesc: t("danger.leaveDesc"),
        leave: t("danger.leave"),
        endSharingTitle: t("danger.endSharingTitle"),
        endSharingDesc: t("danger.endSharingDesc"),
        endSharing: t("danger.endSharing"),
        transferTitle: t("danger.transferTitle"),
        transferDesc: t("danger.transferDesc"),
        newOwnerLabel: t("danger.newOwnerLabel"),
        selectMember: t("danger.selectMember"),
        transfer: t("danger.transfer"),
        deleteTitle: t("danger.deleteTitle"),
        deleteDesc: t("danger.deleteDesc"),
        delete: t("danger.delete"),
        dataResetTitle: t("danger.dataResetTitle"),
        dataResetDesc: t("danger.dataResetDesc"),
        dataResetLink: t("danger.dataResetLink"),
      },
      export: {
        download: t("export.download"),
        downloading: t("export.downloading"),
        success: t("export.success"),
        failed: t("export.failed"),
      },
      confirm: {
        changeRoleTitle: t("confirm.changeRoleTitle"),
        changeRoleDesc: (name: string, role: string) =>
          formatMessage(t.raw("confirm.changeRoleDesc"), { name, role }),
        updateRole: t("confirm.updateRole"),
        removeTitle: t("confirm.removeTitle"),
        removeDesc: (name: string) =>
          formatMessage(t.raw("confirm.removeDesc"), { name }),
        removeMember: t("confirm.removeMember"),
        leaveTitle: t("confirm.leaveTitle"),
        leaveDesc: t("confirm.leaveDesc"),
        leaveHousehold: t("confirm.leaveHousehold"),
        endSharingTitle: t("confirm.endSharingTitle"),
        endSharingDesc: t("confirm.endSharingDesc"),
        endSharingAction: t("confirm.endSharingAction"),
        transferTitle: t("confirm.transferTitle"),
        transferDesc: t("confirm.transferDesc"),
        deleteTitle: t("confirm.deleteTitle"),
        deleteDesc: (name: string) =>
          formatMessage(t.raw("confirm.deleteDesc"), { name }),
        deleteExportHint: t("confirm.deleteExportHint"),
        confirmNameAria: t("confirm.confirmNameAria"),
      },
    }),
    [
      formatDate,
      pendingInvites,
      planLabel,
      roleDescription,
      roleLabel,
      tabLabel,
      t,
    ],
  );
}

export type HouseholdCopy = ReturnType<typeof useHouseholdCopy>;
