"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { AuthFieldError } from "@/components/auth/auth-field-error";
import {
  AuthStage,
  AuthStageHeader,
  AuthStageNote,
} from "@/components/auth/auth-stage";
import {
  StageButton,
  StageEmailField,
} from "@/components/auth/auth-stage-controls";
import { LoginPasswordInput } from "@/components/auth/login-password-input";
import {
  PASSWORD_REQUIREMENTS_LIST_ID,
  PasswordRequirementsChecklist,
} from "@/components/auth/password-requirements-checklist";
import { Input } from "@/components/ui/input";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  CaptainFetchError,
  captainFetchJson,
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
import { isValidIanaTimezone } from "@/lib/captain/profile/timezone-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

const SETUP_CURRENCIES = ["EUR", "USD", "CHF", "GBP", "CAD", "BTC"] as const;
type SetupCurrency = (typeof SETUP_CURRENCIES)[number];

function detectBrowserTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidIanaTimezone(tz)) return tz;
  } catch {
    /* ignore */
  }
  return "Europe/Berlin";
}

type SovereignSetupScreenProps = {
  siteHomeHref?: string;
  privacyHref?: string;
  requiresSetupToken?: boolean;
};

export function SovereignSetupScreen({
  siteHomeHref,
  privacyHref,
  requiresSetupToken = false,
}: SovereignSetupScreenProps) {
  const router = useRouter();
  const auth = useAuthCopy();
  const setup = auth.sovereignSetup;
  const tSetup = useTranslations("auth.sovereignSetup");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [baseCurrency, setBaseCurrency] = useState<SetupCurrency>("EUR");
  const [setupToken, setSetupToken] = useState("");

  useEffect(() => {
    warmCredentialsCsrf();
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = auth.signUpSchema.safeParse({
      displayName,
      email: email.trim(),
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
      email: parsed.data.email,
    });
    if (unmet) {
      setFieldErrors({ password: auth.form.passwordReqs[unmet] });
      return;
    }

    if (confirmPassword !== parsed.data.password) {
      setFieldErrors({
        confirmPassword: tSetup("errors.passwordMismatch"),
      });
      return;
    }

    if (requiresSetupToken && !setupToken.trim()) {
      setFieldErrors({ setupToken: tSetup("errors.setupTokenRequired") });
      return;
    }

    await withBusy(setSubmitting, async () => {
      try {
        const data = await captainFetchJson<{
          redirectTo?: string;
        }>("/api/setup/sovereign", {
          method: "POST",
          body: JSON.stringify({
            ...parsed.data,
            baseCurrency,
            timezone: detectBrowserTimezone(),
            ...(requiresSetupToken ? { setupToken: setupToken.trim() } : {}),
          }),
        });

        const callbackUrl = data.redirectTo ?? "/bridge";
        const outcome = await signInWithCredentials({
          email: parsed.data.email.trim().toLowerCase(),
          password: parsed.data.password,
          callbackUrl,
          surface: "login",
        });

        if (!outcome.ok) {
          // Account exists after setup — land on login with a recoverable banner path.
          router.push("/login?setup=1");
          return;
        }

        navigateAfterCredentialsSignIn(callbackUrl);
      } catch (err) {
        if (err instanceof CaptainFetchError) {
          setFormError(err.message || setup.errors.setupFailed);
        } else {
          setFormError(setup.errors.setupFailed);
        }
      }
    });
  }

  const nameErrorId = fieldErrors.displayName ? "setup-name-error" : undefined;
  const confirmErrorId = fieldErrors.confirmPassword
    ? "setup-confirm-error"
    : undefined;
  const tokenErrorId = fieldErrors.setupToken ? "setup-token-error" : undefined;

  return (
    <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
      <AuthStageHeader title={setup.title} sub={setup.subtitle} />
      <div className="auth-stage__body">
        {formError ? (
          <AuthStageNote tone="error">{formError}</AuthStageNote>
        ) : null}

        <form
          onSubmit={(event) => void onSubmit(event)}
          className="auth-stage__stack"
          noValidate
        >
          <div className="auth-field">
            <label htmlFor="setup-name">{setup.nameLabel}</label>
            <Input
              id="setup-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={auth.form.namePlaceholder}
              className="auth-conversion-input"
              autoComplete="name"
              aria-invalid={fieldErrors.displayName ? true : undefined}
              aria-describedby={nameErrorId}
            />
            <AuthFieldError id={nameErrorId}>
              {fieldErrors.displayName}
            </AuthFieldError>
          </div>

          <StageEmailField
            id="setup-email"
            value={email}
            onChange={setEmail}
            error={fieldErrors.email}
          />

          <LoginPasswordInput
            id="setup-password"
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
            email={email}
            ariaLabel={auth.form.passwordReqsAria}
            labels={auth.form.passwordReqs}
          />

          <div className="auth-field">
            <label htmlFor="setup-confirm-password">
              {tSetup("confirmPasswordLabel")}
            </label>
            <Input
              id="setup-confirm-password"
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="auth-conversion-input"
              autoComplete="new-password"
              aria-invalid={fieldErrors.confirmPassword ? true : undefined}
              aria-describedby={confirmErrorId}
            />
            <AuthFieldError id={confirmErrorId}>
              {fieldErrors.confirmPassword}
            </AuthFieldError>
          </div>

          <div className="auth-field">
            <label htmlFor="setup-currency">{tSetup("currencyLabel")}</label>
            <select
              id="setup-currency"
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value as SetupCurrency)}
              className="auth-conversion-input h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {SETUP_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>

          {requiresSetupToken ? (
            <div className="auth-field">
              <label htmlFor="setup-token">{tSetup("setupTokenLabel")}</label>
              <Input
                id="setup-token"
                value={setupToken}
                onChange={(e) => setSetupToken(e.target.value)}
                className="auth-conversion-input"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={fieldErrors.setupToken ? true : undefined}
                aria-describedby={tokenErrorId}
              />
              <AuthFieldError id={tokenErrorId}>
                {fieldErrors.setupToken}
              </AuthFieldError>
            </div>
          ) : null}

          <StageButton
            type="submit"
            busy={submitting}
            disabled={
              password.length > 0 &&
              !passwordRequirementsAllMet(password, { email })
            }
          >
            {submitting ? setup.submitting : setup.submit}
          </StageButton>
        </form>

        <p className="auth-stage__switch">
          {setup.alreadySetUp}{" "}
          <Link href="/login" className="auth-link">
            {auth.site.signIn}
          </Link>
        </p>
      </div>
    </AuthStage>
  );
}
