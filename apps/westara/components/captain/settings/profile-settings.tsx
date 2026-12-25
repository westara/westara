"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainMotionStagger } from "@/components/captain/captain-motion-stagger";
import { LanguageToggle } from "@/components/captain/language-toggle";
import { NotesConsentCheckbox } from "@/components/captain/notes-consent-checkbox";
import { ProfileCaptainFocusSelect } from "@/components/captain/profile-captain-focus-section";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import { ProfileToggleSwitch } from "@/components/captain/profile-toggle-switch";
import { DataExportRestorePanel } from "@/components/captain/settings/data-export-restore-panel";
import { ProfileAvatarCard } from "@/components/captain/settings/profile-avatar-card";
import { ProfileBridgeHomeSelect } from "@/components/captain/settings/profile-bridge-home-select";
import { ProfileCurrencySelect } from "@/components/captain/settings/profile-currency-select";
import { ProfileDataDangerZone } from "@/components/captain/settings/profile-data-danger-zone";
import { ProfilePaletteSelect } from "@/components/captain/settings/profile-palette-select";
import { SettingsCrossNav } from "@/components/captain/settings/settings-cross-nav";
import {
  CaptainStatusDot,
  CaptainStatusPill,
} from "@/components/captain/status-pill";
import { ThemeToggle } from "@/components/captain/theme-toggle";
import { TimezoneSelect } from "@/components/captain/timezone-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isCaptainStandaloneDisplay } from "@/hooks/use-captain-app-viewport";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useDeployment } from "@/hooks/use-deployment";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import { useShellCopy } from "@/hooks/use-shell-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { CaptainTwoFactorSettingsSnapshot } from "@/lib/auth/two-factor-shared";
import { NOTES_CHECKBOX_TEXT_KEY } from "@/lib/captain/comms/email-notes-checkbox-shared";
import {
  EMPTY_EMAIL_NOTES_CONSENT,
  type EmailNotesConsentSnapshot,
  isNotesConsentToggleOn,
} from "@/lib/captain/comms/email-notes-consent-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import {
  getPwaBipAvailable,
  getPwaBipAvailableServerSnapshot,
  openCaptainPwaInstall,
  subscribePwaBipAvailable,
} from "@/lib/captain/core/pwa-install-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import { downloadCaptainDataExport } from "@/lib/captain/profile/data-export-client";
import { seedCaptainDisplayNameChrome } from "@/lib/captain/profile/display-name-chrome-shared";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import type { CaptainProfile } from "@/lib/captain/profile/profile-shared";
import { isValidIanaTimezone } from "@/lib/captain/profile/timezone-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

type ProfileSettingsProps = {
  initial: CaptainProfile;
  /** Loaded separately from lean CaptainProfile (avoids multi-KB profile cache). */
  initialImage?: string | null;
  twoFactor: CaptainTwoFactorSettingsSnapshot;
};

/**
 * Professional settings list — dense groups, hairline panel, gold only for Save.
 */
