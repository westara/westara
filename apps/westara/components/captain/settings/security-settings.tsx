"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { LockKeyhole } from "lucide-react";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { PasswordRequirementsChecklist } from "@/components/auth/password-requirements-checklist";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CaptainMotionStagger } from "@/components/captain/captain-motion-stagger";
import { ProfileSettingsGroup } from "@/components/captain/profile-section-card";
import { ActiveSessionsSettings } from "@/components/captain/settings/active-sessions-settings";
import { ConnectedAccountsSettings } from "@/components/captain/settings/connected-accounts-settings";
import { PasskeysSettings } from "@/components/captain/settings/passkeys-settings";
import {
  PasswordField,
  SECURITY_SHEET_FIELD,
} from "@/components/captain/settings/security-password-field";
import {
  SecurityAction,
  SecurityRow,
} from "@/components/captain/settings/security-row";
import { SettingsCrossNav } from "@/components/captain/settings/settings-cross-nav";
import {
  needsSignInAgain,
  SignInAgainDialog,
} from "@/components/captain/settings/sign-in-again-dialog";
import {
  type EmailChangeSettings,
  SignInEmailSettings,
} from "@/components/captain/settings/sign-in-email-settings";
import { TwoFactorSettings } from "@/components/captain/settings/two-factor-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useDeployment } from "@/hooks/use-deployment";
import { useLocationHash } from "@/hooks/use-location-hash";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { writeForgotPasswordBanner } from "@/lib/auth/forgot-password-banner-shared";
import { passwordMagicLinkStepUpHref } from "@/lib/auth/forgot-password-shared";
import type { PasskeySettingsSnapshot } from "@/lib/auth/passkey-shared";
import type { CaptainTwoFactorSettingsSnapshot } from "@/lib/auth/two-factor-shared";
import type { CaptainProfile } from "@/lib/captain/profile/profile-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type SecuritySettingsProps = {
  initial: CaptainProfile;
  twoFactor: CaptainTwoFactorSettingsSnapshot;
  passkeys: PasskeySettingsSnapshot;
  emailChange: EmailChangeSettings;
  /** Open the password sheet when the page was opened with ?password=1. */
  openPassword?: boolean;
  /** Server snapshot of this session's password step-up. */
  passwordAuth?: {
    provider?: string | null;
    signInAt?: number | null;
    allowReplace: boolean;
  };
};

function SecuritySheetActions({
  cancelLabel,
  onCancel,
  submitLabel,
  onSubmit,
  disabled,
}: {
  cancelLabel: string;
  onCancel: () => void;
  submitLabel: string;
  onSubmit: () => void;
  disabled: boolean;
}) {
  return (
    <CaptainDecisionRow>
      <Button
        type="button"
        variant="outline"
        className="captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10"
        onClick={onCancel}
      >
        {cancelLabel}
      </Button>
      <Button
        variant="gold"
        type="button"
        className="captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10"
        disabled={disabled}
        onClick={onSubmit}
      >
        {submitLabel}
      </Button>
    </CaptainDecisionRow>
  );
}

function PasswordStrengthMeter({
  password,
  strengthLabel,
  strengthAria,
  label,
  score,
}: {
  password: string;
  strengthLabel: string;
  strengthAria: (label: string) => string;
  label: string;
  score: number;
}) {
  if (!password) return null;

  const barColor =
    score >= 80
      ? "bg-emerald-500"
      : score >= 55
        ? "bg-[var(--captain-gold)]"
        : score >= 30
          ? "bg-amber-500"
          : "bg-rose-500";

  return (
    <div className="space-y-1.5" aria-live="polite">
      <div className="captain-type-meta flex items-center justify-between">
        <span className="text-muted-foreground">{strengthLabel}</span>
        <span
          className={cn(
            "font-medium",
            score >= 55
              ? "text-[var(--captain-gold-dim)]"
              : "text-muted-foreground",
          )}
        >
          {label}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-300",
            barColor,
          )}
          style={{ width: `${score}%` }}
          role="progressbar"
          aria-valuenow={score}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={strengthAria(label)}
        />
      </div>
    </div>
  );
}

