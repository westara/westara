"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useCallback, useState, useSyncExternalStore } from "react";
import { PasswordRequirementsChecklist } from "@/components/auth/password-requirements-checklist";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CaptainMotionStagger } from "@/components/captain/captain-motion-stagger";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import { ActiveSessionsSettings } from "@/components/captain/settings/active-sessions-settings";
import { ConnectedAccountsSettings } from "@/components/captain/settings/connected-accounts-settings";
import { SettingsCrossNav } from "@/components/captain/settings/settings-cross-nav";
import { TwoFactorSettings } from "@/components/captain/settings/two-factor-settings";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { passwordMagicLinkStepUpHref } from "@/lib/auth/forgot-password-shared";
import type { CaptainTwoFactorSettingsSnapshot } from "@/lib/auth/two-factor-shared";
import type { CaptainProfile } from "@/lib/captain/profile/profile-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type SecuritySettingsProps = {
  initial: CaptainProfile;
  twoFactor: CaptainTwoFactorSettingsSnapshot;
  /** Open the password sheet when the page was opened with ?password=1. */
  openPassword?: boolean;
  /** Server snapshot of this session's password step-up. */
  passwordAuth?: {
    provider?: string | null;
    signInAt?: number | null;
    allowReplace: boolean;
  };
};

const SECURITY_SHEET_FIELD = "captain-input h-11 min-h-11 sm:h-10 sm:min-h-10";

function subscribeLocationHash(onStoreChange: () => void) {
  window.addEventListener("hashchange", onStoreChange);
  return () => window.removeEventListener("hashchange", onStoreChange);
}

function readLocationHash() {
  return window.location.hash;
}