export function ProfileSettings({
  initial,
  initialImage = null,
  twoFactor,
}: ProfileSettingsProps) {
  const router = useRouter();
  const { data: session, update: updateSession } = useSession();
  const copy = useProfileCopy();
  const shell = useShellCopy();
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const [profile, setProfile] = useState(initial);
  // Owned separately from CaptainProfile so product pages never cache data URLs.
  const [avatarImage, setAvatarImage] = useState<string | null>(
    initialImage?.trim() || null,
  );
  // Soft navigation may pass a new server image while this client stays mounted.
  // Prefer a non-null local photo over a stale null (upload race).
  // Adjust during render (React-recommended) — avoids set-state-in-effect lint.
  const [avatarImageSource, setAvatarImageSource] = useState(initialImage);
  if (initialImage !== avatarImageSource) {
    setAvatarImageSource(initialImage);
    const next = initialImage?.trim() || null;
    setAvatarImage((prev) => {
      if (prev === next) return prev;
      if (prev && !next) return prev;
      return next;
    });
  }

  const [displayName, setDisplayName] = useState(() =>
    givenDisplayName(profile.displayName),
  );
  const [baseCurrency, setBaseCurrency] = useState(profile.baseCurrency);
  const [timezone, setTimezone] = useState(profile.timezone);
  const [currencyConfirmOpen, setCurrencyConfirmOpen] = useState(false);

  const twoFactorEnabled = twoFactor.status === "enabled";
  // Self-hosted servers send no email: no alert-email or notes toggles.
  const emailSettingsShown = useDeployment().mode !== "sovereign";

  const [exportingData, setExportingData] = useState(false);
  const [alertEmail, setAlertEmail] = useState(profile.alertEmail);
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [notesConsent, setNotesConsent] = useState(
    profile.notesConsent ?? EMPTY_EMAIL_NOTES_CONSENT,
  );
  const [savingNotes, setSavingNotes] = useState(false);
  const [standalone, setStandalone] = useState(false);

  const [savingIdentity, setSavingIdentity] = useState(false);

  const alertEmailShown = savingAlerts ? alertEmail : profile.alertEmail;
  const notesShown = savingNotes
    ? notesConsent
    : (profile.notesConsent ?? notesConsent);

  useEffect(() => {
    const sync = () => setStandalone(isCaptainStandaloneDisplay());
    sync();
    let mql: MediaQueryList | null = null;
    try {
      mql = window.matchMedia("(display-mode: standalone)");
      mql.addEventListener("change", sync);
    } catch {
      mql = null;
    }
    return () => mql?.removeEventListener("change", sync);
  }, []);

  const baseCurrencyChanged =
    normalizeFleetCurrency(baseCurrency) !==
    normalizeFleetCurrency(profile.baseCurrency);

  const identityDirty =
    displayName.trim() !== givenDisplayName(profile.displayName) ||
    timezone.trim() !== profile.timezone ||
    baseCurrencyChanged;

  useEffect(() => {
    if (!identityDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [identityDirty]);

  const identityTimezoneValid = isValidIanaTimezone(timezone);

  const discardIdentity = useCallback(() => {
    setDisplayName(givenDisplayName(profile.displayName));
    setBaseCurrency(profile.baseCurrency);
    setTimezone(profile.timezone);
    setCurrencyConfirmOpen(false);
  }, [profile.baseCurrency, profile.displayName, profile.timezone]);

  const performSaveIdentity = useCallback(async () => {
    await withBusy(setSavingIdentity, async () => {
      try {
        const payload: {
          displayName?: string;
          timezone: string;
          baseCurrency?: string;
        } = {
          // An empty field means "no name yet", not a new name.
          displayName: displayName.trim() || undefined,
          timezone: timezone.trim(),
        };
        if (baseCurrencyChanged) {
          payload.baseCurrency = normalizeFleetCurrency(baseCurrency);
        }

        const data = await captainFetchJson<{
          ok?: boolean;
          profile?: CaptainProfile;
        }>("/api/settings/profile", {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        const savedName =
          givenDisplayName(data.profile?.displayName) || displayName.trim();
        if (data.profile) {
          setProfile(data.profile);
          setBaseCurrency(data.profile.baseCurrency);
          setDisplayName(givenDisplayName(data.profile.displayName));
          setTimezone(data.profile.timezone);
        }
        // Header / account menu read layout identity (can lag). Overlay first.
        if (savedName) {
          const uid = session?.user?.id?.trim();
          if (uid) seedCaptainDisplayNameChrome(uid, savedName);
          try {
            await updateSession({ name: savedName });
          } catch {
            // Session refresh is best-effort; DB + shell overlay already updated.
          }
        }
        toast.success(
          baseCurrencyChanged
            ? copy.toasts.baseCurrencyUpdated(
                normalizeFleetCurrency(baseCurrency),
              )
            : copy.toasts.profileUpdated,
        );
        setCurrencyConfirmOpen(false);
        router.refresh();
      } catch (err) {
        toastCaptainError(copy.toasts.saveProfileFailed, err);
      }
    });
  }, [
    baseCurrency,
    baseCurrencyChanged,
    copy.toasts,
    displayName,
    router,
    session,
    timezone,
    toastCaptainError,
    updateSession,
  ]);

  const saveIdentity = useCallback(() => {
    if (baseCurrencyChanged) {
      setCurrencyConfirmOpen(true);
      return;
    }
    void performSaveIdentity();
  }, [baseCurrencyChanged, performSaveIdentity]);

  const toggleAlertEmail = useCallback(
    async (enabled: boolean) => {
      setAlertEmail(enabled);
      await withBusy(setSavingAlerts, async () => {
        try {
          await captainFetchJson("/api/settings/alerts", {
            method: "PATCH",
            body: JSON.stringify({ alertEmail: enabled }),
          });
          setProfile((p) => ({ ...p, alertEmail: enabled }));
          toast.success(enabled ? copy.toasts.alertsOn : copy.toasts.alertsOff);
        } catch (err) {
          setAlertEmail((v) => !v);
          toastCaptainError(copy.toasts.alertsUpdateFailed, err);
        }
      });
    },
    [copy.toasts, toastCaptainError],
  );

  const toggleNotesEmail = useCallback(
    async (enabled: boolean) => {
      const previous = notesConsent;
      setNotesConsent((current) => ({
        ...current,
        status: enabled ? "pending" : "withdrawn",
      }));
      await withBusy(setSavingNotes, async () => {
        try {
          const data = await captainFetchJson<{
            notesConsent?: EmailNotesConsentSnapshot;
          }>("/api/settings/email-notes", {
            method: "PATCH",
            body: JSON.stringify({
              enabled,
              ...(enabled
                ? { notesConsentTextKey: NOTES_CHECKBOX_TEXT_KEY }
                : {}),
            }),
          });
          if (data.notesConsent) {
            const next = data.notesConsent;
            setNotesConsent(next);
            setProfile((p) => ({ ...p, notesConsent: next }));
          }
          toast.success(
            enabled
              ? data.notesConsent?.status === "confirmed"
                ? copy.toasts.notesOn
                : copy.toasts.notesPending
              : copy.toasts.notesOff,
          );
        } catch (err) {
          setNotesConsent(previous);
          toastCaptainError(copy.toasts.notesUpdateFailed, err);
        }
      });
    },
    [copy.toasts, notesConsent, toastCaptainError],
  );

  const pwaBipAvailable = useSyncExternalStore(
    subscribePwaBipAvailable,
    getPwaBipAvailable,
    getPwaBipAvailableServerSnapshot,
  );

  const openPwaInstall = useCallback(() => {
    openCaptainPwaInstall();
  }, []);

  return (
    <CaptainMotionStagger
      staggerKpis={false}
      className="profile-settings-root profile-settings-root--stack"
    >
      <ProfileAvatarCard
        email={profile.email}
        // Live form name so initials preview match what the user is typing.
        displayName={displayName.trim() || profile.displayName}
        image={avatarImage}
        copy={copy}
        onImageChange={setAvatarImage}
      />

      {/* Account */}
      <ProfileSettingsGroup
        id="profile-identity"
        title={copy.identity.title}
        hint={copy.identity.description}
        hintAria={copy.identity.descriptionAria}
        footer={
          identityDirty ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="captain-button-outline captain-touch h-9"
                disabled={savingIdentity}
                onClick={discardIdentity}
              >
                {copy.common.discard}
              </Button>
              <Button
                variant="gold"
                type="button"
                size="sm"
                className="captain-button-gold captain-touch h-9"
                disabled={!identityTimezoneValid || savingIdentity}
                onClick={saveIdentity}
              >
                {savingIdentity ? copy.common.saving : copy.identity.save}
              </Button>
            </div>
          ) : null
        }
      >
        <ProfileSettingsRow
          label={copy.identity.displayName}
          htmlFor="profile-display-name"
        >
          <Input
            id="profile-display-name"
            name="displayName"
            autoComplete="name"
            spellCheck={false}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={80}
            placeholder={copy.identity.displayNamePlaceholder}
            className="captain-input h-10 w-full text-left sm:w-[14rem]"
          />
        </ProfileSettingsRow>

        {/* Read-only identity line: the email is changed only on Security. */}
        <ProfileSettingsRow
          label={copy.email.current}
          tip={copy.email.changeOnSecurity}
          tipAria={copy.email.descriptionAria}
          layout="stackOnMobile"
          className="[&>div:last-child]:sm:max-w-[min(100%,28rem)]"
        >
          <div className="flex min-w-0 w-full flex-wrap items-center justify-start gap-x-2 gap-y-1.5 sm:flex-nowrap sm:justify-end">
            {/* Inter (not mono) — identity text, same family as display name.
                Left on phones (it's the row's content); trailing on desktop. */}
            <p
              className="min-w-0 max-w-full flex-1 truncate text-left text-sm leading-snug text-foreground sm:flex-none sm:text-right"
              title={profile.email}
            >
              {profile.email}
            </p>
            <div className="flex shrink-0 items-center gap-x-3 sm:gap-x-3.5">
              <CaptainStatusPill
                tone={profile.emailVerified ? "ok" : "warn"}
                label={
                  profile.emailVerified
                    ? copy.identity.emailVerified
                    : copy.identity.emailUnverified
                }
              />
            </div>
          </div>
        </ProfileSettingsRow>

        <ProfileSettingsRow
          label={copy.identity.baseCurrency}
          htmlFor="profile-currency"
          tip={copy.identity.baseCurrencyHint}
          tipAria={copy.identity.baseCurrencyHintAria}
        >
          <ProfileCurrencySelect
            id="profile-currency"
            value={normalizeFleetCurrency(baseCurrency)}
            onChange={setBaseCurrency}
            disabled={savingIdentity}
            aria-label={copy.identity.baseCurrency}
          />
        </ProfileSettingsRow>

        <ProfileSettingsRow
          label={copy.identity.timezone}
          htmlFor="profile-timezone"
          tip={copy.timezone.hint}
          tipAria={copy.timezone.hintAria}
          layout="stackOnMobile"
        >
          <TimezoneSelect
            id="profile-timezone"
            value={timezone}
            onChange={setTimezone}
            className="w-full min-w-0 text-left sm:w-[14rem]"
          />
        </ProfileSettingsRow>
      </ProfileSettingsGroup>

      {/* Preferences: appearance + tips + focus */}
      <ProfileSettingsGroup
        id="profile-preferences"
        title={copy.preferences.title}
        hint={copy.preferences.hint}
        hintAria={copy.preferences.hintAria}
      >
        <ProfileSettingsRow label={copy.appearance.theme}>
          <ThemeToggle className="profile-settings-segmented" />
        </ProfileSettingsRow>

        <ProfileSettingsRow
          label={copy.appearance.palette}
          layout="stack"
          tip={copy.appearance.paletteHint}
          tipAria={copy.appearance.paletteHintAria}
        >
          <ProfilePaletteSelect
            legend={copy.appearance.palette}
            defaultLabel={copy.appearance.paletteDefault}
            nameFor={copy.appearance.paletteName}
          />
        </ProfileSettingsRow>

        <ProfileSettingsRow
          label={copy.appearance.language}
          htmlFor="profile-language"
          tip={copy.appearance.languageHint}
          tipAria={copy.appearance.languageHintAria}
        >
          <LanguageToggle id="profile-language" />
        </ProfileSettingsRow>

        {emailSettingsShown ? (
          <>
            <ProfileSettingsRow
              label={copy.security.alertEmailsTitle}
              htmlFor="profile-alert-emails"
              tip={copy.security.alertEmailsDesc(profile.email)}
              tipAria={copy.security.alertEmailsDescAria}
            >
              <ProfileToggleSwitch
                id="profile-alert-emails"
                checked={alertEmailShown}
                disabled={savingAlerts}
                ariaLabel={copy.security.alertEmailsToggle}
                onCheckedChange={(enabled) => void toggleAlertEmail(enabled)}
              />
            </ProfileSettingsRow>

            <ProfileSettingsRow
              label={copy.security.notesEmailsTitle}
              layout="stack"
              description={
                notesShown.status === "pending"
                  ? copy.security.notesEmailsPending
                  : undefined
              }
            >
              <NotesConsentCheckbox
                id="profile-notes-emails"
                checked={isNotesConsentToggleOn(
                  notesShown.status,
                  notesShown.confirmExpiresAt,
                )}
                disabled={savingNotes}
                onCheckedChange={(enabled) => void toggleNotesEmail(enabled)}
              />
            </ProfileSettingsRow>
          </>
        ) : null}

        {!standalone ? (
          <ProfileSettingsRow
            label={shell.pwa.profile.title}
            tip={shell.pwa.profile.description}
            tipAria={shell.pwa.profile.title}
          >
            <button
              type="button"
              onClick={openPwaInstall}
              className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {pwaBipAvailable
                ? shell.pwa.profile.ctaInstall
                : shell.pwa.profile.ctaHowTo}
            </button>
          </ProfileSettingsRow>
        ) : (
          <ProfileSettingsRow
            label={shell.pwa.profile.title}
            tip={shell.pwa.profile.installed}
            tipAria={shell.pwa.profile.title}
          >
            <span
              className="inline-flex items-center"
              role="status"
              aria-label={shell.pwa.profile.installed}
              title={shell.pwa.profile.installed}
            >
              <CaptainStatusDot tone="ok" className="size-2" />
            </span>
          </ProfileSettingsRow>
        )}

        <ProfileSettingsRow
          id="profile-app-focus"
          layout="stack"
          label={copy.tips.focus.title}
          tip={copy.tips.focus.description}
          tipAria={copy.tips.focus.descriptionAria}
        >
          <ProfileCaptainFocusSelect
            initialFocus={profile.captainFocus}
            optionLabels={copy.tips.focus.options}
            optionDescriptions={copy.tips.focus.optionDescriptions}
            savedToast={copy.tips.focus.saved}
            errorToast={copy.tips.focus.saveFailed}
            ariaLabel={copy.tips.focus.title}
            onSaved={(focus: CaptainFocus) =>
              setProfile((p) => ({ ...p, captainFocus: focus }))
            }
          />
        </ProfileSettingsRow>

        {/* Only „Alles“ has two Übersicht dashboards to choose from. */}
        {profile.captainFocus === "unified" ? (
          <ProfileSettingsRow
            id="profile-start-page"
            layout="stack"
            label={copy.tips.home.title}
            tip={copy.tips.home.description}
            tipAria={copy.tips.home.descriptionAria}
          >
            <ProfileBridgeHomeSelect
              title={copy.tips.home.title}
              optionLabels={copy.tips.home.options}
              optionDescriptions={copy.tips.home.optionDescriptions}
              savedToast={copy.tips.home.saved}
            />
          </ProfileSettingsRow>
        ) : null}
      </ProfileSettingsGroup>

      {/* Your data — Datenexport (DSGVO): portfolio, budget, settings */}
      <ProfileSettingsGroup
        id="profile-your-data"
        title={copy.yourData.title}
        hint={copy.yourData.hint}
        hintAria={copy.yourData.hintAria}
      >
        <ProfileSettingsRow
          label={copy.yourData.downloadLabel}
          description={copy.yourData.downloadMeta}
        >
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="profile-settings-action captain-button-outline captain-touch h-9"
            disabled={exportingData}
            onClick={() => {
              void (async () => {
                setExportingData(true);
                try {
                  await downloadCaptainDataExport(
                    {
                      success: copy.yourData.success,
                      failed: copy.yourData.failed,
                    },
                    localizeError,
                  );
                } finally {
                  setExportingData(false);
                }
              })();
            }}
          >
            {exportingData ? copy.yourData.downloading : copy.yourData.download}
          </Button>
        </ProfileSettingsRow>
        <DataExportRestorePanel />
      </ProfileSettingsGroup>

      {/* Danger — start clean or leave Westara entirely */}
      <ProfileDataDangerZone
        email={profile.email}
        hasPassword={profile.hasPassword}
        twoFactorEnabled={twoFactorEnabled}
      />

      <SettingsCrossNav
        ariaLabel={copy.links.ariaLabel}
        links={[
          { href: "/settings/security", label: copy.links.security },
          { href: "/settings/household", label: copy.links.household },
          {
            href: `${SETTINGS_BILLING_PATH}?source=profile`,
            label: copy.links.changePlan,
          },
          {
            href: "/settings/integrations",
            label: copy.links.integrations,
          },
          {
            href: "/settings/connected-apps",
            label: copy.links.connectedApps,
          },
        ]}
      />

      <CaptainConfirmDialog
        open={currencyConfirmOpen}
        onOpenChange={(open) => {
          if (!open) setCurrencyConfirmOpen(false);
        }}
        title={copy.identity.currencyConfirmTitle(
          normalizeFleetCurrency(baseCurrency),
        )}
        description={copy.identity.currencyConfirmDesc(
          normalizeFleetCurrency(profile.baseCurrency),
        )}
        confirmLabel={copy.identity.changeAnyway}
        cancelLabel={copy.common.cancel}
        loading={savingIdentity}
        onConfirm={() => void performSaveIdentity()}
      />
    </CaptainMotionStagger>
  );
}
