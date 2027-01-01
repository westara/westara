"use client";

import { Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetFooterSplit,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { ProfileSettingsRow } from "@/components/captain/profile-section-card";
import {
  PasswordField,
  SECURITY_SHEET_FIELD,
} from "@/components/captain/settings/security-password-field";
import {
  SecurityAction,
  SecurityRow,
} from "@/components/captain/settings/security-row";
import {
  needsSignInAgain,
  SignInAgainDialog,
} from "@/components/captain/settings/sign-in-again-dialog";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCaptainErrorToast,
  useLocalizeCaptainError,
} from "@/hooks/use-captain-error-toast";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { formatMessage } from "@/lib/i18n/message-format";
import { withBusy } from "@/lib/react/with-busy-shared";

export type EmailChangeSettings = {
  /** Hosted: the new address is confirmed by a link first. */
  byLink: boolean;
  pendingEmail: string | null;
  recentSignIn: boolean;
};

const FORM_ID = "email-change-form";

const FIELD_BY_CODE: Record<string, "email" | "password"> = {
  INVALID_CURRENT_PASSWORD: "password",
  EMAIL_EXISTS: "email",
  EMAIL_UNCHANGED: "email",
  INVALID_EMAIL: "email",
};

/** The sign-in address, and the change that waits for its link. */
export function SignInEmailSettings({
  email,
  verified,
  hasPassword,
  twoFactorEnabled,
  change,
  canConfirm,
}: {
  email: string;
  verified: boolean;
  hasPassword: boolean;
  twoFactorEnabled: boolean;
  change: EmailChangeSettings;
  /** A passkey may stand in for a new sign-in. */
  canConfirm: boolean;
}) {
  const { byLink, pendingEmail, recentSignIn } = change;
  const router = useRouter();
  const profileCopy = useProfileCopy();
  const { email: copy, toasts } = profileCopy;
  const localizeError = useLocalizeCaptainError();
  const { toastCaptainError } = useCaptainErrorToast();
  const [open, setOpen] = useState(false);
  /** What waits until the person has shown that it is them. */
  const [waiting, setWaiting] = useState<"form" | "request" | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {},
  );
  const [busy, setBusy] = useState(false);

  // The link usually opens in another tab. Back here, show what is true now.
  useEffect(() => {
    if (!pendingEmail) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [pendingEmail, router]);

  function openSheet() {
    if (byLink && !hasPassword && !recentSignIn) {
      setWaiting("form");
      return;
    }
    openForm();
  }

  function openForm() {
    setNewEmail("");
    setPassword("");
    setTotp("");
    setErrors({});
    setOpen(true);
  }

  function explain(error: unknown) {
    const code = error instanceof CaptainFetchError ? (error.code ?? "") : "";
    if (needsSignInAgain(error)) {
      setOpen(false);
      setWaiting("request");
      return;
    }
    if (code === "EMAIL_CHANGE_NOT_FOUND") {
      // Confirmed or expired meanwhile.
      router.refresh();
      return;
    }
    const field = FIELD_BY_CODE[code];
    if (field && error instanceof Error) {
      setErrors({ [field]: localizeError(error.message, code) });
      return;
    }
    toastCaptainError(toasts.emailUpdateFailed, error);
  }

  /** Where it went stands in the row that waits. */
  function linkSent() {
    toast.success(toasts.emailLinkSent);
    router.refresh();
  }

  function confirmed() {
    if (waiting === "form") {
      openForm();
      return;
    }
    setOpen(true);
    void submit();
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy || !ready) return;
    setErrors({});
    await withBusy(setBusy, async () => {
      try {
        const result = await captainFetchJson<{ pendingEmail?: string }>(
          "/api/settings/email",
          {
            method: "PATCH",
            body: JSON.stringify({
              newEmail: newEmail.trim(),
              ...(hasPassword ? { currentPassword: password } : {}),
              ...(twoFactorEnabled ? { totpCode: totp.trim() } : {}),
            }),
          },
        );
        setOpen(false);
        if (result.pendingEmail) {
          linkSent();
          return;
        }
        toast.success(toasts.emailUpdated, {
          description: toasts.emailUpdatedDesc,
        });
        router.refresh();
      } catch (error) {
        explain(error);
      }
    });
  }

  async function changePending(method: "POST" | "DELETE") {
    if (busy) return;
    await withBusy(setBusy, async () => {
      try {
        const result = await captainFetchJson<{ pendingEmail?: string }>(
          "/api/settings/email/pending",
          { method },
        );
        if (result.pendingEmail) {
          linkSent();
          return;
        }
        toast.success(toasts.emailChangeCancelled);
        router.refresh();
      } catch (error) {
        explain(error);
      }
    });
  }

  const needsPassword = !byLink && !hasPassword;
  const ready =
    Boolean(newEmail.trim()) &&
    !needsPassword &&
    (!hasPassword || Boolean(password)) &&
    (!twoFactorEnabled || totp.trim().length >= 6);

  return (
    <>
      <SecurityRow
        icon={<Mail />}
        title={copy.current}
        badge={
          <CaptainStatusPill
            tone={verified ? "ok" : "warn"}
            label={
              verified
                ? profileCopy.identity.emailVerified
                : profileCopy.identity.emailUnverified
            }
            compact
          />
        }
        detail={<span title={email}>{email}</span>}
        long
        action={
          <SecurityAction
            aria-label={`${copy.expand}: ${copy.current}`}
            onClick={openSheet}
          >
            {copy.expand}
          </SecurityAction>
        }
      />
      {pendingEmail ? (
        <ProfileSettingsRow
          label={copy.new}
          description={formatMessage(copy.pending, { email: pendingEmail })}
          layout="stack"
        >
          <div
            className="flex flex-wrap items-center gap-2"
            data-testid="pending-email-change"
          >
            <SecurityAction
              disabled={busy}
              onClick={() => void changePending("POST")}
            >
              {copy.resend}
            </SecurityAction>
            <SecurityAction
              disabled={busy}
              onClick={() => void changePending("DELETE")}
            >
              {copy.cancelChange}
            </SecurityAction>
          </div>
        </ProfileSettingsRow>
      ) : null}

      <BudgetSheet open={open} onOpenChange={setOpen} dismiss="drag" fit>
        <BudgetSheetHeader
          title={copy.title}
          subtitle={byLink ? copy.linkDescription : copy.description}
        />
        <BudgetSheetBody className="flex-none">
          <form
            id={FORM_ID}
            className="space-y-5"
            noValidate
            onSubmit={(event) => void submit(event)}
          >
            <div className="space-y-2">
              <Label htmlFor="profile-new-email">{copy.new}</Label>
              <Input
                id="profile-new-email"
                name="email"
                type="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                autoComplete="email"
                spellCheck={false}
                placeholder={copy.newPlaceholder}
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={
                  errors.email ? "profile-new-email-error" : undefined
                }
                className={SECURITY_SHEET_FIELD}
              />
              {errors.email ? (
                <p
                  id="profile-new-email-error"
                  role="alert"
                  className="captain-type-meta text-destructive"
                >
                  {errors.email}
                </p>
              ) : null}
            </div>
            {hasPassword ? (
              <PasswordField
                id="profile-email-password"
                label={copy.currentPassword}
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
                placeholder={profileCopy.password.currentPlaceholder}
                showLabel={profileCopy.password.show}
                hideLabel={profileCopy.password.hide}
                error={errors.password}
              />
            ) : null}
            {twoFactorEnabled ? (
              <div className="space-y-2">
                <Label htmlFor="profile-email-totp">
                  {profileCopy.twoFactor.totpStepUp}
                </Label>
                <Input
                  id="profile-email-totp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={totp}
                  onChange={(event) => setTotp(event.target.value)}
                  className={SECURITY_SHEET_FIELD}
                  maxLength={6}
                />
              </div>
            ) : null}
            {needsPassword ? (
              <p className="captain-type-meta text-muted-foreground">
                {copy.needPassword}
              </p>
            ) : null}
          </form>
        </BudgetSheetBody>
        <BudgetSheetFooter>
          <BudgetSheetFooterSplit
            formId={FORM_ID}
            cancelLabel={profileCopy.common.cancel}
            onCancel={() => setOpen(false)}
            submitLabel={byLink ? copy.sendLink : copy.update}
            saving={busy}
            submitDisabled={!ready}
          />
        </BudgetSheetFooter>
      </BudgetSheet>

      <SignInAgainDialog
        open={waiting !== null}
        onOpenChange={(next) => {
          if (!next) setWaiting(null);
        }}
        canConfirm={canConfirm}
        onConfirmed={confirmed}
      />
    </>
  );
}
