"use client";

import Link from "next/link";

import { AuthFlowUtilities } from "@/components/auth/auth-flow-shell";
import { MarketingTrustLine } from "@/components/auth/landing/marketing-trust-line";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { AUTH_PRIVACY_VAULT_HELP_HREF } from "@/lib/captain/auth/auth-marketing-shared";
import { promoteFunnelLocaleToProductUi } from "@/lib/i18n/locale-preference-client";

type ConfirmSignInScreenProps = {
  email?: string;
  signInHref?: string | null;
};

export function ConfirmSignInScreen({
  email,
  signInHref,
}: ConfirmSignInScreenProps) {
  const auth = useAuthCopy();
  const copy = auth.confirmSignIn;
  const isValid = Boolean(email && signInHref);

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background p-6">
      <AuthFlowUtilities className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-20 sm:right-6" />

      <Card className="w-full max-w-md border-border/80">
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isValid && email && signInHref ? (
            <>
              <p className="text-sm text-muted-foreground">
                {copy.signingInAs(email)}
              </p>
              <Button
                className="captain-touch w-full"
                render={
                  <a
                    href={signInHref}
                    onClick={() => {
                      promoteFunnelLocaleToProductUi();
                    }}
                  />
                }
              >
                {copy.complete}
              </Button>
            </>
          ) : (
            <p className="text-sm text-destructive" role="alert">
              {copy.invalidLink}
            </p>
          )}
          <Button
            variant="outline"
            className="w-full"
            render={<Link href="/login" />}
          >
            {copy.backToLogin}
          </Button>
          {auth.marketingBrand.trustStrip?.trim() ? (
            <div className="flex justify-center pt-1">
              <MarketingTrustLine
                density="footer"
                centered
                href={AUTH_PRIVACY_VAULT_HELP_HREF}
              >
                {auth.marketingBrand.trustStrip}
              </MarketingTrustLine>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
