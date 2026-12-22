import { Anchor, Shield, Sparkles } from "lucide-react";
import Link from "next/link";

import { BridgeMarketingPreview } from "@/components/auth/bridge-marketing-preview";
import { GrokPrivacyDisclosure } from "@/components/auth/grok-privacy-disclosure";
import { MarketingTrustLine } from "@/components/auth/landing/marketing-trust-line";
import { CaptainMark } from "@/components/captain/captain-mark";
import type { AuthMarketingBullet } from "@/hooks/use-auth-copy";
import { cn } from "@/lib/utils";

export type AuthMarketingBulletInput = string | AuthMarketingBullet;

function normalizeBullet(line: AuthMarketingBulletInput): AuthMarketingBullet {
  return typeof line === "string" ? { text: line } : line;
}

type AuthMarketingPanelProps = {
  badge?: string;
  title?: string;
  headline?: string;
  subtitle?: string;
  bullets?: readonly AuthMarketingBulletInput[];
  /** Compact line on mobile (below subtitle). */
  trustStrip?: string;
  /** Quiet footnote on tablet+ (below bullets). */
  trustFootnote?: string;
  trustFootnoteHref?: string;
  trustFootnoteLinkLabel?: string;
  /** Bridge screenshot on large screens. */
  showBridgePreview?: boolean;
  /** Compact Grok privacy accordion below trust footnote. */
  showGrokDisclosure?: boolean;
  /** Show logo + product title row (header chrome supplies brand on login/sign-up). */
  showBrandLockup?: boolean;
  variant?: "auth" | "embedded" | "login" | "signup";
};

export function AuthMarketingPanel({
  badge,
  title,
  headline,
  subtitle,
  bullets = [],
  trustStrip,
  trustFootnote,
  trustFootnoteHref,
  trustFootnoteLinkLabel,
  showBridgePreview = true,
  showGrokDisclosure = false,
  showBrandLockup,
  variant = "auth",
}: AuthMarketingPanelProps) {
  const isLogin = variant === "login";
  const isSignup = variant === "signup";
  const isEmbedded = variant === "embedded";
  const isSlimMarketing = isLogin || isSignup;

  const resolvedShowBrandLockup = showBrandLockup ?? !isSlimMarketing;
  const resolvedBullets = isSlimMarketing
    ? []
    : bullets.map((line) => normalizeBullet(line));
  const resolvedShowBridgePreview =
    showBridgePreview && !isSlimMarketing && !isEmbedded;
  const resolvedShowGrokDisclosure = showGrokDisclosure && !isSlimMarketing;
  const resolvedBadge = isLogin ? undefined : badge;

  const desktopTrust = trustFootnote?.trim() || trustStrip?.trim() || undefined;

  return (
    <section
      className={cn(
        "flex flex-col",
        variant === "auth" &&
          "flex-1 justify-center px-5 py-8 sm:px-6 sm:py-12 lg:px-12 lg:py-16",
      )}
    >
      <div
        className={cn(
          variant === "auth" ? "max-w-md" : "max-w-xl",
          isLogin && "max-w-lg",
        )}
      >
        {resolvedBadge ? (
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/8 px-3 py-1 text-xs font-medium uppercase tracking-[0.2em] text-[var(--captain-gold-dim)] sm:mb-8">
            <Sparkles className="size-3.5" aria-hidden />
            {resolvedBadge}
          </div>
        ) : null}

        {resolvedShowBrandLockup && title ? (
          <div className="flex items-center gap-3 sm:gap-4">
            <CaptainMark size={56} framed={false} priority />
            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              {title}
            </h1>
          </div>
        ) : null}

        {headline ? (
          <p
            className={cn(
              "font-semibold leading-snug tracking-tight text-foreground",
              isSlimMarketing
                ? "text-3xl sm:text-4xl"
                : "mt-4 text-xl sm:mt-5 sm:text-2xl",
              !resolvedShowBrandLockup && !resolvedBadge && "mt-0",
            )}
          >
            {headline}
          </p>
        ) : null}

        {subtitle ? (
          <p
            className={cn(
              "text-base leading-relaxed text-muted-foreground",
              headline ? "mt-2.5 sm:mt-3" : "mt-3 sm:mt-4",
            )}
          >
            {subtitle}
          </p>
        ) : null}

        {trustStrip?.trim() && !isSlimMarketing ? (
          <div className="mt-4 sm:hidden">
            <MarketingTrustLine density="auth" href="/welcome#privacy">
              {trustStrip}
            </MarketingTrustLine>
            {trustFootnoteHref && !resolvedShowGrokDisclosure ? (
              <Link
                href={trustFootnoteHref}
                className="mt-2 inline-block text-xs text-[var(--captain-gold)] underline-offset-2 hover:underline"
              >
                {trustFootnoteLinkLabel}
              </Link>
            ) : null}
          </div>
        ) : null}

        {resolvedBullets.length > 0 ? (
          <ul className="mt-6 hidden space-y-3.5 text-base leading-relaxed text-muted-foreground sm:mt-8 sm:block">
            {resolvedBullets.map((bullet) => {
              const Icon = bullet.secure ? Shield : Anchor;
              return (
                <li key={bullet.text} className="flex items-start gap-2.5">
                  <Icon
                    className={
                      bullet.secure
                        ? "mt-0.5 size-4 shrink-0 text-emerald-600/90 dark:text-emerald-400/90"
                        : "mt-0.5 size-4 shrink-0 text-[var(--captain-gold)]"
                    }
                    aria-hidden
                  />
                  <span>{bullet.text}</span>
                </li>
              );
            })}
          </ul>
        ) : null}

        {desktopTrust && !isSlimMarketing ? (
          <div className="mt-6 hidden sm:mt-8 sm:block">
            <MarketingTrustLine
              density="auth"
              href="/welcome#privacy"
              className="text-muted-foreground/80"
            >
              {desktopTrust}
            </MarketingTrustLine>
            {trustFootnoteHref && !resolvedShowGrokDisclosure ? (
              <Link
                href={trustFootnoteHref}
                className="mt-2 inline-block text-xs text-[var(--captain-gold)] underline-offset-2 hover:underline"
              >
                {trustFootnoteLinkLabel}
              </Link>
            ) : null}
          </div>
        ) : null}

        {isSlimMarketing && trustStrip?.trim() ? (
          <div className="mt-4">
            <MarketingTrustLine density="auth" href="/welcome#privacy">
              {trustStrip}
            </MarketingTrustLine>
          </div>
        ) : null}

        {resolvedShowGrokDisclosure ? (
          <div className="mt-5 hidden lg:mt-6 lg:block">
            <GrokPrivacyDisclosure />
          </div>
        ) : null}

        {resolvedShowBridgePreview ? (
          <div className="mt-8 hidden max-w-lg lg:block">
            <BridgeMarketingPreview />
          </div>
        ) : null}
      </div>
    </section>
  );
}
