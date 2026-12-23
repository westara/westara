import { Source_Serif_4 } from "next/font/google";

/**
 * Headline face of the website, for sign-up and login only: the step from
 * westara.io into the app should not feel like another product.
 *
 * Only Latin gets a preload tag. The Greek, Cyrillic and Latin-ext faces are
 * still emitted and load on demand. The fallback face is in `auth-stage.css`.
 */
export const authStageDisplayFont = Source_Serif_4({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  display: "swap",
  adjustFontFallback: false,
  fallback: ["Auth Display Fallback", "Iowan Old Style", "Georgia", "serif"],
  variable: "--auth-font-display",
  axes: ["opsz"],
});
