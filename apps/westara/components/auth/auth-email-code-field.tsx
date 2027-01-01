"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import { StageButton } from "@/components/auth/auth-stage-controls";
import { Input } from "@/components/ui/input";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  EMAIL_CODE_LENGTH,
  emailCodeDigits,
} from "@/lib/auth/email-code-shared";

type AuthEmailCodeFieldProps = {
  email: string;
  callbackUrl: string;
  signup?: string;
  /**
   * The field opened under an address already on screen: type right away, say
   * what was sent, and keep the main button where the card had it.
   */
  onCard?: boolean;
};

/**
 * The code from the sign-in letter. The last digit sends it, so there is no
 * button to look for. Shown for every address, with or without an account.
 */
export function AuthEmailCodeField({
  email,
  callbackUrl,
  signup,
  onCard = false,
}: AuthEmailCodeFieldProps) {
  const t = useTranslations("auth.stage.inbox");
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (onCard) inputRef.current?.focus({ preventScroll: true });
  }, [onCard]);

  async function submit(value: string) {
    if (checking || value.length !== EMAIL_CODE_LENGTH) return;
    setError(null);
    setChecking(true);
    try {
      const { url } = await captainFetchJson<{ url: string }>(
        "/api/auth/email-code",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, code: value, callbackUrl, signup }),
        },
      );
      // Stays in "checking" until the next page is there.
      window.location.assign(url);
    } catch (err) {
      const status = err instanceof CaptainFetchError ? err.status : 0;
      setError(
        status === 429
          ? t("codeBlocked")
          : status === 400
            ? t("codeInvalid")
            : t("codeFailed"),
      );
      setChecking(false);
      // The next digits typed or pasted replace the wrong ones.
      inputRef.current?.select();
    }
  }

  return (
    <form
      className="auth-field auth-stage__code"
      noValidate
      aria-busy={checking}
      onSubmit={(event) => {
        event.preventDefault();
        void submit(code);
      }}
    >
      <label htmlFor="auth-email-code">{t("codeLabel")}</label>
      <Input
        ref={inputRef}
        id="auth-email-code"
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        enterKeyHint="go"
        value={code}
        readOnly={checking}
        onChange={(event) => {
          const digits = emailCodeDigits(event.target.value);
          setCode(digits);
          setError(null);
          if (digits !== code) void submit(digits);
        }}
        className="auth-conversion-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={
          error
            ? "auth-email-code-error"
            : onCard
              ? "auth-email-code-sent"
              : undefined
        }
      />
      <AuthFieldError id="auth-email-code-error">{error}</AuthFieldError>
      {onCard ? (
        <p
          id="auth-email-code-sent"
          className="auth-stage__fine auth-stage__fine--tight"
        >
          {t("sent")}
        </p>
      ) : null}
      <span role="status" className="auth-stage__fine auth-stage__fine--tight">
        {checking ? t("codeChecking") : null}
      </span>
      {onCard ? (
        <StageButton
          type="submit"
          busy={checking}
          disabled={code.length !== EMAIL_CODE_LENGTH}
        >
          {t("codeContinue")}
        </StageButton>
      ) : null}
    </form>
  );
}
