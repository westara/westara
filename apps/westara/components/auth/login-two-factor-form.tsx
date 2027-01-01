"use client";

import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useState } from "react";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import { AuthStageHeader } from "@/components/auth/auth-stage";
import { StageButton } from "@/components/auth/auth-stage-controls";
import { Input } from "@/components/ui/input";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { safeAuthCallbackPath } from "@/lib/auth/auth-callback-shared";
import { signOutCaptain } from "@/lib/auth/sign-out-client";
import { completeCaptainTwoFactorSessionAndNavigate } from "@/lib/auth/two-factor-session-client";
import { withBusy } from "@/lib/react/with-busy-shared";

export function LoginTwoFactorForm() {
  const auth = useAuthCopy();
  const copy = auth.login.twoFactor;
  const searchParams = useSearchParams();
  const callbackUrl = safeAuthCallbackPath(searchParams.get("callbackUrl"));
  const { update } = useSession();

  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    await withBusy(setSubmitting, async () => {
      try {
        const data = await captainFetchJson<{ twoFactorGrant: string }>(
          "/api/two-factor/verify",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              code: code.trim(),
              recovery: useRecovery,
            }),
          },
        );
        const ok = await completeCaptainTwoFactorSessionAndNavigate({
          update,
          callbackUrl,
          twoFactorGrant: data.twoFactorGrant,
          onError: (message) => setError(message),
        });
        if (!ok) return;
      } catch (err) {
        if (
          err instanceof CaptainFetchError &&
          (err.code === "RATE_LIMITED" || err.status === 429)
        ) {
          setError(err.message.trim() || copy.rateLimited);
          return;
        }
        setError(copy.invalid);
      }
    });
  }

  return (
    <>
      <AuthStageHeader
        title={useRecovery ? copy.recoveryTitle : copy.title}
        sub={useRecovery ? copy.recoverySubtitle : copy.subtitle}
      />
      <div className="auth-stage__body">
        <form
          onSubmit={(e) => void onSubmit(e)}
          className="auth-stage__stack"
          noValidate
        >
          <div className="auth-field">
            <label htmlFor="login-two-factor-code">
              {useRecovery ? copy.recoveryLabel : copy.codeLabel}
            </label>
            <Input
              id="login-two-factor-code"
              autoComplete={useRecovery ? "off" : "one-time-code"}
              inputMode={useRecovery ? "text" : "numeric"}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="auth-conversion-input"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "login-two-factor-error" : undefined}
              autoFocus
            />
            <AuthFieldError id="login-two-factor-error">{error}</AuthFieldError>
          </div>
          <StageButton
            type="submit"
            busy={submitting}
            disabled={code.trim().length < 6}
          >
            {copy.submit}
          </StageButton>
        </form>
        <div className="auth-stage__links">
          <button
            type="button"
            className="auth-link"
            onClick={() => {
              setUseRecovery((value) => !value);
              setCode("");
              setError(null);
            }}
          >
            {useRecovery ? copy.useTotp : copy.useRecovery}
          </button>
          <button
            type="button"
            className="auth-link"
            onClick={() => void signOutCaptain()}
          >
            {copy.signOut}
          </button>
        </div>
      </div>
    </>
  );
}
