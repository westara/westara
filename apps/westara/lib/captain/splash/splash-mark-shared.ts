import { westaraPwaIconSrc } from "@captain/brand-shared";

/**
 * Transparent Kranich. Cream (light) or dark cacao (html.dark) shows through the mark.
 * An opaque dark plate is the dark-mode image, so it must not be the light splash.
 *
 * Its own module: the sign-in screens load the picture ahead of the splash and
 * must not carry the splash scripts for it.
 */
export const SPLASH_MARK_SRC = westaraPwaIconSrc(
  "/brand/westara-mark-splash.webp",
);
