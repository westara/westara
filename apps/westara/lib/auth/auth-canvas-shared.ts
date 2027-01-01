import { SITE_PALETTES, WEBSITE_PALETTE } from "@captain/brand-shared";

/**
 * Background of the sign-in screens from the very first frame.
 *
 * `auth-stage.css` colours the page once `.auth-stage` is there. The browser
 * may paint before it has read that far (it pauses at the splash's inline
 * script), and until then the page is in the app's own colour: in dark mode an
 * empty black page between two brown ones. So the <head> already says which
 * page this is, the same way the splash gate does.
 */

/** Every route that shows `AuthStage`. A test compares this with the pages. */
export const AUTH_CANVAS_PATHS = [
  "/auth/confirm",
  "/confirm-email",
  "/invite",
  "/login",
  "/notes/confirm",
  "/notes/unsubscribe",
  "/sign-up",
  "/verify-email",
] as const;

export const AUTH_CANVAS_ATTRIBUTE = "data-auth-canvas";

const { light, dark } = SITE_PALETTES[WEBSITE_PALETTE];

export const AUTH_CANVAS_CSS = `html[${AUTH_CANVAS_ATTRIBUTE}] body{background:${light.canvas}}html.dark[${AUTH_CANVAS_ATTRIBUTE}] body{background:${dark.canvas}}`;

/**
 * Only while the HTML is being read. After that `.auth-stage` decides, so the
 * colour cannot stay behind when the app moves on without a page load.
 */
export const AUTH_CANVAS_SCRIPT = `(function(){var d=document,r=d.documentElement,a="${AUTH_CANVAS_ATTRIBUTE}";if(${JSON.stringify(AUTH_CANVAS_PATHS)}.indexOf(location.pathname)<0)return;r.setAttribute(a,"");d.addEventListener("DOMContentLoaded",function(){r.removeAttribute(a)})})()`;
