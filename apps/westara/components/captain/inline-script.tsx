"use client";

type CaptainInlineScriptProps = {
  html: string;
  id?: string;
};

/**
 * Blocking inline bootstrap that does not trip React 19's
 * “script tag while rendering” warning.
 *
 * Server emits `text/javascript` so the browser runs it while parsing HTML.
 * The client hydrates as `text/plain` (never re-executed). Next.js 16 pattern:
 * preventing-flash-before-hydration.
 */
export function CaptainInlineScript({ html, id }: CaptainInlineScriptProps) {
  return (
    <script
      id={id}
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      // biome-ignore lint/security/noDangerouslySetInnerHtml: static bootstrap, no user input
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
