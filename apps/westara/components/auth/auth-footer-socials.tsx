"use client";

import { useLocale } from "next-intl";

import { useShowsWestaraLegal } from "@/hooks/use-deployment";
import { type CaptainLocale, normalizeCaptainLocale } from "@/lib/i18n/config";

/**
 * Westara's social accounts under the app footer's brand line, the same icon
 * links as the westara.io footer (marketing-web start-socials.tsx).
 * Instagram added next to X.
 */
const SOCIAL_LINKS = [
  { id: "x", network: "X", href: "https://x.com/westara_io" },
  {
    id: "linkedin",
    network: "LinkedIn",
    href: "https://www.linkedin.com/company/westara",
  },
  {
    id: "instagram",
    network: "Instagram",
    href: "https://www.instagram.com/westara_io/",
  },
] as const;

/** Same wording as the marketing footer's socialLabel, per locale. */
const SOCIAL_LABEL: Record<CaptainLocale, string> = {
  en: "Westara on {network}",
  de: "Westara auf {network}",
  es: "Westara en {network}",
  fr: "Westara sur {network}",
  it: "Westara su {network}",
  pt: "Westara no {network}",
  nl: "Westara op {network}",
  da: "Westara på {network}",
  pl: "Westara na {network}",
  el: "Η Westara στο {network}",
  ru: "Westara в {network}",
};

const ICONS: Record<(typeof SOCIAL_LINKS)[number]["id"], React.ReactNode> = {
  x: (
    <path
      fill="currentColor"
      d="M17.8 3h3.1l-6.8 7.7 8 10.3h-6.3l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.7 3h6.4l4.4 5.9zm-1.1 16.2h1.7L7.4 4.7H5.6z"
    />
  ),
  linkedin: (
    <path
      fill="currentColor"
      d="M4.5 3A1.5 1.5 0 0 0 3 4.5v15A1.5 1.5 0 0 0 4.5 21h15a1.5 1.5 0 0 0 1.5-1.5v-15A1.5 1.5 0 0 0 19.5 3zm2.8 4a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zM5.9 11.2h2.8V18H5.9zm4.6 0h2.7v.9c.4-.6 1.2-1.1 2.4-1.1 2.3 0 2.9 1.5 2.9 3.5V18h-2.8v-3.1c0-.9-.2-1.7-1.2-1.7s-1.3.7-1.3 1.7V18h-2.7z"
    />
  ),
  instagram: (
    <>
      <rect
        x="3.5"
        y="3.5"
        width="17"
        height="17"
        rx="5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle
        cx="12"
        cy="12"
        r="4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" />
    </>
  ),
};

/**
 * Icon links for X, LinkedIn and Instagram. A self-hosted install is not run
 * by Westara, so it shows none of Westara's accounts.
 */
export function AuthFooterSocials() {
  const locale = normalizeCaptainLocale(useLocale()) ?? "en";
  const showsWestara = useShowsWestaraLegal();
  if (!showsWestara) return null;
  return (
    <ul className="marketing-site-footer-socials">
      {SOCIAL_LINKS.map((link) => {
        const icon = (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {ICONS[link.id]}
          </svg>
        );
        return (
          <li key={link.id}>
            <a
              href={link.href}
              aria-label={SOCIAL_LABEL[locale].replace(
                "{network}",
                link.network,
              )}
              target="_blank"
              rel={
                link.id === "instagram" ? "me noopener" : "noopener noreferrer"
              }
            >
              {icon}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
