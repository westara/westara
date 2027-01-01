"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatMessage } from "@/lib/i18n/message-format";

type ProfileTranslator = ReturnType<typeof useTranslations<"profile">>;

/**
 * Turbopack/HMR can serve a stale messages module. Un-guarded `t()` then
 * throws MISSING_MESSAGE and takes down Overview (notes prompt) with it.
 */
function safeProfileT(
  t: ProfileTranslator,
  key: Parameters<ProfileTranslator>[0],
  fallback: string,
): string {
  if (typeof t.has === "function" && !t.has(key)) return fallback;
  try {
    const value = t(key);
    return typeof value === "string" && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

function safeProfileRaw(
  t: ProfileTranslator,
  key: Parameters<ProfileTranslator>[0],
  fallback: string,
): string {
  if (typeof t.has === "function" && !t.has(key)) return fallback;
  try {
    const value = t.raw(key);
    return typeof value === "string" && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

function passwordStrengthLabel(
  score: number,
  t: ReturnType<typeof useTranslations<"profile">>,
): string {
  if (score >= 80) return t("password.strength.strong");
  if (score >= 55) return t("password.strength.good");
  if (score >= 30) return t("password.strength.fair");
  return t("password.strength.weak");
}

export function computePasswordStrength(
  password: string,
  t: ReturnType<typeof useTranslations<"profile">>,
): { score: number; label: string } {
  if (!password) return { score: 0, label: "" };

  let score = 0;
  if (password.length >= 8) score += 25;
  if (password.length >= 12) score += 10;
  if (/[a-z]/.test(password)) score += 20;
  if (/[A-Z]/.test(password)) score += 20;
  if (/\d/.test(password)) score += 15;
  if (/[^a-zA-Z0-9]/.test(password)) score += 10;

  const clamped = Math.min(100, score);
  return { score: clamped, label: passwordStrengthLabel(clamped, t) };
}

export function useProfileCopy() {
  const t = useTranslations("profile");
  const formatLocale = useFormatLocale();

  const formatMemberSince = useCallback(
    (iso: string) => {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return "—";
      return date.toLocaleDateString(formatLocale, {
        day: "2-digit",
        month: "long",
        year: "numeric",
      });
    },
    [formatLocale],
  );

  return useMemo(
    () => ({
      formatMemberSince,
      passwordStrength: (password: string) =>
        computePasswordStrength(password, t),
      appearance: {
        title: t("appearance.title"),
        description: t("appearance.description"),
        theme: t("appearance.theme"),
        language: t("appearance.language"),
        languageHint: t("appearance.languageHint"),
        languageHintAria: t("appearance.languageHintAria"),
        palette: t("appearance.palette"),
        paletteHint: t("appearance.paletteHint"),
        paletteHintAria: t("appearance.paletteHintAria"),
        paletteDefault: t("appearance.paletteDefault"),
        /** Each palette's name in the reader's language (2026-12-21). */
        paletteName: (id: string) => t(`appearance.paletteNames.${id}`),
      },
      preferences: {
        title: t("preferences.title"),
        hint: t("preferences.hint"),
        hintAria: t("preferences.hintAria"),
      },
      common: {
        unsaved: t("common.unsaved"),
        discard: t("common.discard"),
        cancel: t("common.cancel"),
        saving: t("common.saving"),
        updating: t("common.updating"),
      },
      avatar: {
        title: t("avatar.title"),
        hint: t("avatar.hint"),
        hintAria: t("avatar.hintAria"),
        emptyLabel: t("avatar.emptyLabel"),
        hasPhotoLabel: t("avatar.hasPhotoLabel"),
        description: t("avatar.description"),
        upload: t("avatar.upload"),
        change: t("avatar.change"),
        remove: t("avatar.remove"),
        uploading: t("avatar.uploading"),
        uploadAria: t("avatar.uploadAria"),
        changeAria: t("avatar.changeAria"),
        crop: {
          title: t("avatar.crop.title"),
          subtitle: t("avatar.crop.subtitle"),
          zoomLabel: t("avatar.crop.zoomLabel"),
          zoomAria: t("avatar.crop.zoomAria"),
          dragHint: t("avatar.crop.dragHint"),
          apply: t("avatar.crop.apply"),
          applying: t("avatar.crop.applying"),
        },
        errors: {
          invalidType: t("avatar.errors.invalidType"),
          tooLarge: t("avatar.errors.tooLarge"),
          empty: t("avatar.errors.empty"),
          failed: t("avatar.errors.failed"),
        },
        toasts: {
          updated: t("avatar.toasts.updated"),
          updateFailed: t("avatar.toasts.updateFailed"),
          removed: t("avatar.toasts.removed"),
          removeFailed: t("avatar.toasts.removeFailed"),
        },
      },
      identity: {
        title: t("identity.title"),
        description: t("identity.description"),
        descriptionAria: t("identity.descriptionAria"),
        displayName: t("identity.displayName"),
        displayNamePlaceholder: t("identity.displayNamePlaceholder"),
        baseCurrency: t("identity.baseCurrency"),
        baseCurrencyHint: t("identity.baseCurrencyHint"),
        baseCurrencyHintAria: t("identity.baseCurrencyHintAria"),
        timezone: t("identity.timezone"),
        emailVerified: t("identity.emailVerified"),
        emailUnverified: t("identity.emailUnverified"),
        currencyConfirmTitle: (currency: string) =>
          formatMessage(t.raw("identity.currencyConfirmTitle"), { currency }),
        currencyConfirmDesc: (previousCurrency: string) =>
          formatMessage(t.raw("identity.currencyConfirmDesc"), {
            previousCurrency,
          }),
        changeAnyway: t("identity.changeAnyway"),
        save: t("identity.save"),
      },
      email: {
        title: t("email.title"),
        description: t("email.description"),
        descriptionAria: t("email.descriptionAria"),
        current: t("email.current"),
        expand: t("email.expand"),
        changeOnSecurity: t("email.changeOnSecurity"),
        collapse: t("email.collapse"),
        new: t("email.new"),
        newPlaceholder: t("email.newPlaceholder"),
        currentPassword: t("email.currentPassword"),
        update: t("email.update"),
        needPassword: t("email.needPassword"),
        linkDescription: t("email.linkDescription"),
        sendLink: t("email.sendLink"),
        pending: t.raw("email.pending") as string,
        resend: t("email.resend"),
        cancelChange: t("email.cancelChange"),
      },
      password: {
        changeTitle: t("password.changeTitle"),
        setTitle: t("password.setTitle"),
        changeDescription: t("password.changeDescription"),
        changeDescriptionAria: t("password.changeDescriptionAria"),
        setDescription: t("password.setDescription"),
        setDescriptionAria: t("password.setDescriptionAria"),
        expand: t("password.expand"),
        collapse: t("password.collapse"),
        current: t("password.current"),
        currentPlaceholder: t("password.currentPlaceholder"),
        new: t("password.new"),
        newPlaceholder: t("password.newPlaceholder"),
        confirm: t("password.confirm"),
        confirmPlaceholder: t("password.confirmPlaceholder"),
        show: t("password.show"),
        hide: t("password.hide"),
        strengthLabel: t("password.strengthLabel"),
        strengthAria: (label: string) =>
          formatMessage(t.raw("password.strengthAria"), { label }),
        minLength: t("password.minLength"),
        mismatch: t("password.mismatch"),
        change: t("password.change"),
        set: t("password.set"),
        magicLinkDescription: t("password.magicLinkDescription"),
        stepUpHint: t("password.stepUpHint"),
        stepUpLink: t("password.stepUpLink"),
        optional: t("password.optional"),
        optionalNoPasskey: t("password.optionalNoPasskey"),
      },
      connectedAccounts: {
        title: t("connectedAccounts.title"),
        description: t("connectedAccounts.description"),
        descriptionAria: t("connectedAccounts.descriptionAria"),
        google: t("connectedAccounts.google"),
        apple: t("connectedAccounts.apple"),
        googleHint: safeProfileT(
          t,
          "connectedAccounts.googleHint",
          "Only if this email is a Google account",
        ),
        connected: t("connectedAccounts.connected"),
        notConnected: t("connectedAccounts.notConnected"),
        connect: t("connectedAccounts.connect"),
        disconnect: t("connectedAccounts.disconnect"),
        connecting: t("connectedAccounts.connecting"),
        lastFactor: t("connectedAccounts.lastFactor"),
        toasts: {
          linked: t("connectedAccounts.toasts.linked"),
          unlinked: t("connectedAccounts.toasts.unlinked"),
          unlinkFailed: t("connectedAccounts.toasts.unlinkFailed"),
          linkFailed: t("connectedAccounts.toasts.linkFailed"),
        },
        confirmUnlinkTitle: (provider: string) =>
          formatMessage(t.raw("connectedAccounts.confirmUnlinkTitle"), {
            provider,
          }),
        confirmUnlinkDesc: t("connectedAccounts.confirmUnlinkDesc"),
        confirmUnlink: t("connectedAccounts.confirmUnlink"),
      },
      security: {
        title: t("security.title"),
        description: t("security.description"),
        descriptionAria: t("security.descriptionAria"),
        passwordSet: t("security.passwordSet"),
        passwordMissing: t("security.passwordMissing"),
        alertEmailsTitle: t("security.alertEmailsTitle"),
        alertEmailsDesc: (email: string) =>
          formatMessage(t.raw("security.alertEmailsDesc"), { email }),
        alertEmailsDescAria: t("security.alertEmailsDescAria"),
        alertEmailsToggle: t("security.alertEmailsToggle"),
        notesEmailsTitle: t("security.notesEmailsTitle"),
        notesEmailsDesc: t("security.notesEmailsDesc"),
        notesEmailsPending: t("security.notesEmailsPending"),
        notesEmailsDescAria: t("security.notesEmailsDescAria"),
        notesEmailsToggle: t("security.notesEmailsToggle"),
        signOut: t("security.signOut"),
        footnote: t("security.footnote"),
        footnoteAria: t("security.footnoteAria"),
      },
      twoFactor: {
        title: t("twoFactor.title"),
        hint: t("twoFactor.hint"),
        hintAria: t("twoFactor.hintAria"),
        description: t("twoFactor.description"),
        authenticator: t("twoFactor.authenticator"),
        enable: t("twoFactor.enable"),
        enableDesc: t("twoFactor.enableDesc"),
        enabled: t("twoFactor.enabled"),
        disable: t("twoFactor.disable"),
        recoveryCodes: t("twoFactor.recoveryCodes"),
        recoveryCodesLeft: (count: number) =>
          formatMessage(t.raw("twoFactor.recoveryCodesLeft"), { count }),
        regenerate: t("twoFactor.regenerate"),
        newCodes: t("twoFactor.newCodes"),
        off: t("twoFactor.off"),
        unavailable: t("twoFactor.unavailable"),
        sheetTitle: t("twoFactor.sheetTitle"),
        sheetScan: t("twoFactor.sheetScan"),
        sheetManual: t("twoFactor.sheetManual"),
        sheetCode: t("twoFactor.sheetCode"),
        sheetConfirm: t("twoFactor.sheetConfirm"),
        sheetConfirming: t("twoFactor.sheetConfirming"),
        recoveryTitle: t("twoFactor.recoveryTitle"),
        recoveryHint: t("twoFactor.recoveryHint"),
        recoverySaved: t("twoFactor.recoverySaved"),
        recoveryDownload: t("twoFactor.recoveryDownload"),
        disableTitle: t("twoFactor.disableTitle"),
        disableDesc: t("twoFactor.disableDesc"),
        disableCode: t("twoFactor.disableCode"),
        useRecovery: t("twoFactor.useRecovery"),
        useTotp: t("twoFactor.useTotp"),
        sessionRefreshHint: t("twoFactor.sessionRefreshHint"),
        totpStepUp: t("twoFactor.totpStepUp"),
        toasts: {
          enabled: t("twoFactor.toasts.enabled"),
          disabled: t("twoFactor.toasts.disabled"),
          setupFailed: t("twoFactor.toasts.setupFailed"),
          confirmFailed: t("twoFactor.toasts.confirmFailed"),
          disableFailed: t("twoFactor.toasts.disableFailed"),
          regenerated: t("twoFactor.toasts.regenerated"),
          regenerateFailed: t("twoFactor.toasts.regenerateFailed"),
        },
      },
      passkeys: {
        title: t("passkeys.title"),
        hint: t("passkeys.hint"),
        hintAria: t("passkeys.hintAria"),
        neverUsed: t("passkeys.neverUsed"),
        add: t("passkeys.add"),
        count: (count: number) => t("passkeys.count", { count }),
        none: t("passkeys.none"),
        manage: t("passkeys.manage"),
        close: t("passkeys.close"),
        unsupported: t("passkeys.unsupported"),
        cancelled: t("passkeys.cancelled"),
        paused: t("passkeys.paused"),
        edit: t("passkeys.edit"),
        addTitle: t("passkeys.addTitle"),
        addDesc: t("passkeys.addDesc"),
        name: t("passkeys.name"),
        nameOptional: t("passkeys.nameOptional"),
        namePlaceholder: t("passkeys.namePlaceholder"),
        save: t("passkeys.save"),
        editTitle: t("passkeys.editTitle"),
        delete: t("passkeys.delete"),
        deleteTitle: t("passkeys.deleteTitle"),
        deleteDesc: t("passkeys.deleteDesc"),
        deleteConfirm: t("passkeys.deleteConfirm"),
        reauthTitle: t("passkeys.reauthTitle"),
        reauthDesc: t("passkeys.reauthDesc"),
        reauthConfirm: t("passkeys.reauthConfirm"),
        confirmTitle: t("passkeys.confirmTitle"),
        confirmDesc: t("passkeys.confirmDesc"),
        confirmAction: t("passkeys.confirmAction"),
        confirmRefused: t("passkeys.confirmRefused"),
        confirmRateLimited: t("passkeys.confirmRateLimited"),
        confirmNoAnswer: t("passkeys.confirmNoAnswer"),
        confirmUnavailable: t("passkeys.confirmUnavailable"),
        addedAt: t.raw("passkeys.addedAt"),
        lastUsed: t.raw("passkeys.lastUsed"),
        toasts: {
          added: t("passkeys.toasts.added"),
          saved: t("passkeys.toasts.saved"),
          deleted: t("passkeys.toasts.deleted"),
          addFailed: t("passkeys.toasts.addFailed"),
          saveFailed: t("passkeys.toasts.saveFailed"),
          deleteFailed: t("passkeys.toasts.deleteFailed"),
          exists: t("passkeys.toasts.exists"),
          wrongCode: t("passkeys.toasts.wrongCode"),
          rateLimited: t("passkeys.toasts.rateLimited"),
          limit: t("passkeys.toasts.limit"),
        },
      },
      sessions: {
        title: t("sessions.title"),
        hint: t("sessions.hint"),
        hintAria: t("sessions.hintAria"),
        placeLabel: t("sessions.placeLabel"),
        unknownPlace: t("sessions.unknownPlace"),
        thisDevice: t("sessions.thisDevice"),
        signedIn: t.raw("sessions.signedIn"),
        lastActive: t.raw("sessions.lastActive"),
        revoke: t("sessions.revoke"),
        revokeTitle: t("sessions.revokeTitle"),
        revokeDesc: t("sessions.revokeDesc"),
        revokeConfirm: t("sessions.revokeConfirm"),
        revokeCancel: t("sessions.revokeCancel"),
        empty: t("sessions.empty"),
        loading: t("sessions.loading"),
        loadFailed: t("sessions.loadFailed"),
        revoked: t("sessions.revoked"),
        revokeFailed: t("sessions.revokeFailed"),
        othersRevoked: t("sessions.othersRevoked"),
        revokeOthers: t("sessions.revokeOthers"),
        revokeOthersTitle: t("sessions.revokeOthersTitle"),
        revokeOthersDesc: t("sessions.revokeOthersDesc"),
        revokeOthersConfirm: t("sessions.revokeOthersConfirm"),
        revokeOthersFailed: t("sessions.revokeOthersFailed"),
        rateLimited: t("sessions.rateLimited"),
      },
      yourData: {
        title: t("yourData.title"),
        hint: t("yourData.hint"),
        hintAria: t("yourData.hintAria"),
        downloadLabel: t("yourData.downloadLabel"),
        downloadMeta: t("yourData.downloadMeta"),
        download: t("yourData.download"),
        downloading: t("yourData.downloading"),
        success: t("yourData.success"),
        failed: t("yourData.failed"),
      },
      danger: {
        title: t("danger.title"),
        hint: t("danger.hint"),
        hintAria: t("danger.hintAria"),
        clearBudgetTitle: t("danger.clearBudgetTitle"),
        clearBudgetDesc: t("danger.clearBudgetDesc"),
        clearBudget: t("danger.clearBudget"),
        clearPortfolioTitle: t("danger.clearPortfolioTitle"),
        clearPortfolioDesc: t("danger.clearPortfolioDesc"),
        clearPortfolio: t("danger.clearPortfolio"),
        deleteAccountTitle: t("danger.deleteAccountTitle"),
        deleteAccountDesc: t("danger.deleteAccountDesc"),
        deleteAccount: t("danger.deleteAccount"),
        invitedClearHint: t("danger.invitedClearHint"),
        working: t("danger.working"),
        confirm: {
          budgetTitle: t("danger.confirm.budgetTitle"),
          budgetDesc: t("danger.confirm.budgetDesc"),
          portfolioTitle: t("danger.confirm.portfolioTitle"),
          portfolioDesc: t("danger.confirm.portfolioDesc"),
          accountTitle: t("danger.confirm.accountTitle"),
          accountDesc: t("danger.confirm.accountDesc"),
          exportHint: t("danger.confirm.exportHint"),
          emailLabel: t("danger.confirm.emailLabel"),
          emailAria: t("danger.confirm.emailAria"),
          passwordLabel: t("danger.confirm.passwordLabel"),
          passwordAria: t("danger.confirm.passwordAria"),
          phraseLabel: (phrase: string) =>
            formatMessage(t.raw("danger.confirm.phraseLabel"), { phrase }),
          phraseAria: (phrase: string) =>
            formatMessage(t.raw("danger.confirm.phraseAria"), { phrase }),
        },
        errors: {
          clearBudget: t("danger.errors.clearBudget"),
          clearPortfolio: t("danger.errors.clearPortfolio"),
          deleteAccount: t("danger.errors.deleteAccount"),
        },
        toasts: {
          budgetCleared: t("danger.toasts.budgetCleared"),
          portfolioCleared: t("danger.toasts.portfolioCleared"),
          accountDeleted: t("danger.toasts.accountDeleted"),
        },
      },
      timezone: {
        hint: t("timezone.hint"),
        hintAria: t("timezone.hintAria"),
        savedValue: t("timezone.savedValue"),
      },
      tips: {
        focus: {
          title: t("tips.focus.title"),
          description: t("tips.focus.description"),
          descriptionAria: t("tips.focus.descriptionAria"),
          recommended: t("tips.focus.recommended"),
          saved: t("tips.focus.saved"),
          saveFailed: t("tips.focus.saveFailed"),
          options: {
            unified: t("tips.focus.options.unified"),
            household: t("tips.focus.options.household"),
            portfolio: t("tips.focus.options.portfolio"),
          },
          optionDescriptions: {
            unified: t("tips.focus.optionDescriptions.unified"),
            household: t("tips.focus.optionDescriptions.household"),
            portfolio: t("tips.focus.optionDescriptions.portfolio"),
          },
        },
        /** Startseite: which Übersicht dashboard `/bridge` opens here. */
        home: {
          title: t("tips.home.title"),
          description: t("tips.home.description"),
          descriptionAria: t("tips.home.descriptionAria"),
          saved: t("tips.home.saved"),
          options: {
            last: t("tips.home.options.last"),
            wealth: t("tips.home.options.wealth"),
            household: t("tips.home.options.household"),
          },
          optionDescriptions: {
            last: t("tips.home.optionDescriptions.last"),
            wealth: t("tips.home.optionDescriptions.wealth"),
            household: t("tips.home.optionDescriptions.household"),
          },
        },
      },
      defaultCategories: {
        title: safeProfileT(t, "defaultCategories.title", "Custom categories"),
        description: safeProfileT(
          t,
          "defaultCategories.description",
          "Household labels for budget, actuals, rules, and bank import AI mapping — synced for all members",
        ),
        descriptionAria: safeProfileT(
          t,
          "defaultCategories.descriptionAria",
          "About custom categories",
        ),
        help: safeProfileT(
          t,
          "defaultCategories.help",
          "How custom categories work",
        ),
        builtInList: safeProfileT(
          t,
          "defaultCategories.builtInList",
          "Built-in categories are always available alongside your custom labels",
        ),
        addLabel: safeProfileT(
          t,
          "defaultCategories.addLabel",
          "Category name",
        ),
        flowLabel: safeProfileT(t, "defaultCategories.flowLabel", "Flow"),
        kindLabel: safeProfileT(
          t,
          "defaultCategories.kindLabel",
          "Default type",
        ),
        recurrenceLabel: safeProfileT(
          t,
          "defaultCategories.recurrenceLabel",
          "Default schedule",
        ),
        placeholder: safeProfileT(
          t,
          "defaultCategories.placeholder",
          "e.g. Coffee shops, Subscriptions",
        ),
        add: safeProfileT(t, "defaultCategories.add", "Add"),
        expandAdd: safeProfileT(t, "defaultCategories.expandAdd", "Add"),
        collapseAdd: safeProfileT(t, "defaultCategories.collapseAdd", "Hide"),
        edit: safeProfileT(t, "defaultCategories.edit", "Change"),
        editAria: (name: string) =>
          formatMessage(
            safeProfileRaw(t, "defaultCategories.editAria", "Change {name}"),
            { name },
          ),
        save: safeProfileT(t, "defaultCategories.save", "Save"),
        updated: safeProfileT(
          t,
          "defaultCategories.updated",
          "Category changed",
        ),
        removeAria: (name: string) =>
          formatMessage(
            safeProfileRaw(t, "defaultCategories.removeAria", "Remove {name}"),
            { name },
          ),
        empty: safeProfileT(
          t,
          "defaultCategories.empty",
          "No custom categories yet",
        ),
        loading: safeProfileT(
          t,
          "defaultCategories.loading",
          "Loading household categories…",
        ),
        alreadyBuiltIn: safeProfileT(
          t,
          "defaultCategories.alreadyBuiltIn",
          "Already a built-in category",
        ),
        alreadyAdded: safeProfileT(
          t,
          "defaultCategories.alreadyAdded",
          "Category already added",
        ),
        added: safeProfileT(t, "defaultCategories.added", "Category added"),
        removed: safeProfileT(
          t,
          "defaultCategories.removed",
          "Category removed",
        ),
        saveFailed: safeProfileT(
          t,
          "defaultCategories.saveFailed",
          "Could not save categories",
        ),
        limitReached: safeProfileT(
          t,
          "defaultCategories.limitReached",
          "Maximum of 40 custom categories reached",
        ),
        removeTitle: (name: string) =>
          formatMessage(
            safeProfileRaw(
              t,
              "defaultCategories.removeTitle",
              "Remove {name}?",
            ),
            { name },
          ),
        removeDescription: safeProfileT(
          t,
          "defaultCategories.removeDescription",
          "This also deletes matching plan lines, actuals, and rules from your budget. This cannot be undone.",
        ),
        removeConfirm: safeProfileT(
          t,
          "defaultCategories.removeConfirm",
          "Remove category",
        ),
      },
      notesPrompt: {
        aria: safeProfileT(
          t,
          "notesPrompt.aria",
          "Optional notes from Westara",
        ),
        title: safeProfileT(
          t,
          "notesPrompt.title",
          "Shall we send occasional notes?",
        ),
        body: safeProfileT(
          t,
          "notesPrompt.body",
          "Family wealth, the product, and education — unsubscribe anytime",
        ),
        yes: safeProfileT(t, "notesPrompt.yes", "Yes, send notes"),
        notNow: safeProfileT(t, "notesPrompt.notNow", "Not now"),
      },
      toasts: {
        profileUpdated: t("toasts.profileUpdated"),
        baseCurrencyUpdated: (currency: string) =>
          formatMessage(t.raw("toasts.baseCurrencyUpdated"), { currency }),
        saveProfileFailed: t("toasts.saveProfileFailed"),
        emailUpdated: t("toasts.emailUpdated"),
        emailUpdatedDesc: t("toasts.emailUpdatedDesc"),
        emailUpdateFailed: t("toasts.emailUpdateFailed"),
        emailLinkSent: t("toasts.emailLinkSent"),
        emailChangeCancelled: t("toasts.emailChangeCancelled"),
        passwordChanged: t("toasts.passwordChanged"),
        passwordSet: t("toasts.passwordSet"),
        passwordUpdateFailed: t("toasts.passwordUpdateFailed"),
        alertsOn: t("toasts.alertsOn"),
        alertsOff: t("toasts.alertsOff"),
        alertsUpdateFailed: t("toasts.alertsUpdateFailed"),
        notesOn: t("toasts.notesOn"),
        notesPending: t("toasts.notesPending"),
        notesOff: t("toasts.notesOff"),
        notesUpdateFailed: t("toasts.notesUpdateFailed"),
      },
      links: {
        ariaLabel: t("links.ariaLabel"),
        profile: t("links.profile"),
        security: t("links.security"),
        household: t("links.household"),
        categories: t("links.categories"),
        changePlan: t("links.changePlan"),
        integrations: t("links.integrations"),
        connectedApps: t("links.connectedApps"),
      },
    }),
    [t, formatMemberSince],
  );
}

export type ProfileCopy = ReturnType<typeof useProfileCopy>;

/** Bridge notes prompt — must not load the rest of the profile catalog. */
export function useProfileNotesPromptCopy() {
  const t = useTranslations("profile");
  return useMemo(
    () => ({
      aria: safeProfileT(t, "notesPrompt.aria", "Optional notes from Westara"),
      title: safeProfileT(
        t,
        "notesPrompt.title",
        "Shall we send occasional notes?",
      ),
      body: safeProfileT(
        t,
        "notesPrompt.body",
        "Family wealth, the product, and education — unsubscribe anytime",
      ),
      yes: safeProfileT(t, "notesPrompt.yes", "Yes, send notes"),
      notNow: safeProfileT(t, "notesPrompt.notNow", "Not now"),
    }),
    [t],
  );
}
