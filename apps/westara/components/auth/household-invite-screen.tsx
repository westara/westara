"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import {
  AuthInboxStep,
  EmailLinkCheck,
} from "@/components/auth/auth-inbox-step";
import {
  AuthStage,
  AuthStageHeader,
  AuthStageNote,
} from "@/components/auth/auth-stage";
import { StageButton } from "@/components/auth/auth-stage-controls";
import { LoginPasswordInput } from "@/components/auth/login-password-input";
import {
  PASSWORD_REQUIREMENTS_LIST_ID,
  PasswordRequirementsChecklist,
} from "@/components/auth/password-requirements-checklist";
import { Input } from "@/components/ui/input";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useLocalizeCaptainError } from "@/hooks/use-captain-error-toast";
import { useDeployment } from "@/hooks/use-deployment";
import { useEmailLink } from "@/hooks/use-email-link";
import {
  CaptainFetchError,
  captainFetchJson,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import {
  navigateAfterCredentialsSignIn,
  signInWithCredentials,
  warmCredentialsCsrf,
} from "@/lib/auth/auth-credentials-signin-client";
import {
  firstUnmetPasswordRequirement,
  passwordRequirementsAllMet,
} from "@/lib/auth/password";
import { signOutCaptain } from "@/lib/auth/sign-out-client";
import { invalidateHouseholdFilter } from "@/lib/household/household-filter-query-shared";
import {
  hasPendingInviteAccept,
  rememberInviteAccept,
  takeInviteAccept,
} from "@/lib/household/household-invite-accept-client";
import {
  householdInviteCallbackPath,
  householdInviteLoginHref,
} from "@/lib/household/household-invite-auth-shared";
import type { InviteRole } from "@/lib/household/roles-shared";
import { normalizeHouseholdRole } from "@/lib/household/roles-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type InvitePreview = {
  householdName: string;
  role: InviteRole;
  email: string;
  inviterName: string;
  expiresAt: string;
  expired: boolean;
};

type HouseholdInviteScreenProps = {
  siteHomeHref?: string;
  privacyHref?: string;
};

/**
 * Signed in with the invited address: one button joins.
 * Signed out on SaaS (or sovereign with email): mails a link to the invited
 * address, or lets them sign in with password.
 * Signed out on sovereign without email: creates a password account directly
 * for the invited email and accepts the invite in one flow.
 */
