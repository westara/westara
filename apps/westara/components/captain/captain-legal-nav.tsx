"use client";

import { useTranslations } from "next-intl";

import { useAppLegalPageHrefs } from "@/hooks/use-app-legal-hrefs";
import { useShowsWestaraLegal } from "@/hooks/use-deployment";
import {
  isOssSourceLinkEnabled,
  WESTARA_SOURCE_CODE_URL,
} from "@/lib/captain/legal/legal-footer-labels-shared";
import { cn } from "@/lib/utils";

type CaptainLegalNavProps = {
  className?: string;
  linkClassName?: string;
};

const LINK_CLASS = cn(
  "captain-focus-ring captain-type-meta inline-flex min-h-11 items-center rounded-sm px-1",
  "text-muted-foreground underline-offset-2 hover:text-foreground hover:underline",
  "md:min-h-10",
);

/**
 * Datenschutz + Impressum for the signed-in shell.
 * Marketing legal pages open in a new tab, same as the rest of the app.
 * Used in the phone account sheet (above Sign out) and the phone nav-drawer
 * footer. The desktop account menu renders the same two links as menu items.
 * Hosted app only: a self-hosted install has another operator.
 */
export function CaptainLegalNav({
  className,
  linkClassName,
}: CaptainLegalNavProps) {
  const t = useTranslations("nav.legalFooter");
  const tAbout = useTranslations("nav.userMenu.about");
  const { privacyHref, imprintHref, termsHref } = useAppLegalPageHrefs();
  const showsLegal = useShowsWestaraLegal();
  if (!showsLegal) return null;

  const links = [
    {
      href: privacyHref,
      label: t("privacy"),
      testId: "captain-legal-privacy",
    },
    {
      href: imprintHref,
      label: t("imprint"),
      testId: "captain-legal-imprint",
    },
    {
      href: termsHref,
      label: tAbout("terms"),
      testId: "captain-legal-terms",
    },
    ...(isOssSourceLinkEnabled()
      ? [
          {
            href: WESTARA_SOURCE_CODE_URL,
            label: t("sourceCode"),
            testId: "captain-legal-source-code",
          },
        ]
      : []),
  ] as const;

  const linkClass = cn(LINK_CLASS, linkClassName);

  return (
    <nav
      aria-label={t("navAria")}
      data-testid="captain-legal-nav"
      className={className}
    >
      <ul className="m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-0 p-0">
        {links.map((link) => (
          <li key={link.testId}>
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
              data-testid={link.testId}
            >
              {link.label}
              <span className="sr-only"> ({t("opensInNewTab")})</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
