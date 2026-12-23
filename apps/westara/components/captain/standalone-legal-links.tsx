import {
  isOssSourceLinkEnabled,
  LEGAL_FOOTER_LABELS,
  WESTARA_SOURCE_CODE_URL,
} from "@/lib/captain/legal/legal-footer-labels-shared";
import { getClientLegalHrefsWithHandoff } from "@/lib/deployment/legal-hrefs-client";
import { type CaptainLocale, normalizeCaptainLocale } from "@/lib/i18n/config";

type StandaloneLegalLinksProps = {
  /** UI locale; omit to show the German and English labels side by side. */
  locale?: string | null;
  className?: string;
};

const ROOT_CLASS = "standalone-legal-links";

/**
 * Plain CSS, not Tailwind: global-error replaces the root layout and ships
 * without globals.css. Colors fall back to the bare dark global-error palette;
 * inside the app, --muted-foreground / --foreground follow the theme.
 */
const CSS = `
.${ROOT_CLASS}--below{margin-top:1.5rem}
html:not([data-captain-consent="stored"]) .${ROOT_CLASS}--consent-clear{padding-bottom:16rem}
.${ROOT_CLASS} ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:0 0.75rem}
.${ROOT_CLASS} a{display:inline-flex;align-items:center;min-height:2.75rem;padding:0 0.25rem;border-radius:2px;font-size:0.75rem;line-height:1.25rem;color:var(--muted-foreground,#a1a1aa);text-underline-offset:2px}
.${ROOT_CLASS} a:hover{color:var(--foreground,#fafafa);text-decoration:underline}
.${ROOT_CLASS} a:focus-visible{outline:2px solid var(--captain-gold-dim,#b8973f);outline-offset:2px}
.${ROOT_CLASS} .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
`;

const BILINGUAL: readonly CaptainLocale[] = ["de", "en"];

function joinDistinct(values: readonly string[]): string {
  return [...new Set(values)].join(" · ");
}

/**
 * Datenschutz + Impressum as visible text links for pages outside the captain
 * shell (404, global-error, ops). No hooks or providers, so it also renders
 * inside global-error. Marketing legal pages open in a new tab, as in the shell.
 */
export function StandaloneLegalLinks({
  locale,
  className,
}: StandaloneLegalLinksProps) {
  const fixed = normalizeCaptainLocale(locale);
  const codes = fixed ? [fixed] : BILINGUAL;
  const labels = codes.map((code) => LEGAL_FOOTER_LABELS[code]);
  // Bilingual fallback links to the German legal pages (legal home language).
  const { privacyHref, imprintHref } = getClientLegalHrefsWithHandoff({
    locale: fixed ?? "de",
  });
  const links = [
    {
      href: privacyHref,
      label: joinDistinct(labels.map((l) => l.privacy)),
      testId: "standalone-legal-privacy",
    },
    {
      href: imprintHref,
      label: joinDistinct(labels.map((l) => l.imprint)),
      testId: "standalone-legal-imprint",
    },
    ...(isOssSourceLinkEnabled()
      ? [
          {
            href: WESTARA_SOURCE_CODE_URL,
            label: joinDistinct(labels.map((l) => l.sourceCode)),
            testId: "standalone-legal-source-code",
          },
        ]
      : []),
  ] as const;

  return (
    <div
      className={className ? `${ROOT_CLASS} ${className}` : ROOT_CLASS}
      data-testid="standalone-legal-links"
    >
      <style>{CSS}</style>
      <nav
        aria-label={joinDistinct(labels.map((l) => l.navAria))}
        lang={fixed ?? undefined}
        data-testid="standalone-legal-nav"
      >
        <ul>
          {links.map((link) => (
            <li key={link.testId}>
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={link.testId}
              >
                {link.label}
                <span className="sr-only">
                  {" "}
                  ({joinDistinct(labels.map((l) => l.opensInNewTab))})
                </span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