export function HouseholdInviteScreen({
  siteHomeHref,
  privacyHref,
}: HouseholdInviteScreenProps) {
  const auth = useAuthCopy();
  const t = useTranslations("auth.stage.login");
  const localizeError = useLocalizeCaptainError();
  const runtime = useDeployment();
  const invite = auth.householdInvite;
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const token = searchParams.get("token")?.trim() ?? "";
  const link = useEmailLink({ surface: "login" });

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(() => Boolean(token));
  const [accepting, setAccepting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!token) return;
    warmCredentialsCsrf();
    let cancelled = false;

    void (async () => {
      const result = await captainFetchResult<{
        preview?: InvitePreview;
        alreadyAccepted?: boolean;
      }>(`/api/household/invites/preview?token=${encodeURIComponent(token)}`);
      if (cancelled) return;
      if (result.ok && result.data?.alreadyAccepted) {
        takeInviteAccept(token);
        invalidateHouseholdFilter(queryClient);
        router.replace("/bridge");
        return;
      }
      const found = result.ok ? result.data?.preview : undefined;
      if (found) {
        setPreview(found);
        if (found.expired) setError(invite.errors.expired);
      } else {
        setError(invite.errors.notFound);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    invite.errors.expired,
    invite.errors.notFound,
    queryClient,
    router,
    token,
  ]);

  const acceptInvite = useCallback(async () => {
    setError(null);
    await withBusy(setAccepting, async () => {
      try {
        await captainFetchJson("/api/household/invites/accept", {
          method: "POST",
          body: JSON.stringify({ token }),
        });
        // The new household's members: every person filter re-reads.
        invalidateHouseholdFilter(queryClient);
        router.push("/bridge");
        // Stay busy until the app takes over.
        await new Promise(() => {});
      } catch (err) {
        // The API answers in English; the screen speaks the reader's language.
        const gone = err instanceof CaptainFetchError && err.status === 400;
        setError(gone ? invite.errors.notFound : invite.errors.acceptFailed);
      }
    });
  }, [
    invite.errors.acceptFailed,
    invite.errors.notFound,
    queryClient,
    router,
    token,
  ]);

  const signedInEmail = session?.user?.email?.trim().toLowerCase();
  const inviteEmail = preview?.email.trim().toLowerCase() ?? "";
  const live = Boolean(preview && !preview.expired);
  const emailMatches =
    status === "authenticated" && live && signedInEmail === inviteEmail;
  const emailMismatch =
    status === "authenticated" && live && signedInEmail !== inviteEmail;
  const waitingForMail = link.sent !== null;
  const directPasswordJoin =
    live &&
    status === "unauthenticated" &&
    runtime.mode === "sovereign" &&
    runtime.emailDeliveryConfigured === false;

  // Back from the mail in the browser where "accept" was pressed.
  // Also handles cross-device return when the invite was already accepted in
  // another browser (preview is gone, but idempotent POST /accept succeeds).
  const resumed = useRef(false);
  useEffect(() => {
    if (
      status !== "authenticated" ||
      loading ||
      waitingForMail ||
      resumed.current ||
      !token
    ) {
      return;
    }
    const canResume =
      emailMatches || (!preview && hasPendingInviteAccept(token));
    if (!canResume) return;
    resumed.current = true;
    if (takeInviteAccept(token)) queueMicrotask(() => void acceptInvite());
  }, [
    acceptInvite,
    emailMatches,
    loading,
    preview,
    status,
    token,
    waitingForMail,
  ]);

  async function acceptByMail() {
    rememberInviteAccept(token);
    await link.send({
      email: inviteEmail,
      callbackUrl: householdInviteCallbackPath(token),
    });
  }

  async function acceptByDirectPassword(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsed = auth.signUpSchema.safeParse({
      displayName,
      email: inviteEmail,
      password,
    });
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !errors[key]) errors[key] = issue.message;
      }
      setFieldErrors(errors);
      return;
    }

    const unmet = firstUnmetPasswordRequirement(parsed.data.password, {
      email: inviteEmail,
    });
    if (unmet) {
      setFieldErrors({ password: auth.form.passwordReqs[unmet] });
      return;
    }

    await withBusy(setAccepting, async () => {
      try {
        await captainFetchJson("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email: inviteEmail,
            password: parsed.data.password,
            displayName: parsed.data.displayName.trim(),
            householdInviteToken: token,
          }),
        });

        const callbackUrl = householdInviteCallbackPath(token);
        const outcome = await signInWithCredentials({
          email: inviteEmail,
          password: parsed.data.password,
          callbackUrl,
          surface: "login",
        });

        if (!outcome.ok) {
          setError(auth.authError(outcome.errorCode));
          return;
        }

        rememberInviteAccept(token);
        navigateAfterCredentialsSignIn(callbackUrl);
      } catch (err) {
        setError(
          err instanceof CaptainFetchError && err.message.trim()
            ? localizeError(err.message, err.code)
            : auth.errors.couldNotCreateAccount,
        );
      }
    });
  }

  if (waitingForMail) {
    return (
      <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
        <AuthInboxStep
          link={link}
          addressLocked
          continueTo={householdInviteCallbackPath(token)}
        />
      </AuthStage>
    );
  }

  if (loading || status === "loading") {
    return (
      <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
        <Loader2
          className="auth-stage__wait animate-spin"
          role="status"
          aria-label={invite.loadingAria}
        />
      </AuthStage>
    );
  }

  const displayError = !token
    ? invite.errors.missingToken
    : (error ?? link.error);
  const nameErrorId = fieldErrors.displayName ? "invite-name-error" : undefined;

  return (
    <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
      <AuthStageHeader
        title={invite.title}
        sub={
          preview
            ? invite.subtitleInvited(preview.inviterName, preview.householdName)
            : null
        }
      />
      {preview && live ? (
        <dl className="auth-stage__facts">
          <div>
            <dt>{invite.roleLabel}</dt>
            <dd>{invite.roleLabelFor(normalizeHouseholdRole(preview.role))}</dd>
          </div>
          <div>
            <dt>{auth.form.email}</dt>
            <dd>{preview.email}</dd>
          </div>
        </dl>
      ) : null}
      <div className="auth-stage__body">
        {displayError ? (
          <AuthStageNote tone="error">{displayError}</AuthStageNote>
        ) : null}
        {emailMismatch && preview ? (
          <AuthStageNote>{invite.emailMismatch(preview.email)}</AuthStageNote>
        ) : null}

        {emailMismatch ? (
          <StageButton
            busy={switching}
            onClick={() =>
              void withBusy(setSwitching, () =>
                signOutCaptain({
                  callbackUrl: householdInviteCallbackPath(token),
                }),
              )
            }
          >
            {invite.switchAccount}
          </StageButton>
        ) : directPasswordJoin ? (
          <form
            onSubmit={(event) => void acceptByDirectPassword(event)}
            className="auth-stage__stack"
            noValidate
          >
            <div className="auth-field">
              <label htmlFor="invite-name">{auth.form.displayName}</label>
              <Input
                id="invite-name"
                autoComplete="name"
                className="auth-conversion-input"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder={auth.form.namePlaceholder}
                aria-invalid={fieldErrors.displayName ? true : undefined}
                aria-describedby={nameErrorId}
              />
              <AuthFieldError id={nameErrorId}>
                {fieldErrors.displayName}
              </AuthFieldError>
            </div>
            <LoginPasswordInput
              id="invite-password"
              label={auth.form.password}
              value={password}
              onChange={setPassword}
              showPassword={showPassword}
              onToggleShowPassword={() => setShowPassword((v) => !v)}
              showLabel={auth.form.showPassword}
              hideLabel={auth.form.hidePassword}
              autoComplete="new-password"
              error={fieldErrors.password}
              describedBy={password ? PASSWORD_REQUIREMENTS_LIST_ID : undefined}
            />
            <PasswordRequirementsChecklist
              password={password}
              email={inviteEmail}
              ariaLabel={auth.form.passwordReqsAria}
              labels={auth.form.passwordReqs}
            />
            <StageButton
              type="submit"
              busy={accepting}
              disabled={
                password.length > 0 &&
                !passwordRequirementsAllMet(password, { email: inviteEmail })
              }
            >
              {invite.acceptInvite}
            </StageButton>
          </form>
        ) : live ? (
          <StageButton
            busy={accepting || link.sending}
            onClick={() =>
              void (emailMatches ? acceptInvite() : acceptByMail())
            }
          >
            {invite.acceptInvite}
          </StageButton>
        ) : (
          <Link
            href={signedInEmail ? "/bridge" : "/login"}
            className="auth-btn auth-btn--plain"
          >
            {signedInEmail ? invite.goToDashboard : auth.verifyEmail.backSignIn}
          </Link>
        )}

        {live && status === "unauthenticated" ? (
          <>
            {!directPasswordJoin ? <EmailLinkCheck link={link} /> : null}
            <p className="auth-stage__switch">
              <Link
                href={householdInviteLoginHref({ token, email: inviteEmail })}
                className="auth-link"
              >
                {directPasswordJoin
                  ? auth.login.alreadyHaveAccount
                  : t("usePassword")}
              </Link>
            </p>
          </>
        ) : null}
      </div>
    </AuthStage>
  );
}