function readLocationHashServer() {
  return "";
}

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

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
  showLabel,
  hideLabel,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: string;
  showLabel: string;
  hideLabel: string;
  placeholder?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <PasswordInput
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        className={cn(SECURITY_SHEET_FIELD, error && "border-destructive/60")}
        showLabel={showLabel}
        hideLabel={hideLabel}
      />
      {error ? (
        <p className="captain-type-meta text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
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

/**
 * Sign-in: email, password, Google/Apple, authenticator, and devices.
 */
export function SecuritySettings({
  initial,
  twoFactor,
  openPassword = false,
  passwordAuth,
}: SecuritySettingsProps) {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const copy = useProfileCopy();
  const tAuthForm = useTranslations("auth.form");
  const { toastCaptainError } = useCaptainErrorToast();
  const [profile, setProfile] = useState(initial);

  const [emailSheetOpen, setEmailSheetOpen] = useState(false);
  const [newEmail, setNewEmail] = useState(profile.email);
  const [emailPassword, setEmailPassword] = useState("");
  const [emailTotp, setEmailTotp] = useState("");

  const [passwordSheetOpen, setPasswordSheetOpen] = useState(openPassword);
  const [passwordQuerySeen, setPasswordQuerySeen] = useState(openPassword);
  if (openPassword && !passwordQuerySeen) {
    setPasswordQuerySeen(true);
    setPasswordSheetOpen(true);
  }
  const locationHash = useSyncExternalStore(
    subscribeLocationHash,
    readLocationHash,
    readLocationHashServer,
  );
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

  const [savingEmail, setSavingEmail] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const saveEmail = useCallback(async () => {
    await withBusy(setSavingEmail, async () => {
      try {
        const data = await captainFetchJson<{ email?: string }>(
          "/api/settings/email",
          {
            method: "PATCH",
            body: JSON.stringify({
              newEmail: newEmail.trim(),
              currentPassword: emailPassword,
              ...(twoFactorEnabled && emailTotp.trim()
                ? { totpCode: emailTotp.trim() }
                : {}),
            }),
          },
        );
        const nextEmail = data.email ?? newEmail.trim();
        setProfile((p) => ({ ...p, email: nextEmail }));
        setNewEmail(nextEmail);
        setEmailPassword("");
        setEmailTotp("");
        setEmailSheetOpen(false);
        toast.success(copy.toasts.emailUpdated, {
          description: copy.toasts.emailUpdatedDesc,
        });
        router.refresh();
      } catch (err) {
        toastCaptainError(copy.toasts.emailUpdateFailed, err);
      }
    });
  }, [
    copy.toasts,
    emailPassword,
    emailTotp,
    newEmail,
    router,
    toastCaptainError,
    twoFactorEnabled,
  ]);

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
        toast.success(
          profile.hasPassword
            ? copy.toasts.passwordChanged
            : copy.toasts.passwordSet,
        );
      } catch (err) {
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

  const openEmailSheet = useCallback(() => {
    setNewEmail(profile.email);
    setEmailPassword("");
    setEmailTotp("");
    setEmailSheetOpen(true);
  }, [profile.email]);

  const openPasswordSheet = useCallback(() => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordTotp("");
    setPasswordSheetOpen(true);
  }, []);

  const emailDirty =
    newEmail.trim().toLowerCase() !== profile.email.toLowerCase();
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
        <div className="px-4 py-3 sm:px-[var(--profile-row-px,1.125rem)]">
          <ul
            className="flex flex-wrap gap-2"
            aria-label={copy.security.checklistAria}
          >
            <li>
              <CaptainStatusPill
                tone={profile.emailVerified ? "ok" : "warn"}
                label={
                  profile.emailVerified
                    ? copy.security.emailVerified
                    : copy.identity.emailUnverified
                }
              />
            </li>
            <li>
              <CaptainStatusPill
                tone={profile.hasPassword ? "ok" : "warn"}
                label={
                  profile.hasPassword
                    ? copy.security.passwordSet
                    : copy.security.passwordMissing
                }
              />
            </li>
            <li>
              <CaptainStatusPill
                tone={twoFactorEnabled ? "ok" : "warn"}
                label={
                  twoFactorEnabled
                    ? copy.security.authenticatorOn
                    : copy.security.authenticatorOff
                }
              />
            </li>
          </ul>
        </div>

        <ProfileSettingsRow
          label={copy.email.current}
          layout="stackOnMobile"
          className="[&>div:last-child]:sm:max-w-[min(100%,28rem)]"
        >
          <div className="flex min-w-0 w-full flex-wrap items-center justify-start gap-x-2 gap-y-1.5 sm:flex-nowrap sm:justify-end">
            <p
              className="min-w-0 max-w-full flex-1 truncate text-left text-sm leading-snug text-foreground sm:flex-none sm:text-right"
              title={profile.email}
            >
              {profile.email}
            </p>
            <button
              type="button"
              onClick={openEmailSheet}
              className="profile-settings-link captain-touch captain-focus-ring captain-type-meta shrink-0 rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {copy.email.expand}
            </button>
          </div>
        </ProfileSettingsRow>

        <ProfileSettingsRow label={copy.password.changeTitle}>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
            <CaptainStatusPill
              tone={profile.hasPassword ? "ok" : "warn"}
              label={
                profile.hasPassword
                  ? copy.security.passwordSet
                  : copy.security.passwordMissing
              }
            />
            <button
              type="button"
              onClick={openPasswordSheet}
              className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {profile.hasPassword
                ? copy.password.expand
                : copy.password.setTitle}
            </button>
          </div>
        </ProfileSettingsRow>

        <ConnectedAccountsSettings />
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
        open={emailSheetOpen}
        onOpenChange={setEmailSheetOpen}
        dismiss="drag"
        fit
      >
        <BudgetSheetHeader
          title={copy.email.title}
          subtitle={copy.email.description}
        />
        <BudgetSheetBody className="flex-none">
          <div className="space-y-2">
            <Label htmlFor="profile-new-email">{copy.email.new}</Label>
            <Input
              id="profile-new-email"
              name="email"
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              autoComplete="email"
              spellCheck={false}
              placeholder={copy.email.newPlaceholder}
              className={SECURITY_SHEET_FIELD}
            />
          </div>
          <PasswordField
            id="profile-email-password"
            label={copy.email.currentPassword}
            value={emailPassword}
            onChange={setEmailPassword}
            autoComplete="current-password"
            placeholder={copy.password.currentPlaceholder}
            showLabel={copy.password.show}
            hideLabel={copy.password.hide}
          />
          {twoFactorEnabled ? (
            <div className="space-y-2">
              <Label htmlFor="profile-email-totp">
                {copy.twoFactor.totpStepUp}
              </Label>
              <Input
                id="profile-email-totp"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={emailTotp}
                onChange={(e) => setEmailTotp(e.target.value)}
                className={SECURITY_SHEET_FIELD}
                maxLength={6}
              />
            </div>
          ) : null}
          {!profile.hasPassword ? (
            <p className="captain-type-meta text-muted-foreground">
              {copy.email.needPassword}
            </p>
          ) : null}
        </BudgetSheetBody>
        <BudgetSheetFooter>
          <SecuritySheetActions
            cancelLabel={copy.common.cancel}
            onCancel={() => setEmailSheetOpen(false)}
            submitLabel={savingEmail ? copy.common.updating : copy.email.update}
            onSubmit={() => void saveEmail()}
            disabled={
              !profile.hasPassword ||
              !emailDirty ||
              !emailPassword ||
              savingEmail ||
              (twoFactorEnabled && emailTotp.trim().length < 6)
            }
          />
        </BudgetSheetFooter>
      </BudgetSheet>

      <BudgetSheet
        open={passwordSheetOpen}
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
    </CaptainMotionStagger>
  );
}
