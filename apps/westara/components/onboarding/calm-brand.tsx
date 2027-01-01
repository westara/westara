import { sitePaletteCss, WEBSITE_PALETTE } from "@captain/brand-shared";

import { authStageDisplayFont } from "@/components/auth/auth-stage-font";

/**
 * The first screens wear the brand, not the captain's app palette: sign-up,
 * these questions and the website are one walk. The app palette takes over on
 * the dashboard. On the body, so menus that open over the page follow too.
 */
const CALM_PALETTE_CSS = sitePaletteCss(WEBSITE_PALETTE, {
  selector: "body:has(.calm)",
  darkSelector: "html.dark body:has(.calm)",
  followSystem: false,
});

/** Same headline face as sign-up and the website. */
export const CALM_FONT_CLASS = authStageDisplayFont.variable;

export function CalmBrandStyle() {
  return <style>{CALM_PALETTE_CSS}</style>;
}
