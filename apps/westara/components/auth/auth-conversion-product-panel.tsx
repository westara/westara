"use client";

import { useAuthCopy } from "@/hooks/use-auth-copy";
import { cn } from "@/lib/utils";

type AuthConversionProductPanelProps = {
  /**
   * Login = return path. Sign-up (and verify) = first visit.
   * Both use a calm slogan panel — product mock lives on marketing www.
   */
  variant: "login" | "sign-up";
  className?: string;
};

/**
 * Desktop brand column — conversion surfaces.
 * Slogan only (eyebrow · headline · sub). Kranich + Westara live in chrome.
 */
export function AuthConversionProductPanel({
  variant,
  className,
}: AuthConversionProductPanelProps) {
  const { authConversion } = useAuthCopy();
  const brand =
    variant === "login"
      ? authConversion.loginBrand
      : authConversion.signUpBrand;

  return (
    <aside
      className={cn("auth-conversion-brand", className)}
      aria-label={brand.aria}
      data-auth-conversion-variant={variant}
    >
      <div className="auth-conversion-brand-inner auth-conversion-brand-inner--slogan">
        <p className="auth-conversion-brand-eyebrow">{brand.eyebrow}</p>
        <h2 className="auth-conversion-brand-headline">{brand.headline}</h2>
        <p className="auth-conversion-brand-sub">{brand.subtitle}</p>
      </div>
    </aside>
  );
}
