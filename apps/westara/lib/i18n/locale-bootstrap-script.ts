import { buildLocaleBootstrapScriptSource } from "@captain/marketing-shared";

/**
 * Blocking pre-paint locale. An explicit cookie wins.
 * Otherwise the first supported `navigator.languages` tag wins, and one
 * reload corrects a shell that SSR painted from a missing or English
 * Accept-Language header (common in in-app browsers).
 */
export const CAPTAIN_LOCALE_BOOTSTRAP_SCRIPT =
  buildLocaleBootstrapScriptSource();
