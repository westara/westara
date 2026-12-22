"use client";

import { Loader2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useState } from "react";

import { AuthConversionFormHeader } from "@/components/auth/auth-conversion-form-header";
import { AuthFieldError } from "@/components/auth/auth-field-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { safeAuthCallbackPath } from "@/lib/auth/auth-callback-shared";
import { signOutCaptain } from "@/lib/auth/sign-out-client";
import { completeCaptainTwoFactorSessionAndNavigate } from "@/lib/auth/two-factor-session-client";
import { AUTH_TEXT_LINK_BUTTON_MUTED_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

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
    <div className="space-y-6">
      <AuthConversionFormHeader
        title={useRecovery ? copy.recoveryTitle : copy.title}
        subtitle={useRecovery ? copy.recoverySubtitle : copy.subtitle}
      />
      <form onSubmit={(e) => void onSubmit(e)} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="login-two-factor-code">
            {useRecovery ? copy.recoveryLabel : copy.codeLabel}
          </Label>
          <Input
            id="login-two-factor-code"
            autoComplete={useRecovery ? "off" : "one-time-code"}
            inputMode={useRecovery ? "text" : "numeric"}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="auth-conversion-input"
            autoFocus
          />
          <AuthFieldError>{error}</AuthFieldError>
        </div>
        <Button
          type="submit"
          disabled={submitting || code.trim().length < 6}
          className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
        >
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {copy.submitting}
            </>
          ) : (
            copy.submit
          )}
        </Button>
        <button
          type="button"
          className={AUTH_TEXT_LINK_BUTTON_MUTED_CLASS}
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
          className={AUTH_TEXT_LINK_BUTTON_MUTED_CLASS}
          onClick={() => void signOutCaptain()}
        >
          {copy.signOut}
        </button>
      </form>
    </div>
  );
}
