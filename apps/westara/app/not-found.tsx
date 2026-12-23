import Link from "next/link";
import { getLocale } from "next-intl/server";

import { CaptainMark } from "@/components/captain/captain-mark";
import { SplashAbort } from "@/components/captain/splash-b";
import { StandaloneLegalLinks } from "@/components/captain/standalone-legal-links";
import { Button } from "@/components/ui/button";
import { isSovereign } from "@/lib/deployment/mode";

export default async function NotFound() {
  const locale = await getLocale();
  return (
    <div className="fleet-atmosphere flex min-h-dvh flex-col items-center px-6 py-16 text-center">
      <div className="flex flex-1 flex-col items-center justify-center">
        <SplashAbort />
        <CaptainMark size={56} framed className="rounded-2xl" />
        <p className="mt-6 font-cta text-[10px] font-semibold uppercase tracking-[0.24em] text-[var(--captain-gold-dim)]">
          Not found
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-captain-display)] text-3xl font-semibold tracking-tight">
          Page not found
        </h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          This page is not available. Return to Overview or open Help for
          navigation tips.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button
            variant="gold"
            className="captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
            render={<Link href="/bridge" />}
          >
            Overview
          </Button>
          <Button variant="outline" render={<Link href="/help" />}>
            Help &amp; FAQ
          </Button>
        </div>
        {isSovereign() ? null : (
          <StandaloneLegalLinks locale={locale} className="mt-10" />
        )}
      </div>
    </div>
  );
}
