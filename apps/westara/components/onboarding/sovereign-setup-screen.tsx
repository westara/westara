"use client";

import { Loader2, Shield } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import {
  AuthAlert,
  AuthFlowShell,
  AuthFormCard,
} from "@/components/auth/auth-flow-shell";
import { AuthMarketingPanel } from "@/components/auth/auth-marketing-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  navigateAfterCredentialsSignIn,
  signInWithCredentials,
} from "@/lib/auth/auth-credentials-signin-client";
import { withBusy } from "@/lib/react/with-busy-shared";

export function SovereignSetupScreen() {
  const router = useRouter();
  const auth = useAuthCopy();
  const setup = auth.sovereignSetup;
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const setupSchema = z.object({
    displayName: z.string().trim().min(1).max(80),
    email: z.string().email(),
    password: z.string().min(10).max(128),
  });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsed = setupSchema.safeParse({ displayName, email, password });
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ?? setup.errors.invalidInput,
      );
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

  return (
    <AuthFlowShell
      accent="sovereign"
      marketing={
        <AuthMarketingPanel
          badge={setup.marketing.badge}
          subtitle={setup.marketing.subtitle}
          bullets={setup.marketing.bullets.map((text) => ({ text }))}
        />
      }
    >
      <AuthFormCard accent="sovereign">
        {/* Mode-safe amber chip — amber-200 alone washes out on light surfaces */}
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-600/25 bg-amber-500/10 px-3 py-1 text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/8 dark:text-amber-200/90">
          <Shield
            className="size-3.5 shrink-0 text-amber-700 dark:text-amber-400"
            aria-hidden
          />
          <span className="captain-type-label normal-case tracking-normal">
            {setup.eyebrow}
          </span>
        </div>
        <h2 className="font-[family-name:var(--font-captain-display)] text-xl font-semibold tracking-tight">
          {setup.title}
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{setup.subtitle}</p>

        {formError ? (
          <div className="mt-4">
            <AuthAlert>{formError}</AuthAlert>
          </div>
        ) : null}

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="setup-name">{setup.nameLabel}</Label>
            <Input
              id="setup-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={auth.form.namePlaceholder}
              className="captain-input captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10"
              autoComplete="name"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="setup-email">{auth.form.email}</Label>
            <Input
              id="setup-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={auth.form.emailPlaceholder}
              className="captain-input captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10"
              autoComplete="email"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="setup-password">{auth.form.password}</Label>
            <PasswordInput
              id="setup-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={auth.form.passwordMinPlaceholder}
              className="captain-input captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10"
              autoComplete="new-password"
              showLabel={auth.form.showPassword}
              hideLabel={auth.form.hidePassword}
            />
          </div>

          <Button
            variant="gold"
            type="submit"
            disabled={submitting}
            className="onboarding-primary-cta captain-touch captain-bg-gold captain-bg-gold-hover h-12 min-h-12 w-full font-semibold captain-text-on-gold sm:h-11 sm:min-h-11"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {setup.submitting}
              </>
            ) : (
              setup.submit
            )}
          </Button>
        </form>

        <p className="captain-type-meta mt-6 text-center text-muted-foreground">
          {setup.alreadySetUp}{" "}
          <Link
            href="/login"
            className="text-[var(--captain-gold)] underline-offset-2 hover:underline"
          >
            {auth.site.signIn}
          </Link>
        </p>
      </AuthFormCard>
    </AuthFlowShell>
  );
}