/** Every way to sign in as one list, then two-factor and the devices. */
export function SecuritySettings({
  initial,
  twoFactor,
  passkeys,
  emailChange,
  openPassword = false,
  passwordAuth,
}: SecuritySettingsProps) {
  const { data: session, status: sessionStatus } = useSession();
  const copy = useProfileCopy();
  const { mode, passkeysEnabled } = useDeployment();
  const tAuthForm = useTranslations("auth.form");
  const { toastCaptainError } = useCaptainErrorToast();
  const [profile, setProfile] = useState(initial);
  // The list below may gain its first passkey while this page is open.
  const [canConfirm, setCanConfirm] = useState(passkeys.canConfirm);

  const [passwordSheetOpen, setPasswordSheetOpen] = useState(openPassword);
  const [passwordQuerySeen, setPasswordQuerySeen] = useState(openPassword);
  if (openPassword && !passwordQuerySeen) {
    setPasswordQuerySeen(true);
    setPasswordSheetOpen(true);
  }
  const locationHash = useLocationHash();
  const [passwordHashSeen, setPasswordHashSeen] = useState(false);
  if (locationHash === "#profile-password" && !passwordHashSeen) {
    setPasswordHashSeen(true);
    setPasswordSheetOpen(true);
  }
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordTotp, setPasswordTotp] = useState("");
  const twoFactorEnabled = twoFactor.status === "enabled";
  const signInProvider =
    sessionStatus === "authenticated"
      ? session?.signInProvider
      : passwordAuth?.provider;
  const allowPasswordReplace = passwordAuth?.allowReplace ?? false;
  const askCurrentPassword = profile.hasPassword && !allowPasswordReplace;
  const offerMagicLinkStepUp =
    profile.hasPassword && !allowPasswordReplace && signInProvider === "email";

  const [savingPassword, setSavingPassword] = useState(false);
  // A first password is a new way in. With an old sign-in the question "Is it
  // you?" comes first, and then this sheet.
  const [signInTooOld, setSignInTooOld] = useState(!emailChange.recentSignIn);
  // The sheet was already filled in and sent when the server asked.
  const [passwordWaits, setPasswordWaits] = useState(false);
  const signInAgain = signInTooOld && !profile.hasPassword;

  const savePassword = useCallback(async () => {
    await withBusy(setSavingPassword, async () => {
      try {
        const totp =
          twoFactorEnabled && passwordTotp.trim()
            ? { totpCode: passwordTotp.trim() }
            : {};
        const body = askCurrentPassword
          ? {
              currentPassword,
              newPassword,
              confirmPassword,
              ...totp,
            }
          : { newPassword, confirmPassword, ...totp };

        await captainFetchJson("/api/settings/password", {
          method: "PATCH",
          body: JSON.stringify(body),
        });

        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPasswordTotp("");
        setProfile((p) => ({ ...p, hasPassword: true }));
        setPasswordSheetOpen(false);
        // The reminder after an emailed link has done its job.
        writeForgotPasswordBanner("dismiss");
        toast.success(
          profile.hasPassword
            ? copy.toasts.passwordChanged
            : copy.toasts.passwordSet,
        );
      } catch (err) {
        if (needsSignInAgain(err)) {
          setSignInTooOld(true);
          setPasswordWaits(true);
          return;
        }
        toastCaptainError(copy.toasts.passwordUpdateFailed, err);
      }
    });
  }, [
    askCurrentPassword,
    confirmPassword,
    copy.toasts,
    currentPassword,
    newPassword,
    passwordTotp,
    profile.hasPassword,
    toastCaptainError,
    twoFactorEnabled,
  ]);

  const openPasswordSheet = useCallback(() => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordTotp("");
    setPasswordWaits(false);
    setPasswordSheetOpen(true);
  }, []);

  function passwordConfirmed() {
    setSignInTooOld(false);
    setPasswordSheetOpen(true);
    if (!passwordWaits) return;
    setPasswordWaits(false);
    void savePassword();
  }

  const passwordMismatch =
    confirmPassword.length > 0 && newPassword !== confirmPassword;
  const passwordTooShort = newPassword.length > 0 && newPassword.length < 10;
  const passwordStrength = copy.passwordStrength(newPassword);

  return (
    <CaptainMotionStagger
      staggerKpis={false}
      className="profile-settings-root profile-settings-root--stack"
    >
      <ProfileSettingsGroup
        id="security-sign-in"
        title={copy.security.title}
        hint={copy.security.description}
        hintAria={copy.security.descriptionAria}
      >
        <SignInEmailSettings
          email={initial.email}
          verified={Boolean(profile.emailVerified)}
          hasPassword={profile.hasPassword}
          twoFactorEnabled={twoFactorEnabled}
          change={emailChange}
          canConfirm={canConfirm}
        />

        <PasskeysSettings
          initial={passkeys}
          onChange={(next) => setCanConfirm(next.canConfirm)}
        />

        <ConnectedAccountsSettings canConfirm={canConfirm} />

        <SecurityRow
          icon={<LockKeyhole />}
          title={copy.password.changeTitle}
          detail={
            profile.hasPassword
              ? copy.security.passwordSet
              : mode !== "saas"
                ? copy.security.passwordMissing
                : passkeysEnabled
                  ? copy.password.optional
                  : copy.password.optionalNoPasskey
          }
          long={!profile.hasPassword}
          action={
            <SecurityAction
              aria-label={`${
                profile.hasPassword
                  ? copy.password.expand
                  : copy.connectedAccounts.connect
              }: ${copy.password.changeTitle}`}
              onClick={openPasswordSheet}
            >
              {profile.hasPassword
                ? copy.password.expand
                : copy.connectedAccounts.connect}
            </SecurityAction>
          }
        />
      </ProfileSettingsGroup>

      <TwoFactorSettings initial={twoFactor} />

      <ActiveSessionsSettings />

      <SettingsCrossNav
        ariaLabel={copy.links.ariaLabel}
        links={[
          { href: "/settings/profile", label: copy.links.profile },
          { href: "/settings/household", label: copy.links.household },
          {
            href: `${SETTINGS_BILLING_PATH}?source=security`,
            label: copy.links.changePlan,
          },
        ]}
      />

      <BudgetSheet
        open={passwordSheetOpen && !signInAgain}
        onOpenChange={setPasswordSheetOpen}
        dismiss="drag"
        fit
      >
        <BudgetSheetHeader
          title={
            profile.hasPassword
              ? copy.password.changeTitle
              : copy.password.setTitle
          }
          subtitle={
            !profile.hasPassword
              ? copy.password.setDescription
              : allowPasswordReplace
                ? copy.password.magicLinkDescription
                : copy.password.changeDescription
          }
        />
        <BudgetSheetBody id="profile-password" className="flex-none">
          {askCurrentPassword ? (
            <PasswordField
              id="profile-current-password"
              label={copy.password.current}
              value={currentPassword}
              onChange={setCurrentPassword}
              autoComplete="current-password"
              placeholder={copy.password.currentPlaceholder}
              showLabel={copy.password.show}
              hideLabel={copy.password.hide}
            />
          ) : null}
          <PasswordField
            id="profile-new-password"
            label={copy.password.new}
            value={newPassword}
            onChange={setNewPassword}
            autoComplete="new-password"
            placeholder={copy.password.newPlaceholder}
            error={passwordTooShort ? copy.password.minLength : undefined}
            showLabel={copy.password.show}
            hideLabel={copy.password.hide}
          />
          <PasswordRequirementsChecklist
            password={newPassword}
            email={profile.email}
            ariaLabel={tAuthForm("passwordReqsAria")}
            labels={{
              minLength: tAuthForm("passwordReqs.minLength"),
              notCommon: tAuthForm("passwordReqs.notCommon"),
              notEmailLocal: tAuthForm("passwordReqs.notEmailLocal"),
            }}
          />
          <PasswordStrengthMeter
            password={newPassword}
            strengthLabel={copy.password.strengthLabel}
            strengthAria={copy.password.strengthAria}
            label={passwordStrength.label}
            score={passwordStrength.score}
          />
          <PasswordField
            id="profile-confirm-password"
            label={copy.password.confirm}
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            placeholder={copy.password.confirmPlaceholder}
            error={passwordMismatch ? copy.password.mismatch : undefined}
            showLabel={copy.password.show}
            hideLabel={copy.password.hide}
          />
          {offerMagicLinkStepUp ? (
            <p className="captain-type-meta text-muted-foreground">
              {copy.password.stepUpHint}{" "}
              <a
                href={passwordMagicLinkStepUpHref(profile.email)}
                className="profile-settings-link captain-touch captain-focus-ring rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
              >
                {copy.password.stepUpLink}
              </a>
            </p>
          ) : null}
          {twoFactorEnabled ? (
            <div className="space-y-2">
              <Label htmlFor="profile-password-totp">
                {copy.twoFactor.totpStepUp}
              </Label>
              <Input
                id="profile-password-totp"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={passwordTotp}
                onChange={(e) => setPasswordTotp(e.target.value)}
                className={SECURITY_SHEET_FIELD}
                maxLength={6}
              />
            </div>
          ) : null}
        </BudgetSheetBody>
        <BudgetSheetFooter>
          <SecuritySheetActions
            cancelLabel={copy.common.cancel}
            onCancel={() => setPasswordSheetOpen(false)}
            submitLabel={
              savingPassword
                ? copy.common.updating
                : profile.hasPassword
                  ? copy.password.change
                  : copy.password.set
            }
            onSubmit={() => void savePassword()}
            disabled={
              savingPassword ||
              !newPassword ||
              !confirmPassword ||
              passwordTooShort ||
              passwordMismatch ||
              (askCurrentPassword && !currentPassword)
            }
          />
        </BudgetSheetFooter>
      </BudgetSheet>
      <SignInAgainDialog
        open={passwordSheetOpen && signInAgain}
        onOpenChange={setPasswordSheetOpen}
        backTo="/settings/security?password=1"
        canConfirm={canConfirm}
        onConfirmed={passwordConfirmed}
      />
    </CaptainMotionStagger>
  );
}
